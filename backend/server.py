"""
server.py - CastVision FastAPI backend.

Run:  uvicorn server:app --host 0.0.0.0 --port 8001
All routes live under the /api prefix.
"""
import json
import math
import os
import threading
import time
from datetime import datetime, timezone

import cv2
import numpy as np
from fastapi import APIRouter, BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

import pipeline
from samples import SAMPLE_SPECS, get_sample_image

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RESULTS_PATH = os.path.join(BASE_DIR, "results.json")
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


# ---------------------------------------------------------------- optional MongoDB
def _load_env_file():
    """Tiny .env reader (so we need no extra package). Real environment variables win."""
    path = os.path.join(BASE_DIR, ".env")
    if not os.path.exists(path):
        return
    with open(path) as fh:
        for line in fh:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file()

_mongo_client = None
_mongo_failed_at = 0.0          # time of the last connection failure
_mongo_lock = threading.Lock()
MONGO_RETRY_SECONDS = 30        # after a failure, don't retry for a while (keeps the API fast)


def get_collection():
    """
    Return the "analyses" collection, or None when MongoDB is not configured/reachable.
    The database is OPTIONAL: the app works fully without it.
    """
    global _mongo_client, _mongo_failed_at
    url = os.environ.get("MONGO_URL")
    if not url:
        return None
    if time.time() - _mongo_failed_at < MONGO_RETRY_SECONDS:
        return None
    try:
        with _mongo_lock:
            if _mongo_client is None:
                from pymongo import MongoClient
                _mongo_client = MongoClient(url, serverSelectionTimeoutMS=800)
            _mongo_client.admin.command("ping")          # fails fast if the server is down
        return _mongo_client[os.environ.get("DB_NAME", "castvision")]["analyses"]
    except Exception:
        _mongo_failed_at = time.time()
        return None


def save_analysis(decision, largest_area, processing_ms):
    """Store one analysis record. Any error is ignored on purpose."""
    try:
        collection = get_collection()
        if collection is not None:
            collection.insert_one({
                "timestamp": datetime.now(timezone.utc),
                "decision": decision,
                "largest_area": largest_area,
                "processing_ms": processing_ms,
            })
    except Exception:
        pass


# ---------------------------------------------------------------- app + CORS
app = FastAPI(title="CastVision API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=False,
                   allow_methods=["*"], allow_headers=["*"])
router = APIRouter(prefix="/api")

# The 6 demo samples are generated once at start-up and cached.
SAMPLE_CACHE = {sid: get_sample_image(sid) for sid in SAMPLE_SPECS}


# ---------------------------------------------------------------- input validation helpers
def _parse_number(raw, name, low, high, integer):
    """Parse a form value; raise HTTP 400 with a clear message when invalid."""
    if raw is None or str(raw).strip() == "":
        return None
    try:
        value = float(raw)
    except (TypeError, ValueError):
        raise HTTPException(400, "Parameter '%s' must be a number." % name)
    if not math.isfinite(value):
        raise HTTPException(400, "Parameter '%s' must be a finite number." % name)
    if integer:
        if not float(value).is_integer():
            raise HTTPException(400, "Parameter '%s' must be a whole number." % name)
        value = int(value)
    if value < low or value > high:
        raise HTTPException(400, "Parameter '%s' must be between %s and %s." % (name, low, high))
    return value


def _decode_upload(data):
    """Check the bytes are really a JPEG or PNG (magic bytes), then decode them."""
    is_png = data[:8] == b"\x89PNG\r\n\x1a\n"
    is_jpeg = data[:3] == b"\xff\xd8\xff"
    if not (is_png or is_jpeg):
        raise HTTPException(400, "Unsupported file type. Please upload a JPEG or PNG image.")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
    if img is None:
        raise HTTPException(400, "The image could not be read. The file may be corrupted.")
    return img


