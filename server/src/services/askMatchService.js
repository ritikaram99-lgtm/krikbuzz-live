import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { checkAskRateLimit } from '../utils/rateLimiter.js';
import { callGemini, hasGeminiConfigured } from './geminiClient.js';
import { calculateRunRate, formatOvers } from './scoringService.js';

const MIN_QUESTION_LENGTH = 3;
const MAX_QUESTION_LENGTH = 300;
const RULE_CACHE_MAX_ENTRIES = 100;
const RULE_CACHE_TTL_MS = 60 * 60 * 1000;
const ruleAnswerCache = new Map();

function normalizeRuleCacheKey(question) {
  return question
    .toLowerCase()
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLiveMatchReference(question) {
  return /\b(score|wickets?|run\s*rate|crr|over|overs|last\s*over|recent|top|best|performing|batter|batsman|bowler|struggling|match|india|australia|striker|innings|extras|today|now|current)\b/i.test(
    question
  );
}

/**
 * Clear cached general cricket-rule answers (for tests).
 */
export function resetAskRuleCache() {
  ruleAnswerCache.clear();
}

/**
 * Aggregate persisted Match and Ball rows into a factual match context.
 */
export async function buildMatchContext(matchId) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, 404);
  }

  const balls = await prisma.ball.findMany({
    where: {
      matchId,
      cycle: match.cycle,
      innings: match.currentInnings,
    },
    orderBy: { sequenceNumber: 'asc' },
  });

  const batterStats = new Map();
  const bowlerStats = new Map();

  for (const b of balls) {
    const bat = batterStats.get(b.batter) || {
      name: b.batter,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
    };
    bat.runs += b.runs;
    if (b.extraType !== 'WIDE') {
      bat.balls += 1;
    }
    if (b.runs === 4) bat.fours += 1;
    if (b.runs === 6) bat.sixes += 1;
    if (b.isWicket && (!b.dismissedPlayer || b.dismissedPlayer === b.batter)) {
      bat.out = true;
    }
    batterStats.set(b.batter, bat);

    const bowl = bowlerStats.get(b.bowler) || {
      name: b.bowler,
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
    };
    if (b.isLegal) bowl.legalBalls += 1;
    if (b.extraType !== 'BYE' && b.extraType !== 'LEG_BYE') {
      bowl.runsConceded += b.runs + b.extras;
    }
    if (b.isWicket) bowl.wickets += 1;
    bowlerStats.set(b.bowler, bowl);
  }

  const latestOver = balls.length > 0 ? balls[balls.length - 1].over : 0;
  const lastOverBalls = balls.filter((b) => b.over === latestOver);

  return {
    matchId: match.id,
    name: match.name,
    status: match.status,
    teamA: match.teamA,
    teamB: match.teamB,
    battingTeam: match.currentInnings === 1 ? match.teamA : match.teamB,
    bowlingTeam: match.currentInnings === 1 ? match.teamB : match.teamA,
    innings: match.currentInnings,
    totalOvers: match.totalOvers,
    totalRuns: match.totalRuns,
    wickets: match.wickets,
    legalBalls: match.legalBalls,
    overs: formatOvers(match.legalBalls),
    extras: match.extras,
    runRate: calculateRunRate(match.totalRuns, match.legalBalls),
    striker: match.striker,
    nonStriker: match.nonStriker,
    bowler: match.bowler,
    batters: Array.from(batterStats.values()).sort((a, b) => b.runs - a.runs),
    bowlers: Array.from(bowlerStats.values())
      .map((bw) => ({ ...bw, overs: formatOvers(bw.legalBalls) }))
      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded),
    lastOverNumber: latestOver + 1,
    lastOverBalls: lastOverBalls.map((b) => ({
      over: `${b.over}.${b.ballInOver}`,
      batter: b.batter,
      bowler: b.bowler,
      runs: b.runs,
      extras: b.extras,
      extraType: b.extraType,
      isWicket: b.isWicket,
    })),
    recentBallsCount: balls.length,
  };
}

/**
 * Deterministic cricket rules + match-grounded Q&A fallback when Gemini is unavailable.
 * Returns { category, answer }.
 */
