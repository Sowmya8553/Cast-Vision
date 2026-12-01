# CastVision: Visual Defect Detection for Casting Products

A full-stack web app that inspects top-view images of metal castings and decides **OK** or **DEFECTIVE**,
showing every processing step and drawing a box around each defect. Built as a live demo and portfolio piece
for machine-vision / test-and-measurement roles.

The detection uses **classical computer vision only** (OpenCV: blur, CLAHE, Otsu, Canny, contours).
There is no deep-learning library anywhere in the project. The CNN numbers on the Results page are
placeholders until you add your own evaluation (see below).

## Architecture

```
React (Create React App) + Tailwind + recharts        FastAPI + OpenCV (headless)
frontend/                                  --HTTP-->  backend/
  src/pages/   Home, Demo, HowItWorks,                  server.py    routes (all under /api), validation, optional MongoDB
               Results, Dataset, Interview              pipeline.py  the OpenCV defect-detection pipeline
  src/api.js   the only file that calls the backend     samples.py   synthetic casting image generator (6 demo samples)
  src/components/  Navbar, Footer, ErrorBoundary, ui    results.json static (placeholder) evaluation numbers
```

How one analysis works:

1. The browser sends a sample id or an uploaded JPEG/PNG plus 5 parameters to `POST /api/analyze`.
2. The backend converts the image to 300x300 grayscale and runs the pipeline:
   **Gaussian blur -> CLAHE -> Otsu threshold -> Canny edges -> OR them -> morphological closing -> contours -> area filter**.
3. If at least one contour is larger than the area threshold the casting is `DEFECTIVE`, otherwise `OK`.
4. The response contains the decision, the boxes, and all 6 step images as base64 PNG data URLs, so no image files are ever served.

Two details worth knowing for interviews (both explained in `pipeline.py`):

* **Circular masks.** The threshold is limited to the disc (radius 130, shrunk by half the blur kernel because blur smears the dark
  background into the rim) and the edges to a smaller disc (radius 125), so the disc border is never reported as a defect.
* **Otsu guard.** Otsu always splits a histogram in two, even for plain metal texture, which would flag good parts. The cut-off
  is therefore limited to `mean - 2.5 * std` of the pixels inside the disc.

## Default parameters

| Parameter | Default | Allowed range (API) |
|---|---|---|
| `blur_kernel` | 5 | odd integer 3-15 (even values are bumped to the next odd number) |
| `clahe_clip` | 2.0 | 1-6 |
| `canny_low` | 50 | 0-500, must be lower than `canny_high` |
| `canny_high` | 150 | 1-500 |
| `area_threshold` | 60 | 0-100000 (the demo slider offers 20-1000) |

With these defaults the 3 OK samples return OK and the 3 defect samples return DEFECTIVE.
`area_threshold` is the precision/recall knob: a higher value removes false alarms but misses small defects
(on the synthetic subtle-defect test, raising it from 60 to 75 missed 30% of them instead of 3%). Because a missed defect costs more
than a false alarm, 60 is the chosen operating point.

## Run locally

Requirements: Python 3.10+ and Node.js 18+. MongoDB is **optional**.

**Backend**
```bash
cd backend
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8001
```

**Frontend** (in a second terminal)
```bash
cd frontend
npm install
npm start          # development server on http://localhost:3000
# or: npm run build   (production build in frontend/build)
```

`frontend/.env` contains `REACT_APP_BACKEND_URL=http://localhost:8001`. The frontend calls
`REACT_APP_BACKEND_URL + "/api/..."` and nothing else. If you deploy somewhere else, change that value and rebuild
(it is baked in at build time).

**Optional MongoDB history.** Set `MONGO_URL` (and optionally `DB_NAME`, default `castvision`) as environment variables or in
`backend/.env`. Each analysis is then stored (timestamp, decision, largest area, processing time) and the last 10 appear under
"Recent analyses" on the demo page. Without MongoDB, or if it is unreachable, everything else works the same and the list is hidden.

## API endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | `{"status":"ok"}` |
| GET | `/api/samples` | The 6 synthetic samples: `[{id, label, image_base64}]` |
| POST | `/api/analyze` | Multipart form: `file` (JPEG/PNG, max 5 MB) **or** `sample_id`, plus optional `blur_kernel`, `clahe_clip`, `canny_low`, `canny_high`, `area_threshold`. Returns `{decision, defect_count, largest_area, boxes, processing_ms, steps, params_used}`. Invalid input returns HTTP 400 with a readable `detail` message. |
| GET | `/api/results` | Contents of `backend/results.json` |
| GET | `/api/history` | Last 10 analyses (empty list without a database) |

Quick test:
```bash
curl localhost:8001/api/health
curl -X POST localhost:8001/api/analyze -F sample_id=defect_1 | head -c 300
curl -X POST localhost:8001/api/analyze -F file=@my_casting.png -F area_threshold=80 | head -c 300
```

## Replace the placeholder results with your real numbers

The Results page and the stats strip on the Home page read `backend/results.json`.

1. Evaluate your methods on the real test set and compute accuracy, precision, recall, F1, and the confusion counts
   (`tn`, `fp`, `fn`, `tp`) plus the average milliseconds per image.
2. Edit `backend/results.json` with those numbers. Keep the same structure (one object per method inside `methods`).
3. Set `"is_placeholder": false`. The orange "Placeholder numbers" banner disappears.
4. Update the `failure_cases` list with real examples you found.
5. Also fill in the `[square brackets]` in the interview pitch (`frontend/src/pages/Interview.js`).

You can run the **classical** pipeline on the real test images yourself, for example:
```python
import cv2, glob
from pipeline import analyze_image, to_gray_300, DEFAULTS   # run from the backend folder
for path in glob.glob("casting_data/test/def_front/*.jpeg"):
    gray = to_gray_300(cv2.imread(path, cv2.IMREAD_UNCHANGED))
    print(path, analyze_image(gray, **DEFAULTS)["decision"])
```
The CNN / MobileNetV2 results must come from your own training runs (those are not part of this app).

## Add real casting images

* **Try them in the demo:** use the upload box on the Live Demo page, or `POST /api/analyze` with `file=`.
  Images are converted to grayscale and resized to 300x300, so any JPEG/PNG works. The default parameters were tuned
  on the synthetic samples, so with real images use the sliders to retune them.
* **Dataset:** download "Real-life industrial dataset of casting product" from Kaggle (folders `ok_front` and `def_front`).
  Do not commit the images if you are unsure about the licence; keep them outside the repository.
* **Make them demo samples:** copy a few images into a folder such as `backend/real_samples/`, load them with
  `cv2.imread(..., cv2.IMREAD_GRAYSCALE)` and add them to `SAMPLE_CACHE` in `server.py` and to the sample list returned by `/api/samples`.

## Personalise

* Footer: `frontend/src/components/Footer.js` ("Built by [Your Name] | GitHub: [placeholder link]").
* Interview pitch: `frontend/src/pages/Interview.js` (the `PITCH` text).
