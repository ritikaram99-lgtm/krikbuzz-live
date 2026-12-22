export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center px-6">
      <section className="max-w-2xl w-full rounded-2xl border border-slate-800 bg-slate-900/70 p-8 sm:p-10 shadow-xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 mb-6">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          India AI Open 2026 &middot; Full Stack Track
        </div>

        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
          Krikbuzz Live
        </h1>

        <p className="mt-4 text-base sm:text-lg text-slate-300 leading-relaxed">
          Real-time cricket match centre with live scoring, WebSocket delivery,
          fan predictions, AI commentary, and match intelligence.
        </p>

        <div className="mt-8 pt-6 border-t border-slate-800 text-sm text-slate-400">
          Project foundation initialized. Core modules will be added in upcoming
          milestones.
        </div>
      </section>
    </main>
  );
}
