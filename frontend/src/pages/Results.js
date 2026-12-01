import { AlertTriangle, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFetch } from "../api";
import { Card, ErrorBox, Page, Skeleton } from "../components/ui";

// Teal shades plus a neutral grey: one accent colour, four distinguishable bars.
const METRIC_COLORS = { Accuracy: "#99f6e4", Precision: "#2dd4bf", Recall: "#0d9488", F1: "#94a3b8" };
const AXIS = { fill: "#cbd5e1", fontSize: 12 };
const TOOLTIP = { backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 8, color: "#fff" };

/** "MobileNetV2 (Transfer Learning)" -> "MobileNetV2" so chart labels fit. */
const shortName = (name) => name.replace(/\s*\(.*\)\s*/, "");

/** 2x2 confusion matrix drawn with CSS grid; colour intensity follows the count. */
function ConfusionMatrix({ method }) {
  const { tn, fp, fn, tp } = method.confusion;
  const max = Math.max(tn, fp, fn, tp, 1);
  // good cells (TN, TP) are teal, error cells (FP, FN) are red; stronger colour = bigger count
  const cell = (label, value, good) => {
    const alpha = 0.12 + 0.6 * (value / max);
    // dark text on strong colour, white text on faint colour: always readable
    const textColor = good && alpha > 0.45 ? "#0f172a" : "#ffffff";
    return (
      <div
        className="rounded-lg p-3 text-center border border-slate-700"
        style={{ backgroundColor: (good ? "rgba(45,212,191," : "rgba(248,113,113,") + alpha + ")", color: textColor }}
      >
        <div className="text-xs font-semibold">{label}</div>
        <div className="font-mono text-2xl font-bold">{value}</div>
      </div>
    );
  };
  return (
    <Card className="p-5" data-testid={"confusion-" + shortName(method.name)}>
      <h3 className="font-semibold mb-3">{method.name}</h3>
      <div className="grid grid-cols-[auto_1fr_1fr] gap-2 items-center text-xs text-slate-400">
        <span />
        <span className="text-center">Predicted OK</span>
        <span className="text-center">Predicted Defective</span>
        <span className="[writing-mode:vertical-rl] rotate-180 text-center">Actual OK</span>
        {cell("TN", tn, true)}
        {cell("FP", fp, false)}
        <span className="[writing-mode:vertical-rl] rotate-180 text-center">Actual Defective</span>
        {cell("FN", fn, false)}
        {cell("TP", tp, true)}
      </div>
    </Card>
  );
}

export default function Results() {
  const { data, loading, error, reload } = useFetch("/results");

  if (loading && !data) {
    return (
      <Page title="Results">
        <div className="space-y-4">
          <Skeleton className="h-16" /><Skeleton className="h-72" /><Skeleton className="h-72" />
        </div>
      </Page>
    );
  }
  if (error || !data || !Array.isArray(data.methods)) {
    return (
      <Page title="Results">
        <ErrorBox message={error || "The results file has an unexpected format."} onRetry={reload} />
      </Page>
    );
  }

  const metricData = data.methods.map((m) => ({
    name: shortName(m.name), Accuracy: m.accuracy, Precision: m.precision, Recall: m.recall, F1: m.f1,
  }));
  const speedData = data.methods.map((m) => ({ name: shortName(m.name), "ms per image": m.ms_per_image }));

  return (
    <Page title="Results" subtitle="Classical OpenCV compared with two CNN approaches on the casting test set.">
      {data.is_placeholder && (
        <div role="alert" data-testid="placeholder-banner"
          className="flex gap-3 items-start bg-amber-500/10 border border-amber-400/40 rounded-2xl p-4 mb-6 text-amber-100">
          <AlertTriangle className="shrink-0 mt-0.5 text-amber-300" size={20} />
          <p>Placeholder numbers: replace results.json with my real evaluation results.</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold mb-4">Accuracy, precision, recall and F1</h2>
          <div className="h-72" data-testid="metrics-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metricData} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
                <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={AXIS} />
                <YAxis domain={[0, 1]} tick={AXIS} />
                <Tooltip contentStyle={TOOLTIP} formatter={(v) => Number(v).toFixed(2)} />
                <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: "#cbd5e1" }}>{v}</span>} />
                {Object.keys(METRIC_COLORS).map((k) => (
                  <Bar key={k} dataKey={k} fill={METRIC_COLORS[k]} radius={[3, 3, 0, 0]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold mb-4">Speed (milliseconds per image, lower is faster)</h2>
          <div className="h-72" data-testid="speed-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={speedData} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
                <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={AXIS} />
                <YAxis tick={AXIS} />
                <Tooltip contentStyle={TOOLTIP} />
                <Bar dataKey="ms per image" fill="#2dd4bf" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <h2 className="text-2xl font-bold mt-10 mb-4">Confusion matrices</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {data.methods.map((m) => <ConfusionMatrix key={m.name} method={m} />)}
      </div>

      <div className="mt-6 flex gap-3 items-start bg-teal-400/10 border border-teal-400/40 rounded-2xl p-4">
        <Target className="shrink-0 mt-0.5 text-teal-300" size={22} />
        <p className="text-teal-50 font-medium">Recall matters most: a missed defect is more costly than a false alarm</p>
      </div>

      <h2 className="text-2xl font-bold mt-10 mb-4">Failure cases</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {(data.failure_cases || []).map((f) => (
          <Card key={f.title} className="p-5">
            <span className="font-mono text-xs text-amber-300 border border-amber-400/30 rounded-full px-2 py-0.5">{f.method}</span>
            <h3 className="font-semibold mt-3">{f.title}</h3>
            <p className="text-sm text-slate-300 mt-1">{f.reason}</p>
          </Card>
        ))}
      </div>
    </Page>
  );
}
