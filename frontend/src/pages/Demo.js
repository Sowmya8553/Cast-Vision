import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2, RotateCcw, Upload, X } from "lucide-react";
import { apiGet, apiPost } from "../api";
import { Card, ErrorBox, Skeleton } from "../components/ui";

// Must match the defaults in backend/pipeline.py
const DEFAULT_PARAMS = { blur_kernel: 5, clahe_clip: 2, canny_low: 50, canny_high: 150, area_threshold: 60 };
const MAX_UPLOAD_MB = 5;
const DEBOUNCE_MS = 400;

const SLIDERS = [
  { key: "blur_kernel", label: "Blur kernel", min: 3, max: 15, step: 2, hint: "Bigger = smoother, but thin cracks fade" },
  { key: "clahe_clip", label: "CLAHE clip", min: 1, max: 6, step: 0.5, hint: "Higher = stronger local contrast" },
  { key: "canny_low", label: "Canny low", min: 10, max: 150, step: 1, hint: "Weak-edge limit" },
  { key: "canny_high", label: "Canny high", min: 50, max: 300, step: 1, hint: "Strong-edge limit" },
  { key: "area_threshold", label: "Area threshold (px)", min: 20, max: 1000, step: 10, hint: "Smaller regions are ignored as noise" },
];

export default function Demo() {
  // ---- data
  const [samples, setSamples] = useState([]);
  const [samplesLoading, setSamplesLoading] = useState(true);
  const [samplesError, setSamplesError] = useState(null);
  // selection is { type: "sample", id } or { type: "upload", file, previewUrl }
  const [selection, setSelection] = useState(null);
  const [params, setParams] = useState(DEFAULT_PARAMS);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [uploadMessage, setUploadMessage] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [modalStep, setModalStep] = useState(null);
  const [history, setHistory] = useState([]);

  // ---- refs
  const requestCounter = useRef(0); // lets us ignore out-of-date responses
  const debounceTimer = useRef(null);
  const didInit = useRef(false);
  const paramsRef = useRef(params);
  const fileInput = useRef(null);
  paramsRef.current = params;

  // ---- recent analyses (silently hidden if unavailable or empty)
  const loadHistory = useCallback(async () => {
    try {
      const rows = await apiGet("/history");
      setHistory(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setHistory([]);
    }
  }, []);

  // ---- run one analysis through POST /api/analyze
  const runAnalysis = useCallback(
    async (sel, prm) => {
      if (!sel) return;
      const myId = ++requestCounter.current;
      setLoading(true);
      setError(null);
      try {
        const form = new FormData();
        if (sel.type === "upload") form.append("file", sel.file);
        else form.append("sample_id", sel.id);
        Object.entries(prm).forEach(([key, value]) => form.append(key, String(value)));
        const data = await apiPost("/analyze", form);
        if (myId !== requestCounter.current) return; // a newer request replaced this one
        setResult(data);
        setTimeout(loadHistory, 700); // give the background DB write a moment
      } catch (err) {
        if (myId === requestCounter.current) setError(err.message);
      } finally {
        if (myId === requestCounter.current) setLoading(false);
      }
    },
    [loadHistory]
  );

  // ---- load the samples, auto-select the first defect sample and analyze it
  const init = useCallback(async () => {
    setSamplesLoading(true);
    setSamplesError(null);
    try {
      const list = await apiGet("/samples");
      setSamples(list);
      const first = list.find((s) => s.id.startsWith("defect")) || list[0];
      if (first) {
        const sel = { type: "sample", id: first.id };
        setSelection(sel);
        runAnalysis(sel, paramsRef.current);
      }
    } catch (err) {
      setSamplesError(err.message);
    } finally {
      setSamplesLoading(false);
    }
  }, [runAnalysis]);

  useEffect(() => {
    if (didInit.current) return; // React StrictMode runs effects twice in development
    didInit.current = true;
    init();
    loadHistory();
  }, [init, loadHistory]);

  // stop timers / free the upload preview when leaving the page or changing the image
  useEffect(() => () => clearTimeout(debounceTimer.current), []);
  useEffect(() => {
    return () => {
      if (selection && selection.previewUrl) URL.revokeObjectURL(selection.previewUrl);
    };
  }, [selection]);

  // close the enlarged-image modal with the Escape key
  useEffect(() => {
    if (!modalStep) return undefined;
    const onKey = (e) => e.key === "Escape" && setModalStep(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalStep]);

  // ---- user actions
  const selectSample = (id) => {
    clearTimeout(debounceTimer.current);
    const sel = { type: "sample", id };
    setSelection(sel);
    runAnalysis(sel, params);
  };

  const handleFile = (file) => {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setUploadMessage("Please choose a JPEG or PNG image.");
      return;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setUploadMessage("That file is " + (file.size / 1048576).toFixed(1) + " MB. The maximum is " + MAX_UPLOAD_MB + " MB.");
      return;
    }
    setUploadMessage(null);
    clearTimeout(debounceTimer.current);
    const sel = { type: "upload", file, previewUrl: URL.createObjectURL(file) };
    setSelection(sel);
    runAnalysis(sel, params);
  };

  const changeParam = (key, rawValue) => {
    const value = Number(rawValue);
    const next = { ...params, [key]: value };
    // keep Canny low < high so the backend never rejects the pair
    if (key === "canny_low" && value >= next.canny_high) next.canny_high = Math.min(300, value + 10);
    if (key === "canny_high" && value <= next.canny_low) next.canny_low = Math.max(10, value - 10);
    setParams(next);
    if (selection) {
      clearTimeout(debounceTimer.current); // re-run 400 ms after the last slider movement
      debounceTimer.current = setTimeout(() => runAnalysis(selection, next), DEBOUNCE_MS);
    }
  };

  const resetParams = () => {
    clearTimeout(debounceTimer.current);
    setParams(DEFAULT_PARAMS);
    if (selection) runAnalysis(selection, DEFAULT_PARAMS);
  };

  const analyzeNow = () => {
    clearTimeout(debounceTimer.current);
    runAnalysis(selection, params);
  };

  const retry = () => {
    if (samples.length === 0) init();
    else runAnalysis(selection, params);
  };

  const problem = error || samplesError;
  const resultStep = result && result.steps.find((s) => s.name === "result");
  const isDefective = result && result.decision === "DEFECTIVE";

  return (
    <main className="max-w-6xl mx-auto px-4 py-8 sm:py-10">
      <h1 className="text-3xl sm:text-4xl font-bold">Live Demo</h1>
      <p className="text-slate-300 mt-2">
        Pick a sample or upload a casting photo, tune the parameters and watch every processing step.
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[380px_1fr]">
        {/* ---------------- LEFT PANEL: input + parameters ---------------- */}
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="font-semibold mb-3">1. Choose an image</h2>
            {samplesLoading ? (
              <div className="grid grid-cols-3 gap-2">
                {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="aspect-square" />)}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2" data-testid="sample-list">
                {samples.map((s) => {
                  const selected = selection && selection.type === "sample" && selection.id === s.id;
                  return (
                    <button
                      key={s.id}
                      onClick={() => selectSample(s.id)}
                      data-testid={"sample-" + s.id}
                      aria-pressed={selected}
                      title={s.label}
                      className={"rounded-lg overflow-hidden border-2 transition " +
                        (selected ? "border-teal-400 ring-2 ring-teal-400/40" : "border-slate-700 hover:border-slate-500")}
                    >
                      <img src={s.image_base64} alt={s.label} className="w-full aspect-square object-cover" />
                      <span className="block text-[11px] py-1 bg-slate-900 text-slate-300 truncate px-1">{s.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Drag-and-drop upload zone */}
            <div
              data-testid="upload-zone"
              onClick={() => fileInput.current && fileInput.current.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current && fileInput.current.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]); }}
              role="button"
              tabIndex={0}
              className={"mt-4 border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition " +
                (dragging ? "border-teal-400 bg-teal-400/10" : "border-slate-600 hover:border-slate-400")}
            >
              <Upload className="mx-auto text-teal-400 mb-2" size={24} />
              <p className="text-sm text-slate-200">Drag and drop, or click to upload</p>
              <p className="text-xs text-slate-400 mt-1">JPEG or PNG, up to {MAX_UPLOAD_MB} MB</p>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png"
                className="hidden"
                data-testid="file-input"
                onChange={(e) => { handleFile(e.target.files[0]); e.target.value = ""; }}
              />
            </div>
            {uploadMessage && (
              <p role="alert" className="mt-2 text-sm text-red-300" data-testid="upload-error">{uploadMessage}</p>
            )}
            {selection && selection.type === "upload" && (
              <div className="mt-3 flex items-center gap-3 text-sm text-slate-300">
                <img src={selection.previewUrl} alt="Your upload" className="w-12 h-12 rounded object-cover border border-teal-400" />
                <span className="truncate">{selection.file.name}</span>
              </div>
            )}

            <button
              onClick={analyzeNow}
              disabled={!selection || loading}
              data-testid="analyze-button"
              className="mt-4 w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-teal-400 text-slate-900 font-semibold hover:bg-teal-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading && <Loader2 className="animate-spin" size={18} />}
              {loading ? "Analyzing..." : "Analyze"}
            </button>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold">2. Parameters</h2>
              <button
                onClick={resetParams}
                data-testid="reset-button"
                className="inline-flex items-center gap-1 text-sm text-teal-300 hover:text-teal-200 whitespace-nowrap"
              >
                <RotateCcw size={14} /> Reset to defaults
              </button>
            </div>
            <div className="space-y-4">
              {SLIDERS.map((s) => (
                <div key={s.key}>
                  <label htmlFor={"slider-" + s.key} className="flex justify-between text-sm">
                    <span>{s.label}</span>
                    <span className="font-mono text-teal-300" data-testid={"value-" + s.key}>{params[s.key]}</span>
                  </label>
                  <input
                    id={"slider-" + s.key}
                    data-testid={"slider-" + s.key}
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={params[s.key]}
                    onChange={(e) => changeParam(s.key, e.target.value)}
                    className="w-full accent-teal-400"
                  />
                  <p className="text-xs text-slate-400">{s.hint}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* ---------------- RIGHT PANEL: results ---------------- */}
        <div className="min-w-0">
          {problem && <ErrorBox message={problem} onRetry={retry} />}

          {!problem && !result && (loading || samplesLoading) && (
            <div className="space-y-4" data-testid="result-skeleton">
              <Skeleton className="h-28" />
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-52" />)}
              </div>
            </div>
          )}

          {!problem && !result && !loading && !samplesLoading && (
            <Card className="p-8 text-center text-slate-300">Select a sample or upload an image to begin.</Card>
          )}

          {result && (
            <div className={"space-y-5 transition-opacity " + (loading ? "opacity-60" : "opacity-100")}>
              <Card className="p-5 flex flex-wrap items-center gap-5">
                <div
                  data-testid="decision-badge"
                  aria-live="polite"
                  className={"px-6 py-3 rounded-xl text-2xl font-bold font-mono tracking-wide border " +
                    (isDefective ? "bg-red-500/20 text-red-300 border-red-500/50" : "bg-green-500/20 text-green-300 border-green-500/50")}
                >
                  {result.decision}
                </div>
                <div className="grid grid-cols-3 gap-5 flex-1 min-w-[240px]">
                  <div>
                    <div className="text-xs text-slate-400">Defects</div>
                    <div className="font-mono text-2xl" data-testid="defect-count">{result.defect_count}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Largest area</div>
                    <div className="font-mono text-2xl" data-testid="largest-area">{result.largest_area}<span className="text-sm text-slate-400"> px</span></div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Processing</div>
                    <div className="font-mono text-2xl" data-testid="processing-ms">{result.processing_ms}<span className="text-sm text-slate-400"> ms</span></div>
                  </div>
                </div>
                {loading && <Loader2 className="animate-spin text-teal-400" size={22} />}
              </Card>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-4" data-testid="step-list">
                {result.steps.map((step, index) => (
                  <Card key={step.name} className="overflow-hidden">
                    <button
                      onClick={() => setModalStep(step)}
                      className="block w-full bg-black"
                      data-testid={"step-" + step.name}
                      aria-label={"Enlarge " + step.title}
                    >
                      <img src={step.image} alt={step.title} className="w-full aspect-square object-contain" />
                    </button>
                    <div className="p-3">
                      <div className="text-sm font-semibold">
                        <span className="font-mono text-teal-400">{index + 1}.</span> {step.title}
                      </div>
                      <p className="text-xs text-slate-300 mt-1">{step.explanation}</p>
                    </div>
                  </Card>
                ))}
              </div>

              {resultStep && (
                <a
                  href={resultStep.image}
                  download="castvision-result.png"
                  data-testid="download-button"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-teal-400/50 text-teal-300 hover:bg-teal-400/10"
                >
                  <Download size={18} /> Download result image
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Recent analyses (hidden when empty) */}
      {history.length > 0 && (
        <Card className="mt-8 p-5" data-testid="history">
          <h2 className="font-semibold mb-3">Recent analyses</h2>
          <ul className="divide-y divide-slate-700 text-sm">
            {history.map((row, i) => (
              <li key={i} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-400 font-mono">{formatTime(row.timestamp)}</span>
                <span className={"font-mono font-semibold " + (row.decision === "DEFECTIVE" ? "text-red-300" : "text-green-300")}>
                  {row.decision}
                </span>
                <span className="font-mono text-slate-300">largest {row.largest_area} px</span>
                <span className="font-mono text-slate-300">{row.processing_ms} ms</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Enlarged image modal */}
      {modalStep && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setModalStep(null)}
          role="dialog"
          aria-modal="true"
          aria-label={modalStep.title}
          data-testid="image-modal"
        >
          <div className="relative max-w-xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setModalStep(null)}
              className="absolute -top-3 -right-3 p-2 rounded-full bg-slate-700 hover:bg-slate-600"
              aria-label="Close"
              data-testid="modal-close"
            >
              <X size={18} />
            </button>
            <img src={modalStep.image} alt={modalStep.title} className="w-full rounded-xl bg-black" />
            <p className="text-center mt-3 font-semibold">{modalStep.title}</p>
            <p className="text-center text-sm text-slate-300">{modalStep.explanation}</p>
          </div>
        </div>
      )}
    </main>
  );
}

/** "2026-12-01T06:13:32+00:00" -> local time string; falls back to the raw text. */
function formatTime(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleTimeString();
}
