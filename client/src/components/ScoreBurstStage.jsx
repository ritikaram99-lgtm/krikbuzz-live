import { useEffect, useState } from 'react';

const CONFETTI_COLORS = ['#B8F135', '#FBBF24', '#34D399', '#60A5FA', '#F472B6', '#FFFFFF'];

function getBurstConfig(ball) {
  if (ball.isWicket) {
    return {
      badgeBg: 'bg-rose-500 text-white border-rose-200',
      label: 'WICKET! +1W',
      emoji: '💥',
      confetti: true,
    };
  }

  const total = (ball.runs || 0) + (ball.extras || 0);
  if (ball.runs === 6) {
    return {
      badgeBg: 'bg-gradient-to-r from-amber-300 via-[#B8F135] to-emerald-300 text-slate-950 border-white',
      label: '+6 SIX!!',
      emoji: '🔥',
      confetti: true,
    };
  }
  if (ball.runs === 4) {
    return {
      badgeBg: 'bg-[#B8F135] text-slate-950 border-white',
      label: '+4 FOUR!',
      emoji: '⚡',
      confetti: true,
    };
  }
  if (total === 0) {
    return {
      badgeBg: 'bg-indigo-900/90 text-indigo-100 border-indigo-300/60',
      label: 'DOT · 0',
      emoji: '🛡️',
      confetti: false,
    };
  }
  return {
    badgeBg: 'bg-white text-[#5B3DF5] border-indigo-200',
    label: `+${total} RUN${total > 1 ? 'S' : ''}`,
    emoji: '🏏',
    confetti: false,
  };
}

export default function ScoreBurstStage({ burstBall }) {
  const [activeBursts, setActiveBursts] = useState([]);

  useEffect(() => {
    if (!burstBall?.sequenceNumber) return;

    const id = `${burstBall.sequenceNumber}-${Date.now()}`;
    const cfg = getBurstConfig(burstBall);
    const particles = cfg.confetti
      ? Array.from({ length: 12 }, (_, i) => {
          const angle = (Math.PI * 2 * i) / 12;
          const dist = 50 + (i % 3) * 20;
          return {
            color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            tx: `${Math.round(Math.cos(angle) * dist)}px`,
            ty: `${Math.round(Math.sin(angle) * dist - 22)}px`,
          };
        })
      : [];

    setActiveBursts((prev) => [...prev.slice(-2), { id, cfg, particles }]);

    const timer = setTimeout(() => {
      setActiveBursts((prev) => prev.filter((item) => item.id !== id));
    }, 1750);

    return () => clearTimeout(timer);
  }, [burstBall]);

  return (
    <div
      className="pointer-events-none absolute inset-0 z-30 overflow-visible"
      aria-live="polite"
    >
      {activeBursts.map(({ id, cfg, particles }) => (
        <div key={id}>
          <div className="animate-score-burst absolute left-1/2 top-1/2 flex items-center gap-2 select-none">
            <div
              className={`flex items-center gap-2 px-4 py-2 rounded-full border-2 shadow-2xl ${cfg.badgeBg}`}
            >
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-rose-600 shadow-inner animate-ball-spin">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" fill="#EF4444" />
                  <path
                    d="M7 5C10.5 9 10.5 15 7 19"
                    stroke="#FFFFFF"
                    strokeWidth="1.6"
                    strokeDasharray="2 2"
                  />
                  <path
                    d="M17 5C13.5 9 13.5 15 17 19"
                    stroke="#FFFFFF"
                    strokeWidth="1.6"
                    strokeDasharray="2 2"
                  />
                </svg>
              </span>
              <span className="font-display font-bold text-base sm:text-lg tracking-tight whitespace-nowrap">
                {cfg.label}
              </span>
              <span className="text-sm">{cfg.emoji}</span>
            </div>
          </div>

          {particles.map((p, idx) => (
            <span
              key={idx}
              className="confetti-dot absolute left-1/2 top-1/2 w-2.5 h-2.5 rounded-full"
              style={{
                backgroundColor: p.color,
                '--tx': p.tx,
                '--ty': p.ty,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
