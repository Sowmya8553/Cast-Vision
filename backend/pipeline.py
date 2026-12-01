"""
pipeline.py - Classical computer-vision defect detection (OpenCV only, no ML).

Steps:  original -> blur -> CLAHE -> threshold (Otsu) -> edges (Canny)
        -> combine (OR) -> morphological closing -> contours -> decision
"""
import base64
import time

import cv2
import numpy as np

SIZE = 300
CENTER = (SIZE // 2, SIZE // 2)
THRESHOLD_MASK_RADIUS = 130   # ignore everything outside the disc for thresholding (see note below)
EDGE_MASK_RADIUS = 125        # smaller (eroded) mask for edges, removes the disc border
MAX_BOXES_RETURNED = 100      # keep the JSON small even with extreme parameters

# Default parameters (tuned so the 3 OK samples pass and the 3 defect samples fail)
DEFAULTS = {
    "blur_kernel": 5,
    "clahe_clip": 2.0,
    "canny_low": 50,
    "canny_high": 150,
    "area_threshold": 60,
}

# How far below the average brightness a pixel must be before Otsu may call it "defect".
# Otsu always splits a histogram in two, even for plain texture, so this guard stops it
# from marking half of a perfectly good casting as defective.
OTSU_GUARD_SIGMAS = 2.5


# ---------------------------------------------------------------- helpers
def to_data_url(img):
    """Encode a numpy image as a base64 PNG data URL (so the browser can show it directly)."""
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise ValueError("Could not encode image")
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def to_gray_300(img):
    """
    Convert ANY decoded image (gray, 3-channel, 4-channel, 16-bit...) to a
    300x300 8-bit grayscale image.
    """
    if img is None or img.size == 0:
        raise ValueError("Empty image")
    if img.dtype != np.uint8:                       # e.g. 16-bit PNG -> 8-bit
        img = cv2.normalize(img, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    if img.ndim == 3:
        channels = img.shape[2]
        if channels == 1:
            img = img[:, :, 0]
        elif channels == 3:
            img = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        elif channels == 4:
            img = cv2.cvtColor(img, cv2.COLOR_BGRA2GRAY)
        else:
            raise ValueError("Unsupported number of channels: %d" % channels)
    elif img.ndim != 2:
        raise ValueError("Unsupported image shape")
    if img.shape[0] < 2 or img.shape[1] < 2:
        raise ValueError("Image is too small")
    return cv2.resize(img, (SIZE, SIZE), interpolation=cv2.INTER_AREA)


def circle_mask(radius):
    """White filled circle (radius px) on black, centred on the image."""
    mask = np.zeros((SIZE, SIZE), np.uint8)
    cv2.circle(mask, CENTER, radius, 255, -1)
    return mask


def otsu_dark_threshold(enhanced, mask):
    """
    Otsu threshold computed ONLY from pixels inside the mask (the dark background
    must not influence it), then limited by the guard described above.
    Returns the threshold value (0..255).
    """
    inside = enhanced[mask > 0]
    if inside.size == 0:
        return 0
    otsu_value, _ = cv2.threshold(inside.reshape(-1, 1), 0, 255,
                                  cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    guard = float(inside.mean()) - OTSU_GUARD_SIGMAS * float(inside.std())
    return int(max(0, min(otsu_value, guard)))


# ---------------------------------------------------------------- main pipeline
def analyze_image(gray, blur_kernel, clahe_clip, canny_low, canny_high, area_threshold):
    """
    Run the whole pipeline on a 300x300 grayscale image.
    Returns a dict with the decision, boxes and the 6 step images (as numpy arrays).
    """
    start = time.perf_counter()

    # Step 1 - original (already grayscale 300x300)
    original = gray

    # Step 2 - Gaussian blur: removes grain/noise so it is not mistaken for defects
    k = int(blur_kernel)
    if k % 2 == 0:
        k += 1
    blurred = cv2.GaussianBlur(original, (k, k), 0)

    # Step 3 - CLAHE: local contrast boost (tiles of 8x8)
    clahe = cv2.createCLAHE(clipLimit=float(clahe_clip), tileGridSize=(8, 8))
    enhanced = clahe.apply(blurred)

    # Step 4 - Otsu threshold (dark = defect), restricted to the disc.
    # The blur smears the dark background about k/2 pixels into the rim of the disc, so the
    # mask is shrunk by that amount; otherwise the rim itself would show up as a "defect".
    threshold_mask = circle_mask(THRESHOLD_MASK_RADIUS - k // 2)
    t_value = otsu_dark_threshold(enhanced, threshold_mask)
    _, thresh = cv2.threshold(enhanced, t_value, 255, cv2.THRESH_BINARY_INV)
    thresh = cv2.bitwise_and(thresh, threshold_mask)

    # Step 5 - Canny edges, restricted to a smaller disc so the rim is not detected
    edge_mask = circle_mask(EDGE_MASK_RADIUS)
    edges = cv2.Canny(enhanced, int(canny_low), int(canny_high))
    edges = cv2.bitwise_and(edges, edge_mask)

    # Step 6 - combine, close small gaps, find defect candidates
    combined = cv2.bitwise_or(thresh, edges)
    closed = cv2.morphologyEx(combined, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    boxes = []
    for c in contours or []:                     # `or []` -> safe if no contours
        area = float(cv2.contourArea(c))
        if area < area_threshold:
            continue                              # too small -> noise
        x, y, w, h = cv2.boundingRect(c)
        boxes.append({"x": int(x), "y": int(y), "w": int(w), "h": int(h), "area": int(round(area))})
    boxes.sort(key=lambda b: b["area"], reverse=True)

    defect_count = len(boxes)
    decision = "DEFECTIVE" if defect_count > 0 else "OK"
    largest_area = boxes[0]["area"] if boxes else 0
    processing_ms = round((time.perf_counter() - start) * 1000.0, 1)

    # Result picture: red boxes + area labels on a colour copy of the original
    result = cv2.cvtColor(original, cv2.COLOR_GRAY2BGR)
    if boxes:
        for b in boxes[:MAX_BOXES_RETURNED]:
            cv2.rectangle(result, (b["x"], b["y"]), (b["x"] + b["w"], b["y"] + b["h"]), (0, 0, 255), 2)
            # Label: white text on a solid red tag, so it is readable on any background
            text = "%dpx" % b["area"]
            (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.4, 1)
            tag_x = max(0, min(b["x"], SIZE - tw - 6))
            tag_top = b["y"] - th - 6                  # above the box...
            if tag_top < 0:
                tag_top = b["y"] + 2                   # ...or just inside it when at the top edge
            cv2.rectangle(result, (tag_x, tag_top), (tag_x + tw + 6, tag_top + th + 6), (0, 0, 255), -1)
            cv2.putText(result, text, (tag_x + 3, tag_top + th + 2),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1, cv2.LINE_AA)
    else:
        # No defect: one green box around the inspected disc
        cv2.rectangle(result, (15, 15), (SIZE - 15, SIZE - 15), (0, 200, 0), 2)
        cv2.putText(result, "OK", (20, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 200, 0), 2, cv2.LINE_AA)

    return {
        "decision": decision,
        "defect_count": defect_count,
        "largest_area": largest_area,
        "boxes": boxes[:MAX_BOXES_RETURNED],
        "processing_ms": processing_ms,
        "otsu_threshold": t_value,
        "images": {
            "original": original, "blurred": blurred, "enhanced": enhanced,
            "threshold": thresh, "edges": edges, "result": result,
        },
    }


# One short plain-English sentence per step
STEP_INFO = [
    ("original", "Original",
     "The input image converted to grayscale and resized to 300x300 pixels."),
    ("blurred", "Blurred",
     "A Gaussian blur smooths grain and noise so tiny speckles are not mistaken for defects."),
    ("enhanced", "CLAHE",
     "Boosts local contrast so faint defects become visible without over-brightening the image."),
    ("threshold", "Threshold",
     "Otsu thresholding automatically picks the brightness cut-off that separates dark defect pixels from normal metal."),
    ("edges", "Edges",
     "Canny edge detection traces sharp brightness changes, which is where cracks and scratches show up."),
    ("result", "Result",
     "Dark and edge regions are merged, small ones are ignored, and the rest are boxed with their area in pixels."),
]


def build_steps(images):
    """Turn the numpy step images into the JSON structure the frontend expects."""
    return [{"name": name, "title": title, "explanation": text, "image": to_data_url(images[name])}
            for name, title, text in STEP_INFO]
