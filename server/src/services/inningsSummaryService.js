import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { callGemini, hasGeminiConfigured } from './geminiClient.js';
import { calculateRunRate, formatOvers } from './scoringService.js';

const summaryCache = new Map();
const inFlightSummaries = new Set();
const MAX_SUMMARY_CACHE_ENTRIES = 50;

/**
 * Reset cached innings summaries (for tests).
 */
export function resetInningsSummaryCache() {
  summaryCache.clear();
  inFlightSummaries.clear();
}

function cacheKey(matchId, cycle, innings) {
  return `${matchId}:${cycle}:${innings}`;
}

/**
 * Build deterministic 3-highlight innings summary strictly from persisted Ball rows.
 */
export function buildDeterministicInningsSummary({ match, balls }) {
  const battingTeam = match.currentInnings === 1 ? match.teamA : match.teamB;
  const overs = formatOvers(match.legalBalls);
  const runRate = calculateRunRate(match.totalRuns, match.legalBalls);

  const boundaries = balls.filter((b) => b.runs === 4 || b.runs === 6).length;
  const sixes = balls.filter((b) => b.runs === 6).length;
  const fours = balls.filter((b) => b.runs === 4).length;

  const batterRuns = new Map();
  const bowlerWickets = new Map();
  for (const b of balls) {
    batterRuns.set(b.batter, (batterRuns.get(b.batter) || 0) + b.runs);
    if (b.isWicket) {
      bowlerWickets.set(b.bowler, (bowlerWickets.get(b.bowler) || 0) + 1);
    }
  }

  const topBatter = Array.from(batterRuns.entries()).sort((a, b) => b[1] - a[1])[0];
  const topBowler = Array.from(bowlerWickets.entries()).sort((a, b) => b[1] - a[1])[0];

  const highlights = [
    `${battingTeam} finished Innings ${match.currentInnings} at ${match.totalRuns}/${match.wickets} in ${overs} overs (CRR ${runRate.toFixed(2)}).`,
    topBatter
      ? `Top scorer: ${topBatter[0]} with ${topBatter[1]} runs (${fours} fours, ${sixes} sixes across ${boundaries} team boundaries).`
      : `Team hit ${boundaries} boundaries (${fours} fours, ${sixes} sixes) with ${match.extras} extras.`,
    topBowler
      ? `Leading wicket-taker: ${topBowler[0]} claimed ${topBowler[1]} wicket${topBowler[1] === 1 ? '' : 's'}.`
      : `Bowling unit conceded ${match.extras} extras across ${balls.length} deliveries.`,
  ];

  return {
    matchId: match.id,
    cycle: match.cycle ?? 1,
    innings: match.currentInnings,
    summary: `${battingTeam} posted ${match.totalRuns}/${match.wickets} (${overs} ov).`,
    highlights,
    source: 'fallback',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Generate a grounded 3-highlight innings summary via Gemini (with safe fallback).
 */
export async function generateInningsSummary(
  match,
  { broadcastFn, fetchImpl = globalThis.fetch } = {}
) {
  const cycle = match.cycle ?? 1;
  const innings = match.currentInnings;
  const key = cacheKey(match.id, cycle, innings);

  if (summaryCache.has(key) || inFlightSummaries.has(key)) {
    return summaryCache.get(key) || null;
  }

  inFlightSummaries.add(key);
  try {
    const balls = await prisma.ball.findMany({
      where: { matchId: match.id, cycle, innings },
      orderBy: { sequenceNumber: 'asc' },
    });

    const deterministic = buildDeterministicInningsSummary({ match, balls });
    let result = deterministic;

    if (hasGeminiConfigured()) {
      const prompt = [
        'You are a cricket broadcast analyst.',
        'Create a concise innings summary and EXACTLY 3 bullet highlights using ONLY the facts below.',
        'Respond ONLY with raw JSON: {"summary": string, "highlights": [string, string, string]}.',
        `Facts: ${JSON.stringify({
          battingTeam: innings === 1 ? match.teamA : match.teamB,
          bowlingTeam: innings === 1 ? match.teamB : match.teamA,
          innings,
          score: `${match.totalRuns}/${match.wickets}`,
          overs: formatOvers(match.legalBalls),
          runRate: calculateRunRate(match.totalRuns, match.legalBalls),
          extras: match.extras,
          deterministicHighlights: deterministic.highlights,
        })}`,
      ].join('\n');

      const raw = await callGemini({
        prompt,
        responseMimeType: 'application/json',
        temperature: 0.3,
        fetchImpl,
        context: 'innings-summary',
        matchId: match.id,
      });

      if (raw) {
        try {
          const cleaned = raw
            .replace(/^```json\s*/i, '')
            .replace(/^```\s*/i, '')
            .replace(/```$/i, '')
            .trim();
          const parsed = JSON.parse(cleaned);
          if (
            typeof parsed?.summary === 'string' &&
            Array.isArray(parsed?.highlights) &&
            parsed.highlights.length === 3
          ) {
            result = {
              ...deterministic,
              summary: parsed.summary.trim(),
              highlights: parsed.highlights.map((h) => String(h).trim()),
              source: 'gemini',
            };
          }
        } catch {
          // Keep deterministic fallback
        }
      }
    }

    if (summaryCache.size >= MAX_SUMMARY_CACHE_ENTRIES) {
      const oldestKey = summaryCache.keys().next().value;
      summaryCache.delete(oldestKey);
    }
    summaryCache.set(key, result);
    if (typeof broadcastFn === 'function') {
      broadcastFn(match.id, result);
    }
    return result;
  } catch (err) {
    console.error(`[InningsSummary:${match.id}] Failed:`, err.message);
    return null;
  } finally {
    inFlightSummaries.delete(key);
  }
}

export async function getLatestInningsSummary(matchId) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, cycle: true, currentInnings: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, 404);
  }

  // Return latest cached summary for this match
  const entries = Array.from(summaryCache.values()).filter((s) => s.matchId === matchId);
  return entries.length > 0 ? entries[entries.length - 1] : null;
}
