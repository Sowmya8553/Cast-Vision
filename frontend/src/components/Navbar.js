import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Menu, ScanSearch, X } from "lucide-react";
import { apiGet } from "../api";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/demo", label: "Live Demo" },
  { to: "/how-it-works", label: "How It Works" },
  { to: "/results", label: "Results" },
  { to: "/dataset", label: "Dataset" },
  { to: "/interview", label: "Interview Prep" },
];

/** Small dot + text showing whether GET /api/health works. Re-checks every 15 seconds. */
function BackendStatus({ className = "" }) {
  const [online, setOnline] = useState(null); // null = still checking

  useEffect(() => {
    let cancelled = false;
    async function check() {
      try {
        const data = await apiGet("/health");
        if (!cancelled) setOnline(data && data.status === "ok");
      } catch (err) {
        if (!cancelled) setOnline(false);
      }
    }
    check();
    const timer = setInterval(check, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const color = online === null ? "bg-slate-500" : online ? "bg-green-400" : "bg-red-500";
  const text = online === null ? "Checking backend..." : online ? "Backend connected" : "Backend offline";
  return (
    <span className={"inline-flex items-center gap-2 text-xs text-slate-300 " + className} data-testid="backend-status">
      <span className={"inline-block w-2.5 h-2.5 rounded-full " + color} />
      {text}
    </span>
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const linkClass = ({ isActive }) =>
    "px-3 py-2 rounded-lg text-sm font-medium transition-colors " +
    (isActive ? "bg-teal-400/15 text-teal-300" : "text-slate-300 hover:text-white hover:bg-slate-800");

  return (
    <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur border-b border-slate-800">
      <nav className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-bold text-lg" onClick={() => setOpen(false)}>
          <ScanSearch className="text-teal-400" size={24} />
          <span>Cast<span className="text-teal-400">Vision</span></span>
        </Link>

        {/* Desktop links */}
        <div className="hidden lg:flex items-center gap-1">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={linkClass}>
              {l.label}
            </NavLink>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <BackendStatus className="hidden sm:inline-flex" />
          <button
            className="lg:hidden p-2 rounded-lg text-slate-200 hover:bg-slate-800"
            onClick={() => setOpen(!open)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            data-testid="hamburger"
          >
            {open ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </nav>

      {/* Mobile menu */}
      {open && (
        <div className="lg:hidden border-t border-slate-800 bg-slate-900 px-4 pb-4 pt-2" data-testid="mobile-menu">
          <div className="flex flex-col gap-1">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={linkClass} onClick={() => setOpen(false)}>
                {l.label}
              </NavLink>
            ))}
          </div>
          <BackendStatus className="mt-3 sm:hidden" />
        </div>
      )}
    </header>
  );
}
