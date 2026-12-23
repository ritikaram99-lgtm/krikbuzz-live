import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { checkAskRateLimit } from '../utils/rateLimiter.js';
import { callGemini, hasGeminiConfigured } from './geminiClient.js';
import { calculateRunRate, formatOvers } from './scoringService.js';

const MIN_QUESTION_LENGTH = 3;
const MAX_QUESTION_LENGTH = 300;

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
 * Deterministic match-grounded Q&A fallback when Gemini is unavailable.
 */
export function buildDeterministicAnswer(question, ctx) {
  const q = question.toLowerCase();

  if (ctx.recentBallsCount === 0) {
    return `No deliveries have been bowled yet in Innings ${ctx.innings}. ${ctx.battingTeam} is at ${ctx.totalRuns}/${ctx.wickets} (${ctx.overs} overs).`;
  }

  if (/\b(run\s*rate|crr|scoring\s*rate)\b/.test(q)) {
    return `${ctx.battingTeam}'s current run rate is ${ctx.runRate.toFixed(2)} runs per over (${ctx.totalRuns}/${ctx.wickets} in ${ctx.overs} overs).`;
  }

  if (/\b(wicket|wickets|out|dismissed)\b/.test(q)) {
    const outBatters = ctx.batters.filter((b) => b.out).map((b) => b.name);
    const outSummary = outBatters.length > 0 ? ` Dismissed: ${outBatters.join(', ')}.` : '';
    return `${ctx.wickets} wicket${ctx.wickets === 1 ? ' has' : 's have'} fallen in Innings ${ctx.innings} (${ctx.battingTeam} ${ctx.totalRuns}/${ctx.wickets} in ${ctx.overs} overs).${outSummary}`;
  }

  if (/\b(last\s*over|recent|previous\s*over|latest)\b/.test(q)) {
    const overRuns = ctx.lastOverBalls.reduce((sum, b) => sum + b.runs + b.extras, 0);
    const overWickets = ctx.lastOverBalls.filter((b) => b.isWicket).length;
    return `In Over ${ctx.lastOverNumber}, ${overRuns} run${overRuns === 1 ? '' : 's'} were scored with ${overWickets} wicket${overWickets === 1 ? '' : 's'} across ${ctx.lastOverBalls.length} deliveries.`;
  }

  if (/\b(best|performing|top|batter|batsman|bowler|star|leading)\b/.test(q)) {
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
    return parts.join('. ') + '.';
  }

  if (/\b(score|overs|innings|status|situation|batting|bowling)\b/.test(q)) {
    return `${ctx.battingTeam} is ${ctx.totalRuns}/${ctx.wickets} in ${ctx.overs} overs (CRR ${ctx.runRate.toFixed(2)}, ${ctx.extras} extras) against ${ctx.bowlingTeam}. At the crease: ${ctx.striker || '—'} and ${ctx.nonStriker || '—'}; bowling: ${ctx.bowler || '—'}.`;
  }

  return `I can only answer questions grounded in the live persisted match data (score, overs, wickets, run rate, recent deliveries, and batting/bowling figures). That specific information is not available in the current match record.`;
}

/**
 * Answer a fan's question using persisted match context + Gemini (with safe fallback).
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

  // Verify match exists before consuming rate-limit budget
  const context = await buildMatchContext(matchId);
  checkAskRateLimit(userId, matchId);

  let answer = null;
  let source = 'fallback';

  if (hasGeminiConfigured()) {
    const prompt = [
      'You are an accurate cricket match assistant for Krikbuzz Live.',
      'Answer the fan question using ONLY the structured match JSON below.',
      'Do NOT invent scores, wickets, player names, or statistics.',
      'If the question asks for information not present in the JSON, clearly state that it is not available in the live match data.',
      'Keep the answer concise (1-3 sentences).',
      `MatchData: ${JSON.stringify(context)}`,
      `Question: ${JSON.stringify(trimmed)}`,
    ].join('\n');

    const aiResponse = await callGemini({
      prompt,
      responseMimeType: 'text/plain',
      temperature: 0.2,
      fetchImpl,
    });

    if (aiResponse) {
      answer = aiResponse;
      source = 'gemini';
    }
  }

  if (!answer) {
    answer = buildDeterministicAnswer(trimmed, context);
    source = 'fallback';
  }

  return {
    matchId,
    question: trimmed,
    answer,
    source,
    contextSummary: {
      innings: context.innings,
      score: `${context.totalRuns}/${context.wickets}`,
      overs: context.overs,
      runRate: context.runRate,
    },
  };
}
