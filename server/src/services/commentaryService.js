import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { callGemini, hasGeminiConfigured } from './geminiClient.js';

const inFlightCommentary = new Set();

/**
 * Deterministic cricket commentary strictly derived from persisted ball & match fields.
 */
export function buildDeterministicCommentary(ball, match = null) {
  const overLabel = `${ball.over}.${ball.ballInOver}`;
  const scoreSuffix = match
    ? ` (${match.currentInnings === 1 ? match.teamA : match.teamB} ${match.totalRuns}/${match.wickets})`
    : '';

  if (ball.isWicket) {
    const dismissal = ball.wicketType ? ball.wicketType.toLowerCase() : 'out';
    const batterName = ball.dismissedPlayer || ball.batter;
    return `${overLabel}: WICKET! ${ball.bowler} strikes — ${batterName} is ${dismissal}!${scoreSuffix}`;
  }

  if (ball.extraType === 'WIDE') {
    return `${overLabel}: ${ball.bowler} strays down the leg side, called a wide (+${ball.extras} extra).${scoreSuffix}`;
  }

  if (ball.extraType === 'NO_BALL') {
    return `${overLabel}: No-ball from ${ball.bowler}! ${ball.batter} picks up ${ball.runs} run${ball.runs === 1 ? '' : 's'} plus ${ball.extras} extra.${scoreSuffix}`;
  }

  if (ball.extraType === 'BYE' || ball.extraType === 'LEG_BYE') {
    const typeLabel = ball.extraType === 'BYE' ? 'bye' : 'leg-bye';
    return `${overLabel}: ${ball.bowler} to ${ball.batter}, ${ball.extras} ${typeLabel} taken.${scoreSuffix}`;
  }

  if (ball.runs === 6) {
    return `${overLabel}: MAXIMUM! ${ball.batter} launches ${ball.bowler} for a massive six!${scoreSuffix}`;
  }

  if (ball.runs === 4) {
    return `${overLabel}: FOUR! Crisp stroke by ${ball.batter} off ${ball.bowler} to the boundary.${scoreSuffix}`;
  }

  if (ball.runs === 0) {
    return `${overLabel}: Dot ball. Tight delivery from ${ball.bowler} to ${ball.batter}.${scoreSuffix}`;
  }

  return `${overLabel}: ${ball.batter} works ${ball.bowler} for ${ball.runs} run${ball.runs === 1 ? '' : 's'}.${scoreSuffix}`;
}

/**
 * Generate commentary via Gemini using structured match/ball facts, falling back safely.
 */
export async function generateCommentaryForBall(ball, match = null, { fetchImpl = globalThis.fetch } = {}) {
  if (!hasGeminiConfigured()) {
    return {
      text: buildDeterministicCommentary(ball, match),
      source: 'fallback',
    };
  }

  const structuredFact = {
    match: match
      ? {
          teamA: match.teamA,
          teamB: match.teamB,
          innings: match.currentInnings,
          score: `${match.totalRuns}/${match.wickets}`,
        }
      : null,
    delivery: {
      over: `${ball.over}.${ball.ballInOver}`,
      batter: ball.batter,
      bowler: ball.bowler,
      batterRuns: ball.runs,
      extras: ball.extras,
      extraType: ball.extraType,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      dismissedPlayer: ball.dismissedPlayer,
    },
  };

  const prompt = [
    'You are a concise, engaging cricket commentator.',
    'Write 1 to 2 sentences of live ball-by-ball commentary using ONLY the structured JSON facts below.',
    'Do NOT invent any runs, wickets, player names, or statistics not present in the JSON.',
    `Facts: ${JSON.stringify(structuredFact)}`,
  ].join('\n');

  const aiText = await callGemini({
    prompt,
    responseMimeType: 'text/plain',
    temperature: 0.4,
    fetchImpl,
  });

  if (!aiText) {
    return {
      text: buildDeterministicCommentary(ball, match),
      source: 'fallback',
    };
  }

  return {
    text: aiText.replace(/\s+/g, ' ').trim().slice(0, 400),
    source: 'gemini',
  };
}

/**
 * Asynchronously generate, persist (once), and broadcast commentary for a committed ball.
 * Never throws or blocks live ball persistence/broadcasting.
 */
export async function generateAndPersistCommentary(
  ball,
  match = null,
  { broadcastFn, fetchImpl = globalThis.fetch } = {}
) {
  if (!ball?.id || ball.commentary || inFlightCommentary.has(ball.id)) {
    return null;
  }

  inFlightCommentary.add(ball.id);
  try {
    const { text, source } = await generateCommentaryForBall(ball, match, { fetchImpl });

    const updated = await prisma.ball.updateMany({
      where: { id: ball.id, commentary: null },
      data: {
        commentary: text,
        commentarySource: source,
      },
    });

    if (updated.count === 0) {
      return null;
    }

    const payload = {
      ballId: ball.id,
      matchId: ball.matchId,
      seq: ball.sequenceNumber,
      innings: ball.innings,
      over: ball.over,
      ballInOver: ball.ballInOver,
      text,
      source,
      createdAt: ball.createdAt,
    };

    if (typeof broadcastFn === 'function') {
      broadcastFn(ball.matchId, payload);
    }

    return payload;
  } catch (err) {
    console.error(`[Commentary:${ball.matchId}] Failed for ball ${ball.id}:`, err.message);
    return null;
  } finally {
    inFlightCommentary.delete(ball.id);
  }
}

/**
 * Fetch recent persisted commentary items for a match.
 */
export async function getMatchCommentary(matchId, limit = 20) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, 404);
  }

  const balls = await prisma.ball.findMany({
    where: {
      matchId,
      commentary: { not: null },
    },
    orderBy: { sequenceNumber: 'desc' },
    take: limit,
    select: {
      id: true,
      matchId: true,
      sequenceNumber: true,
      innings: true,
      over: true,
      ballInOver: true,
      commentary: true,
      commentarySource: true,
      createdAt: true,
    },
  });

  return balls.map((b) => ({
    ballId: b.id,
    matchId: b.matchId,
    seq: b.sequenceNumber,
    innings: b.innings,
    over: b.over,
    ballInOver: b.ballInOver,
    text: b.commentary,
    source: b.commentarySource || 'fallback',
    createdAt: b.createdAt,
  }));
}