# ---------------------------------------------------------------- endpoints
@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/samples")
def samples():
    return [{"id": sid, "label": SAMPLE_SPECS[sid][0], "image_base64": pipeline.to_data_url(img)}
            for sid, img in SAMPLE_CACHE.items()]


@router.post("/analyze")
async def analyze(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(None),
    sample_id: str = Form(None),
    blur_kernel: str = Form(None),
    clahe_clip: str = Form(None),
    canny_low: str = Form(None),
    canny_high: str = Form(None),
    area_threshold: str = Form(None),
):
    # 1) Validate parameters (missing ones fall back to the defaults)
    d = pipeline.DEFAULTS
    blur = _parse_number(blur_kernel, "blur_kernel", 3, 15, True)
    clip = _parse_number(clahe_clip, "clahe_clip", 1, 6, False)
    c_low = _parse_number(canny_low, "canny_low", 0, 500, True)
    c_high = _parse_number(canny_high, "canny_high", 1, 500, True)
    area = _parse_number(area_threshold, "area_threshold", 0, 100000, True)
    blur = d["blur_kernel"] if blur is None else blur
    clip = d["clahe_clip"] if clip is None else clip
    c_low = d["canny_low"] if c_low is None else c_low
    c_high = d["canny_high"] if c_high is None else c_high
    area = d["area_threshold"] if area is None else area
    if blur % 2 == 0:
        blur += 1                      # blur kernel must be odd
    if c_low >= c_high:
        raise HTTPException(400, "Parameter 'canny_low' must be smaller than 'canny_high'.")

    # 2) Get the image: an uploaded file OR a built-in sample
    if file is not None and file.filename:
        data = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(data) > MAX_UPLOAD_BYTES:
            raise HTTPException(400, "File is too large. The maximum size is 5 MB.")
        if len(data) == 0:
            raise HTTPException(400, "The uploaded file is empty.")
        raw = _decode_upload(data)
    elif sample_id:
        if sample_id not in SAMPLE_CACHE:
            raise HTTPException(400, "Unknown sample_id '%s'." % sample_id)
        raw = SAMPLE_CACHE[sample_id]
    else:
        raise HTTPException(400, "Please provide an image file or a sample_id.")

    # 3) Run the pipeline
    try:
        gray = pipeline.to_gray_300(raw)
        res = pipeline.analyze_image(gray, blur, clip, c_low, c_high, area)
        steps = pipeline.build_steps(res["images"])
    except ValueError as err:
        raise HTTPException(400, "Could not process this image: %s" % err)
    except Exception:
        raise HTTPException(400, "Could not process this image. Try a different file.")

    # 4) Save to MongoDB in the background (silently skipped if unavailable)
    background_tasks.add_task(save_analysis, res["decision"], res["largest_area"], res["processing_ms"])

    return {
        "decision": res["decision"],
        "defect_count": res["defect_count"],
        "largest_area": res["largest_area"],
        "boxes": res["boxes"],
        "processing_ms": res["processing_ms"],
        "steps": steps,
        "params_used": {"blur_kernel": blur, "clahe_clip": clip, "canny_low": c_low,
                        "canny_high": c_high, "area_threshold": area},
    }


@router.get("/results")
def results():
    try:
        with open(RESULTS_PATH, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        raise HTTPException(500, "results.json could not be loaded. Check the file is valid JSON.")


@router.get("/history")
def history():
    """Last 10 analyses (empty list when the database is unavailable)."""
    try:
        collection = get_collection()
        if collection is None:
            return []
        rows = collection.find({}, {"_id": 0}).sort("timestamp", -1).limit(10)
        out = []
        for row in rows:
            ts = row.get("timestamp")
            if hasattr(ts, "tzinfo") and ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)      # Mongo returns naive UTC datetimes
            out.append({
                "timestamp": ts.isoformat() if hasattr(ts, "isoformat") else str(ts),
                "decision": row.get("decision"),
                "largest_area": row.get("largest_area"),
                "processing_ms": row.get("processing_ms"),
            })
        return out
    except Exception:
        return []


app.include_router(router)
