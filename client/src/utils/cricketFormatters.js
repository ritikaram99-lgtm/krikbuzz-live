export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function calculateRunRate(totalRuns, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return '0.00';
  }
  return (totalRuns / (legalBalls / 6)).toFixed(2);
}

export function getBallBadge(ball) {
  if (ball.isWicket) {
    return {
      label: 'W',
      tone: 'wicket',
      description: `${ball.wicketType || 'WICKET'}${ball.dismissedPlayer ? ` (${ball.dismissedPlayer})` : ''}`,
    };
  }

  if (ball.extraType === 'WIDE') {
    return { label: `${ball.extras}Wd`, tone: 'extra', description: 'Wide' };
  }
  if (ball.extraType === 'NO_BALL') {
    const total = ball.runs + ball.extras;
    return { label: `${total}Nb`, tone: 'extra', description: 'No-ball' };
  }
  if (ball.extraType === 'BYE') {
    return { label: `${ball.extras}B`, tone: 'extra', description: 'Bye' };
  }
  if (ball.extraType === 'LEG_BYE') {
    return { label: `${ball.extras}Lb`, tone: 'extra', description: 'Leg-bye' };
  }

  if (ball.runs === 6) {
    return { label: '6', tone: 'six', description: 'SIX' };
  }
  if (ball.runs === 4) {
    return { label: '4', tone: 'four', description: 'FOUR' };
  }
  if (ball.runs === 0) {
    return { label: '•', tone: 'dot', description: 'Dot ball' };
  }

  return {
    label: String(ball.runs),
    tone: 'run',
    description: `${ball.runs} run${ball.runs === 1 ? '' : 's'}`,
  };
}

export function formatBallOverNotation(ball) {
  return `${ball.over}.${ball.ballInOver}`;
}
