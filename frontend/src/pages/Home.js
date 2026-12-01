import { Link } from "react-router-dom";
import { ArrowRight, Cpu, Eye, GitCompare } from "lucide-react";
import { useFetch } from "../api";
import { Card, Skeleton } from "../components/ui";

const FEATURES = [
  { icon: Cpu, title: "Classical Vision Pipeline",
    text: "Blur, CLAHE, Otsu threshold, Canny edges and contours, built with OpenCV and fully tunable with sliders." },
  { icon: GitCompare, title: "CNN Comparison",
    text: "See how the classical approach compares with a baseline CNN and MobileNetV2 on accuracy, recall and speed." },
  { icon: Eye, title: "Explainable Results",
    text: "Every processing step is shown as an image with a one-line explanation, and defects are boxed on the result." },
];

// Shown if /api/results cannot be loaded (these match the placeholder results.json).
const FALLBACK = { accuracy: 0.98, recall: 0.99, speed: 4, methods: 3 };

function Stat({ label, value, loading }) {
  return (
    <Card className="p-5 text-center">
      {loading ? <Skeleton className="h-9 w-20 mx-auto" /> : (
        <div className="font-mono text-3xl font-bold text-teal-300">{value}</div>
      )}
      <div className="text-sm text-slate-300 mt-1">{label}</div>
    </Card>
  );
}

export default function Home() {
  const { data, loading, error } = useFetch("/results");

  // Work out the 4 numbers from results.json (or use the fallback).
  let stats = FALLBACK;
  let usingFallback = false;
  if (data && Array.isArray(data.methods) && data.methods.length > 0) {
    stats = {
      accuracy: Math.max(...data.methods.map((m) => m.accuracy)),
      recall: Math.max(...data.methods.map((m) => m.recall)),
      speed: Math.min(...data.methods.map((m) => m.ms_per_image)),
      methods: data.methods.length,
    };
  } else if (error) {
    usingFallback = true;
  }
  const placeholder = usingFallback || (data && data.is_placeholder);

  return (
    <main>
      <section className="max-w-6xl mx-auto px-4 pt-14 pb-10 sm:pt-20 text-center">
        <p className="inline-block font-mono text-xs tracking-widest text-teal-300 border border-teal-400/30 rounded-full px-3 py-1 mb-5">
          MACHINE VISION / AUTOMATED INSPECTION
        </p>
        <h1 className="text-4xl sm:text-6xl font-bold">
          Cast<span className="text-teal-400">Vision</span>
        </h1>
        <p className="text-lg sm:text-xl text-slate-300 mt-3">Visual Defect Detection for Casting Products</p>
        <p className="text-slate-300 max-w-2xl mx-auto mt-5">
          Automated visual inspection that tells OK castings from defective ones, and shows exactly where the defect is
        </p>
        <Link
          to="/demo"
          className="inline-flex items-center gap-2 mt-8 px-6 py-3 rounded-xl bg-teal-400 text-slate-900 font-semibold hover:bg-teal-300 transition-colors"
        >
          Try the Live Demo <ArrowRight size={18} />
        </Link>
      </section>

      <section className="max-w-6xl mx-auto px-4 py-6 grid gap-4 md:grid-cols-3">
        {FEATURES.map((f) => (
          <Card key={f.title} className="p-6">
            <f.icon className="text-teal-400 mb-3" size={28} />
            <h2 className="font-semibold text-lg mb-1">{f.title}</h2>
            <p className="text-slate-300 text-sm">{f.text}</p>
          </Card>
        ))}
      </section>

      <section className="max-w-6xl mx-auto px-4 py-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4" data-testid="stats-strip">
          <Stat loading={loading} label="Best accuracy" value={Math.round(stats.accuracy * 100) + "%"} />
          <Stat loading={loading} label="Best recall" value={Math.round(stats.recall * 100) + "%"} />
          <Stat loading={loading} label="Fastest (ms/image)" value={stats.speed + " ms"} />
          <Stat loading={loading} label="Methods compared" value={stats.methods} />
        </div>
        {!loading && placeholder && (
          <p className="text-xs text-slate-400 text-center mt-3">
            {usingFallback ? "Results could not be loaded; showing placeholder numbers. " : "Placeholder numbers. "}
            Replace results.json with real evaluation results.
          </p>
        )}
      </section>
    </main>
  );
}
