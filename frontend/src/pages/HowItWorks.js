import { useState } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import { Card, Page } from "../components/ui";

// Content for each block of the pipeline diagram.
const BLOCKS = [
  {
    name: "Image Input",
    explanation: "A top-view photo of the casting is loaded, converted to grayscale and resized to 300x300 pixels.",
    functions: ["cv2.imdecode", "cv2.cvtColor", "cv2.resize"],
    why: "One channel and one fixed size mean the same parameters work for every image, and it is faster. Colour adds little for surface defects on metal.",
  },
  {
    name: "Preprocessing",
    explanation: "A Gaussian blur removes grain, then CLAHE boosts local contrast so faint defects stand out.",
    functions: ["cv2.GaussianBlur", "cv2.createCLAHE", "clahe.apply"],
    why: "Blur comes first so CLAHE does not amplify noise. CLAHE works on 8x8 tiles, so a dark corner and a bright centre are each enhanced on their own terms.",
  },
  {
    name: "Detection",
    explanation: "Otsu thresholding finds dark regions (blowholes), Canny finds thin edges (cracks, scratches). Both are merged and cleaned up.",
    functions: ["cv2.threshold (THRESH_OTSU)", "cv2.Canny", "cv2.bitwise_and / bitwise_or", "cv2.morphologyEx (MORPH_CLOSE)", "cv2.findContours"],
    why: "Two detectors cover two defect shapes. Circular masks hide the disc border so it is not mistaken for a defect. Otsu picks the cut-off automatically, with a safety guard so plain metal texture is not split in half.",
  },
  {
    name: "Decision",
    explanation: "Every candidate region is measured. If at least one is larger than the area threshold, the casting is DEFECTIVE; otherwise OK.",
    functions: ["cv2.contourArea", "cv2.boundingRect", "len(boxes)"],
    why: "A simple rule is easy to explain and to tune. The area threshold is the knob that trades false alarms against missed defects.",
  },
  {
    name: "Output",
    explanation: "The decision, defect count and sizes are returned, and red boxes with area labels are drawn on the image.",
    functions: ["cv2.rectangle", "cv2.putText", "cv2.imencode"],
    why: "Showing where the defect is builds operator trust and makes it easy to debug wrong decisions.",
  },
];

const COMPARISON = [
  ["Training needed", "None. Parameters are tuned by hand.", "Yes. Needs labelled images and training time."],
  ["Speed", "Very fast on a normal CPU (a few milliseconds).", "Slower; often needs an accelerator for fast lines."],
  ["Explainability", "High. Every step is an image you can inspect.", "Lower. Needs tools like Grad-CAM to see why."],
  ["Accuracy", "Good for simple, high-contrast defects; sensitive to lighting.", "Usually higher, and more robust to variation."],
  ["Data needed", "A handful of images to tune.", "Hundreds to thousands of labelled images."],
  ["Best use case", "Stable lighting, simple defects, quick deployment, tight timing.", "Varied defects and textures, many part variants."],
];

export default function HowItWorks() {
  const [active, setActive] = useState(0);
  const block = BLOCKS[active];

  return (
    <Page title="How It Works" subtitle="Click a block to see what it does, which OpenCV functions it uses, and why.">
      {/* Interactive block diagram */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2" data-testid="diagram">
        {BLOCKS.map((b, i) => (
          <div key={b.name} className="flex flex-col md:flex-row items-center gap-2 md:flex-1">
            <button
              onClick={() => setActive(i)}
              aria-pressed={active === i}
              data-testid={"block-" + i}
              className={"w-full md:flex-1 rounded-xl border-2 px-3 py-4 text-center font-semibold transition " +
                (active === i
                  ? "border-teal-400 bg-teal-400/15 text-teal-200"
                  : "border-slate-700 bg-slate-800/70 text-slate-200 hover:border-slate-500")}
            >
              <span className="block font-mono text-xs text-teal-400 mb-1">STEP {i + 1}</span>
              {b.name}
            </button>
            {i < BLOCKS.length - 1 && (
              <>
                <ArrowRight className="hidden md:block text-slate-500 shrink-0" size={20} />
                <ArrowDown className="md:hidden text-slate-500 shrink-0" size={20} />
              </>
            )}
          </div>
        ))}
      </div>

      <Card className="mt-6 p-6" data-testid="block-detail">
        <h2 className="text-xl font-bold text-teal-300">{block.name}</h2>
        <p className="mt-2 text-slate-200">{block.explanation}</p>
        <h3 className="mt-5 text-sm font-semibold text-slate-400 uppercase tracking-wide">OpenCV functions used</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          {block.functions.map((f) => (
            <code key={f} className="font-mono text-sm bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-teal-200">{f}</code>
          ))}
        </div>
        <h3 className="mt-5 text-sm font-semibold text-slate-400 uppercase tracking-wide">Why</h3>
        <p className="mt-2 text-slate-200">{block.why}</p>
      </Card>

      {/* Comparison table */}
      <h2 className="text-2xl font-bold mt-12 mb-4">Classical vision vs CNN</h2>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm text-left min-w-[560px]">
          <thead>
            <tr className="border-b border-slate-700 text-slate-300">
              <th className="p-3 font-semibold"> </th>
              <th className="p-3 font-semibold text-teal-300">Classical (OpenCV)</th>
              <th className="p-3 font-semibold text-teal-300">CNN</th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON.map(([label, classical, cnn]) => (
              <tr key={label} className="border-b border-slate-800 last:border-0 align-top">
                <th className="p-3 font-semibold text-slate-200 whitespace-nowrap">{label}</th>
                <td className="p-3 text-slate-300">{classical}</td>
                <td className="p-3 text-slate-300">{cnn}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </Page>
  );
}
