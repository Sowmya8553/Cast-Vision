import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";

/** Rounded dark card used all over the app. */
export function Card({ className = "", children, ...rest }) {
  return (
    <div className={"bg-slate-800/70 border border-slate-700 rounded-2xl " + className} {...rest}>
      {children}
    </div>
  );
}

/** Standard page wrapper + title. */
export function Page({ title, subtitle, children }) {
  return (
    <main className="max-w-6xl mx-auto px-4 py-8 sm:py-10">
      <h1 className="text-3xl sm:text-4xl font-bold">{title}</h1>
      {subtitle && <p className="text-slate-300 mt-2 max-w-3xl">{subtitle}</p>}
      <div className="mt-8">{children}</div>
    </main>
  );
}

/** Friendly error box with an optional Retry button. */
export function ErrorBox({ message, onRetry }) {
  return (
    <div role="alert" className="bg-red-950/50 border border-red-500/40 rounded-2xl p-5 flex gap-3">
      <AlertTriangle className="text-red-400 shrink-0 mt-0.5" size={22} />
      <div>
        <p className="text-red-100">{message}</p>
        {onRetry && (
          <button
            onClick={onRetry}
            data-testid="retry-button"
            className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-500/20 border border-red-400/40 text-red-100 hover:bg-red-500/30"
          >
            <RefreshCw size={16} /> Retry
          </button>
        )}
      </div>
    </div>
  );
}

/** Centered spinner with a label. */
export function Spinner({ label = "Loading..." }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10 text-slate-300">
      <Loader2 className="animate-spin text-teal-400" size={22} />
      <span>{label}</span>
    </div>
  );
}

/** Grey pulsing block used as a loading skeleton. */
export function Skeleton({ className = "" }) {
  return <div className={"animate-pulse bg-slate-700/60 rounded-xl " + className} />;
}
