"""
samples.py - Synthetic casting image generator.

Creates 300x300 grayscale "top view of a metal casting" images entirely from code,
so the demo works with zero uploads and zero downloads.

Every image is fully determined by (kind, seed): the same sample id always gives
exactly the same picture.
"""
import cv2
import numpy as np

SIZE = 300                      # image is SIZE x SIZE pixels
CENTER = (SIZE // 2, SIZE // 2)  # centre of the casting disc
DISC_RADIUS = 136               # radius of the casting disc (a bit larger than the 135px analysis mask)


def _radius_map():
    """Distance of every pixel from the image centre."""
    yy, xx = np.mgrid[0:SIZE, 0:SIZE]
    return np.hypot(xx - CENTER[0], yy - CENTER[1])


def _make_texture(rng):
    """Metallic surface = radial brightness gradient + concentric rings + noise."""
    r = _radius_map()

    # 1) Radial brightness gradient: brighter in the middle, slightly darker towards the rim.
    base = 135.0 + 16.0 * (1.0 - (r / DISC_RADIUS) ** 2)

    # 2) A few faint concentric rings (like machining marks on a casting).
    rings = np.zeros_like(base)
    for ring_radius, strength in ((40, 5.0), (72, -4.0), (104, 5.0)):
        rings += strength * np.exp(-((r - ring_radius) ** 2) / (2 * 3.0 ** 2))

    # 3) Gaussian noise: fine grain + a very soft mottling for a "metal" look.
    fine = cv2.GaussianBlur(rng.normal(0, 1, (SIZE, SIZE)), (0, 0), 0.8) * 9.0
    coarse = cv2.GaussianBlur(rng.normal(0, 1, (SIZE, SIZE)), (0, 0), 6.0) * 30.0
    return base + rings + fine + coarse


def _random_point_in_disc(rng, max_radius):
    """Random point inside the disc (never close to the rim)."""
    rho = max_radius * np.sqrt(rng.uniform(0, 1))
    theta = rng.uniform(0, 2 * np.pi)
    return CENTER[0] + rho * np.cos(theta), CENTER[1] + rho * np.sin(theta)


def _add_blowhole(img, rng, small=False):
    """Blowhole: a dark, irregular blob (several overlapping ellipses, then blurred)."""
    cx, cy = _random_point_in_disc(rng, 90)
    layer = np.zeros((SIZE, SIZE), np.uint8)
    n_parts = 1 if small else int(rng.integers(2, 5))
    for _ in range(n_parts):
        ox, oy = rng.normal(0, 4, 2) if not small else (0.0, 0.0)
        axes = (int(rng.integers(3, 5)), int(rng.integers(3, 5))) if small \
            else (int(rng.integers(6, 13)), int(rng.integers(5, 10)))
        cv2.ellipse(layer, (int(cx + ox), int(cy + oy)), axes,
                    float(rng.uniform(0, 180)), 0, 360, 255, -1)
    layer = cv2.GaussianBlur(layer.astype(np.float32) / 255.0, (0, 0), 1.2 if small else 1.6)
    depth = 50.0 if small else float(rng.uniform(70, 100))
    img -= layer * depth


def _add_scratch(img, rng):
    """Scratch: a thin straight line, either bright or dark, slightly blurred."""
    for _ in range(50):  # retry until the whole line sits inside the disc
        x1, y1 = _random_point_in_disc(rng, 85)
        angle = rng.uniform(0, 2 * np.pi)
        length = rng.uniform(45, 85)
        x2, y2 = x1 + length * np.cos(angle), y1 + length * np.sin(angle)
        if np.hypot(x2 - CENTER[0], y2 - CENTER[1]) < 105:
            break
    layer = np.zeros((SIZE, SIZE), np.uint8)
    cv2.line(layer, (int(x1), int(y1)), (int(x2), int(y2)), 255, int(rng.integers(1, 3)))
    layer = cv2.GaussianBlur(layer.astype(np.float32) / 255.0, (0, 0), 0.8)
    sign = 1.0 if rng.uniform() < 0.5 else -1.0   # bright or dark scratch
    img += sign * layer * 85.0


def _add_crack(img, rng):
    """Crack: a random walk of dark line segments (a jagged polyline)."""
    x, y = _random_point_in_disc(rng, 60)
    direction = rng.uniform(0, 2 * np.pi)
    points = [(x, y)]
    for _ in range(int(rng.integers(6, 11))):
        direction += rng.uniform(-0.6, 0.6)
        step = rng.uniform(8, 14)
        x, y = x + step * np.cos(direction), y + step * np.sin(direction)
        if np.hypot(x - CENTER[0], y - CENTER[1]) > 108:
            break
        points.append((x, y))
    layer = np.zeros((SIZE, SIZE), np.uint8)
    for p, q in zip(points[:-1], points[1:]):
        cv2.line(layer, (int(p[0]), int(p[1])), (int(q[0]), int(q[1])), 255, 2)
    layer = cv2.GaussianBlur(layer.astype(np.float32) / 255.0, (0, 0), 0.8)
    img -= layer * 95.0


def generate_sample(kind, seed, subtle=False):
    """
    Build one 300x300 uint8 grayscale casting image.

    kind   : "ok"     -> texture only
             "defect" -> texture + 1..3 random defects (blowhole / scratch / crack)
    seed   : makes the picture reproducible
    subtle : (only for kind="defect") one small, faint blowhole instead of random defects
    """
    if kind not in ("ok", "defect"):
        raise ValueError("kind must be 'ok' or 'defect'")
    rng = np.random.default_rng(seed)
    img = _make_texture(rng)

    if kind == "defect":
        if subtle:
            _add_blowhole(img, rng, small=True)
        else:
            adders = (_add_blowhole, _add_scratch, _add_crack)
            for _ in range(int(rng.integers(1, 4))):          # 1 to 3 defects
                adders[int(rng.integers(0, 3))](img, rng)

    # Cut the disc out of a dark background (edge softened by 1px blur).
    disc = np.zeros((SIZE, SIZE), np.float32)
    cv2.circle(disc, CENTER, DISC_RADIUS, 1.0, -1)
    disc = cv2.GaussianBlur(disc, (0, 0), 1.0)
    background = 18.0 + cv2.GaussianBlur(rng.normal(0, 1, (SIZE, SIZE)), (0, 0), 1.0) * 4.0
    out = img * disc + background * (1.0 - disc)
    return np.clip(out, 0, 255).astype(np.uint8)


# The 6 demo samples. (sample_id -> label, kind, seed, subtle)
SAMPLE_SPECS = {
    "ok_1":     ("OK 1",            "ok",     11,  False),
    "ok_2":     ("OK 2",            "ok",     22,  False),
    "ok_3":     ("OK 3",            "ok",     33,  False),
    "defect_1": ("Defect 1",     "defect", 101, False),
    "defect_2": ("Defect 2",     "defect", 202, False),
    "defect_3": ("Defect 3 (subtle)",    "defect", 303, True),
}


def get_sample_image(sample_id):
    """Return the grayscale image for a sample id (raises KeyError if unknown)."""
    _label, kind, seed, subtle = SAMPLE_SPECS[sample_id]
    return generate_sample(kind, seed, subtle)
