import { useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { Card, Page } from "../components/ui";

const QA = [
  ["What is a convolution?",
   "A small grid of weights (a kernel, for example 3x3) slides across the image. At each position it multiplies and sums the pixels underneath, producing a feature map that highlights something such as an edge or a texture. In a CNN the kernel weights are learned. In this project the Gaussian blur and the Sobel step inside Canny are fixed convolutions."],
  ["What does pooling do?",
   "It shrinks a feature map by keeping one value (max pooling) or the average of each small window. This cuts computation, makes the network a little tolerant to small shifts, and widens what each neuron can see. The cost is lost fine detail, which is why very small defects can disappear."],
  ["What is overfitting?",
   "The model memorises the training images instead of learning the general pattern: very high training accuracy, noticeably lower accuracy on new images. Fixes are more data, data augmentation, dropout, weight decay, early stopping, a smaller model, or transfer learning. You spot it by comparing training and validation curves."],
  ["What is class imbalance and how do you handle it?",
   "One class is much more common than the other. On a real line most parts are OK, so a model can look good by always saying OK. Handle it with class weights, oversampling or augmenting the defect class, focal loss, stratified splits, and by judging with recall, precision and F1. Interesting detail: in the Kaggle casting set the defective class is actually the larger one."],
  ["Precision vs recall?",
   "Precision = TP / (TP + FP): of the parts I flagged, how many were truly defective. Recall = TP / (TP + FN): of all truly defective parts, how many I caught. In inspection a missed defect usually costs more than a false alarm, so I favour recall and then work to keep precision acceptable."],
  ["Why is accuracy not enough?",
   "If 99% of parts are OK, a model that always answers OK is 99% accurate and finds zero defects. The confusion matrix, recall, precision and F1 show how the model behaves on the rare class that matters."],
  ["Why Otsu thresholding?",
   "Otsu automatically chooses the brightness cut-off that best separates the histogram into two groups (it maximises between-class variance), so I do not hand-pick a number and it adapts when lighting shifts. Its weakness: it always splits a histogram in two, even for plain texture. So I compute it only inside the disc and add a guard that keeps the cut-off well below the average brightness."],
  ["Why CLAHE?",
   "CLAHE is contrast-limited adaptive histogram equalisation. It boosts contrast in small 8x8 tiles, so faint defects stand out even where the image is dark or bright overall. The clip limit stops it from amplifying noise, which plain global equalisation would do."],
  ["What does Canny edge detection do?",
   "It (1) smooths the image, (2) finds gradient strength and direction with Sobel filters, (3) thins edges with non-maximum suppression, and (4) applies two thresholds with hysteresis: strong edges are kept, and weak edges are kept only if connected to strong ones. Cracks and scratches produce exactly these thin, strong edges."],
  ["What are contours?",
   "Contours are the curves that follow the boundary of connected white regions in a binary image. cv2.findContours returns them; I then use cv2.contourArea to measure each region and cv2.boundingRect to draw a box. RETR_EXTERNAL keeps only outer boundaries."],
  ["Why Gaussian blur first?",
   "Noise and grain create tiny false edges and speckles. A Gaussian blur averages neighbouring pixels with the most weight at the centre, which removes this high-frequency noise before thresholding and edge detection. The trade-off is that too much blur erases thin cracks, so the kernel size is a slider."],
  ["Classical vision vs CNN: what are the trade-offs?",
   "Classical: no training data, very fast, fully explainable, but sensitive to lighting and hand-tuned. CNN: needs labelled data and training, usually more accurate and robust to variation, but less explainable and heavier. In practice a hybrid works well: fast classical checks first, a CNN for the hard cases."],
  ["How would you deploy this on a production line?",
   "Industrial camera and lens positioned at a fixed distance; controlled, shielded lighting (ring or dome light) so images look the same every time; a trigger from a photoelectric sensor or encoder so the image is taken when the part is in position; an edge device (industrial PC or embedded board) running the inspection within the cycle time; the OK/NOT OK signal sent to a PLC to drive a reject mechanism; plus image logging for retraining and regular calibration checks."],
  ["How would you reduce false alarms?",
   "Fix lighting first, because most false alarms come from reflections. Then mask regions that are not inspected (like the disc rim), raise the area threshold, tune parameters on a validation set, require the defect to appear in more than one frame or angle, add a CNN as a second-stage check, and retrain with the false-alarm images collected from the line."],
  ["How would you handle new defect types?",
   "Collect and label even a few examples. For the classical pipeline, add or adjust a detector for that shape. For a CNN, fine-tune with transfer learning and augmentation. For defects not seen yet, anomaly detection (learn what OK looks like and flag anything different) is a good safety net, with a human review loop and periodic retraining."],
];

const PITCH = `Hello, I'm [Your Name]. I built CastVision, a web app that inspects metal castings and tells OK parts from defective ones, and shows exactly where the defect is.

The problem: in manufacturing, visual inspection by people is slow and inconsistent, and a missed defect is expensive. So I built an automated inspector.

How it works: the image is converted to grayscale and blurred to remove grain. CLAHE then boosts local contrast so faint defects show up. Otsu thresholding finds dark regions like blowholes, and Canny edge detection finds thin cracks and scratches. I merge the two, clean the result with a morphological closing, measure each region with contours, and ignore anything below an area threshold. If any region remains, the part is DEFECTIVE.

Every step is shown as an image in the live demo, and the parameters are sliders, so you can see how each choice changes the result. The demo runs on synthetic casting images generated by code, and it also accepts uploads.

I also compared this classical approach with a baseline CNN and a MobileNetV2 transfer-learning model. My results: [add your real accuracy, recall and speed here]. I focus on recall, because a missed defect costs more than a false alarm.

If I were deploying it on a line, I would add controlled lighting, a sensor trigger, an edge device, and a PLC signal to reject parts.

What I enjoyed most was connecting the image processing to a practical inspection problem. I would love to bring that to Soliton's machine vision and automation work. Thank you.`;

function QuestionItem({ question, answer, index }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        data-testid={"question-" + index}
        className="w-full flex items-center justify-between gap-3 text-left p-4 hover:bg-slate-700/30"
      >
        <span className="font-semibold">
          <span className="font-mono text-teal-400 mr-2">{index + 1}.</span>{question}
        </span>
        <ChevronDown className={"shrink-0 text-slate-400 transition-transform " + (open ? "rotate-180" : "")} size={20} />
      </button>
      {open && <p className="px-4 pb-4 text-slate-200" data-testid={"answer-" + index}>{answer}</p>}
    </Card>
  );
}