export function buildDeterministicAnswer(question, ctx) {
  const q = question.toLowerCase();

  // 1. General Cricket Knowledge (Rules, Laws & Terminology)
  if (/\b(no[\s-]?ball)\b/.test(q)) {
    return {
      category: 'Cricket Knowledge',
      answer:
        'A no-ball is an illegal delivery—most commonly when the bowler oversteps the popping crease with their front foot or bowls above waist height on the full. It awards +1 extra run to the batting side, requires the ball to be re-bowled, and in limited-overs cricket triggers a Free Hit on the next delivery.',
    };
  }

  if (/\b(free\s*hit)\b/.test(q)) {
    return {
      category: 'Cricket Knowledge',
      answer:
        'A Free Hit follows a no-ball in limited-overs cricket (T20/ODI). On the Free Hit delivery, the batter cannot be dismissed bowled, caught, LBW, or stumped—only run out, hit the ball twice, or obstructing the field still apply.',
    };
  }

  if (/\b(power\s*play)\b/.test(q)) {
    return {
      category: 'Cricket Knowledge',
      answer:
        'In T20 cricket, the first 6 overs (36 legal balls) form the mandatory Powerplay. Only 2 fielders are permitted outside the 30-yard inner circle, encouraging aggressive strokeplay and boundary scoring.',
    };
  }

  if (/\b(lbw|leg\s*before\s*wicket)\b/.test(q)) {
    return {
      category: 'Cricket Knowledge',
      answer:
        'LBW (Leg Before Wicket) occurs when a legal delivery hits the batter’s body (usually pads) without first hitting the bat, and the umpire judges that the ball pitched in line or outside off stump, struck in line (or outside off if no shot offered), and would have gone on to hit the stumps.',
    };
  }

  if (/\b(required\s*run\s*rate|rrr)\b/.test(q)) {
    return {
      category: 'Cricket Knowledge',
      answer:
        'Run Rate (CRR) is the average runs scored per over so far (total runs / overs bowled). Required Run Rate (RRR) applies during a chase and measures the runs per over needed from the remaining deliveries (runs required / overs remaining).',
    };
  }

  // 2. Live Match Context Required Below
  if (ctx.recentBallsCount === 0) {
    return {
      category: 'Live Match Data',
      answer: `No deliveries have been bowled yet in Innings ${ctx.innings}. ${ctx.battingTeam} is at ${ctx.totalRuns}/${ctx.wickets} (${ctx.overs} overs).`,
    };
  }

  // 3. Match Analysis
  if (/\b(struggling|pressure|tactic|strategy|analysis|situation|momentum)\b/.test(q)) {
    const runRateDesc =
      ctx.runRate >= 8.5
        ? 'scoring briskly'
        : ctx.runRate >= 6.5
          ? 'scoring at a steady pace'
          : 'scoring below typical T20 par';
    const wicketPressure =
      ctx.wickets >= 5
        ? `losing ${ctx.wickets} wickets has put heavy pressure on the lower order`
        : `${ctx.wickets} wicket${ctx.wickets === 1 ? '' : 's'} down leaves batting depth intact`;

    return {
      category: 'Match Analysis',
      answer: `Match facts: ${ctx.battingTeam} is ${ctx.totalRuns}/${ctx.wickets} in ${ctx.overs} overs (CRR ${ctx.runRate.toFixed(2)}). Tactical view: They are ${runRateDesc}, and ${wicketPressure}.`,
    };
  }

  // 4. Live Match Data Queries
  if (/\b(run\s*rate|crr|scoring\s*rate)\b/.test(q)) {
    return {
      category: 'Live Match Data',
      answer: `${ctx.battingTeam}'s current run rate is ${ctx.runRate.toFixed(2)} runs per over (${ctx.totalRuns}/${ctx.wickets} in ${ctx.overs} overs).`,
    };
  }

  if (/\b(wicket|wickets|out|dismissed)\b/.test(q)) {
    const outBatters = ctx.batters.filter((b) => b.out).map((b) => b.name);
    const outSummary = outBatters.length > 0 ? ` Dismissed: ${outBatters.join(', ')}.` : '';
    return {
      category: 'Live Match Data',
      answer: `${ctx.wickets} wicket${ctx.wickets === 1 ? ' has' : 's have'} fallen in Innings ${ctx.innings} (${ctx.battingTeam} ${ctx.totalRuns}/${ctx.wickets} in ${ctx.overs} overs).${outSummary}`,
    };
  }

  if (/\b(last\s*over|recent|previous\s*over|latest)\b/.test(q)) {
    const overRuns = ctx.lastOverBalls.reduce((sum, b) => sum + b.runs + b.extras, 0);
    const overWickets = ctx.lastOverBalls.filter((b) => b.isWicket).length;
    return {
      category: 'Live Match Data',
      answer: `In Over ${ctx.lastOverNumber}, ${overRuns} run${overRuns === 1 ? '' : 's'} were scored with ${overWickets} wicket${overWickets === 1 ? '' : 's'} across ${ctx.lastOverBalls.length} deliveries.`,
    };
  }

  if (/\b(best|performing|top|batter|batsman|bowler|star|leading|scorer)\b/.test(q)) {
    const topBatter = ctx.batters[0];
    const topBowler = ctx.bowlers[0];
    const parts = [];
    if (topBatter) {
      parts.push(`Top batter: ${topBatter.name} (${topBatter.runs} off ${topBatter.balls} balls)`);
    }
    if (topBowler) {
      parts.push(
        `Top bowler: ${topBowler.name} (${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} ov)`
      );
    }
    return {
      category: 'Live Match Data',
      answer: `${parts.join('. ')}.`,
    };
  }

  if (/\b(score|overs|innings|status|batting|bowling)\b/.test(q)) {
    return {
      category: 'Live Match Data',
      answer: `${ctx.battingTeam} is ${ctx.totalRuns}/${ctx.wickets} in ${ctx.overs} overs (CRR ${ctx.runRate.toFixed(2)}, ${ctx.extras} extras) against ${ctx.bowlingTeam}. At the crease: ${ctx.striker || '—'} and ${ctx.nonStriker || '—'}; bowling: ${ctx.bowler || '—'}.`,
    };
  }

  return {
    category: 'Guardrail',
    answer:
      'I can answer cricket rules/strategy questions or questions grounded in the live persisted match data (score, overs, wickets, run rate, recent deliveries, and player figures). That specific information is not available in the current match record.',
  };
}

function parseGeminiAskJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return null;
  }

  try {
    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned);
    if (typeof parsed?.answer !== 'string' || !parsed.answer.trim()) {
      return null;
    }

    const allowedCategories = [
      'Live Match Data',
      'Cricket Knowledge',
      'Match Analysis',
      'Guardrail',
    ];
    const category = allowedCategories.includes(parsed.category)
      ? parsed.category
      : 'Live Match Data';

    return {
      category,
      answer: parsed.answer.trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Answer a fan's question (general cricket knowledge, live match stats, or analysis)
 * using persisted match context + Gemini (with safe deterministic fallback).
 */
export async function askMatchQuestion({
  matchId,
  userId,
  question,
  fetchImpl = globalThis.fetch,
}) {
  if (typeof question !== 'string') {
    throw new AppError('Question must be a string', 400);
  }

  const trimmed = question.trim();
  if (trimmed.length < MIN_QUESTION_LENGTH || trimmed.length > MAX_QUESTION_LENGTH) {
    throw new AppError(
      `Question must be between ${MIN_QUESTION_LENGTH} and ${MAX_QUESTION_LENGTH} characters`,
      400
    );
  }

  const context = await buildMatchContext(matchId);
  checkAskRateLimit(userId, matchId);

  let answer = null;
  let category = 'Live Match Data';
  let source = 'fallback';

  const ruleKey = !isLiveMatchReference(trimmed) ? normalizeRuleCacheKey(trimmed) : null;
  const cachedRule = ruleKey ? ruleAnswerCache.get(ruleKey) : null;
  if (cachedRule && Date.now() - cachedRule.cachedAt < RULE_CACHE_TTL_MS) {
    answer = cachedRule.answer;
    category = cachedRule.category;
    source = 'gemini';
  } else if (hasGeminiConfigured()) {
    const prompt = [
      'You are Krikbuzz AI, a cricket companion for Krikbuzz Live.',
      'You handle three types of questions:',
      '1. "Cricket Knowledge": General cricket rules, laws, terminology, and strategy (e.g. no-ball, free hit, powerplay, LBW, run rate vs required run rate). Answer accurately even though rules are not in the match database.',
      '2. "Live Match Data": Questions about the current match score, overs, wickets, run rate, recent deliveries, or player stats. Answer ONLY using the structured MatchData JSON below. NEVER invent scores, wickets, players, or events.',
      '3. "Match Analysis": Tactical analysis combining exact MatchData facts with cricket reasoning. Clearly distinguish match facts from tactical interpretation.',
      '4. "Guardrail": If the question is completely unrelated to cricket or asks for unavailable future/external trivia (e.g. weather, future tournament winners), politely state that it is not available.',
      'Respond ONLY with raw JSON: {"category": "Live Match Data"|"Cricket Knowledge"|"Match Analysis"|"Guardrail", "answer": string}.',
      `MatchData: ${JSON.stringify(context)}`,
      `Question: ${JSON.stringify(trimmed)}`,
    ].join('\n');

    const aiResponse = await callGemini({
      prompt,
      responseMimeType: 'application/json',
      temperature: 0.2,
      fetchImpl,
      context: 'ask-match',
      matchId,
    });

    const parsed = parseGeminiAskJson(aiResponse);
    if (parsed) {
      answer = parsed.answer;
      category = parsed.category;
      source = 'gemini';

      if (ruleKey && parsed.category === 'Cricket Knowledge') {
        if (ruleAnswerCache.size >= RULE_CACHE_MAX_ENTRIES) {
          const oldestKey = ruleAnswerCache.keys().next().value;
          ruleAnswerCache.delete(oldestKey);
        }
        ruleAnswerCache.set(ruleKey, {
          category: parsed.category,
          answer: parsed.answer,
          cachedAt: Date.now(),
        });
      }
    }
  }

  if (!answer) {
    const fallback = buildDeterministicAnswer(trimmed, context);
    answer = fallback.answer;
    category = fallback.category;
    source = 'fallback';
  }

  return {
    matchId,
    question: trimmed,
    answer,
    category,
    source,
    contextSummary: {
      innings: context.innings,
      score: `${context.totalRuns}/${context.wickets}`,
      overs: context.overs,
      runRate: context.runRate,
    },
  };
}