export default function Interview() {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(null);

  // Copy the pitch text. Uses the Clipboard API, with a textarea fallback for older browsers.
  const copyPitch = async () => {
    setCopyError(null);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(PITCH);
      } else {
        const box = document.createElement("textarea");
        box.value = PITCH;
        document.body.appendChild(box);
        box.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(box);
        if (!ok) throw new Error("copy failed");
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      setCopyError("Could not copy automatically. Please select the text and copy it manually.");
    }
  };

  return (
    <Page title="Interview Prep" subtitle="Concise answers to likely questions, plus a 2-minute project pitch.">
      <Card className="p-6 mb-8" data-testid="pitch-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-teal-300">2-minute project pitch</h2>
          <button
            onClick={copyPitch}
            data-testid="copy-pitch"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-teal-400/50 text-teal-300 hover:bg-teal-400/10"
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "Copied!" : "Copy to clipboard"}
          </button>
        </div>
        {copyError && <p role="alert" className="text-sm text-red-300 mt-2">{copyError}</p>}
        <p className="text-sm text-amber-200 mt-3">
          Fill in the parts in [square brackets] before the interview, especially your real results.
        </p>
        <div className="mt-3 whitespace-pre-line text-slate-200 leading-relaxed">{PITCH}</div>
      </Card>

      <h2 className="text-2xl font-bold mb-4">15 likely questions</h2>
      <div className="space-y-3">
        {QA.map(([q, a], i) => <QuestionItem key={q} question={q} answer={a} index={i} />)}
      </div>
    </Page>
  );
}
