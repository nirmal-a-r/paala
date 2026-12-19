"""Terrain susceptibility (0-1) from Terrain Tiles on AWS Open Data.

susceptibility = W_REL * clip(rel_height / REL_FULL, 0, 1) + W_FLAT * (1 - clip(slope / SLOPE_DRAIN, 0, 1))
  rel_height = (mean elevation within ~1 km) - (field elevation); positive = field sits low
  slope      = local slope at the field (plane fit over a 5x5 pixel window)

Cold air drains downhill and settles in low, flat ground (Alberta Agriculture,
https://www1.agric.gov.ab.ca/$department/deptdocs.nsf/all/agdex9). The weights and
cut-offs are labelled assumptions in config.py.

Needs numpy. Decodes the terrarium PNGs with Pillow if it is installed, else with a
small built-in PNG decoder (zlib + numpy), so it also runs in a bare Lambda.
"""
from __future__ import annotations

import io
import math
import struct
import urllib.request
import zlib

import numpy as np

from . import config

_TILE_CACHE: dict = {}


# ------------------------------------------------------------------ PNG decode
def _decode_png_rgb(raw: bytes) -> np.ndarray:
    try:
        from PIL import Image  # type: ignore
        return np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.float64)
    except ImportError:
        pass
    assert raw[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    pos, idat, width = 8, [], None
    while pos < len(raw):
        length, ctype = struct.unpack(">I4s", raw[pos:pos + 8])
        chunk = raw[pos + 8:pos + 8 + length]
        if ctype == b"IHDR":
            width, height, depth, color, _, _, interlace = struct.unpack(">IIBBBBB", chunk)
            if depth != 8 or color not in (2, 6) or interlace:
                raise ValueError("unsupported PNG layout")
            bpp = 3 if color == 2 else 4
        elif ctype == b"IDAT":
            idat.append(chunk)
        elif ctype == b"IEND":
            break
        pos += 12 + length
    data = zlib.decompress(b"".join(idat))
    stride = width * bpp
    out = np.zeros((height, stride), dtype=np.uint8)
    prev = np.zeros(stride, dtype=np.int32)
    for y in range(height):
        f = data[y * (stride + 1)]
        line = np.frombuffer(data, dtype=np.uint8, count=stride, offset=y * (stride + 1) + 1).astype(np.int32)
        if f == 0:
            cur = line
        elif f == 2:
            cur = (line + prev) & 0xFF
        elif f in (1, 3, 4):
            cur = line.copy()
            for i in range(stride):
                a = int(cur[i - bpp]) if i >= bpp else 0
                b = int(prev[i])
                if f == 1:
                    pred = a
                elif f == 3:
                    pred = (a + b) // 2
                else:
                    c = int(prev[i - bpp]) if i >= bpp else 0
                    p = a + b - c
                    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                    pred = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                cur[i] = (cur[i] + pred) & 0xFF
        else:
            raise ValueError(f"bad PNG filter {f}")
        out[y] = cur
        prev = cur
    return out.reshape(height, width, bpp)[..., :3].astype(np.float64)


def _fetch_tile(z: int, x: int, y: int) -> np.ndarray:
    key = (z, x, y)
    if key not in _TILE_CACHE:
        url = config.TERRAIN_TILE_URL.format(z=z, x=x, y=y)
        req = urllib.request.Request(url, headers={"User-Agent": "paala-engine/0.1"})
        with urllib.request.urlopen(req, timeout=30) as r:
            rgb = _decode_png_rgb(r.read())
        _TILE_CACHE[key] = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
    return _TILE_CACHE[key]


# ------------------------------------------------------------------ geometry
def _global_px(lat: float, lon: float, z: int) -> tuple[float, float]:
    n = 2 ** z * 256
    x = (lon + 180.0) / 360.0 * n
    lr = math.radians(lat)
    y = (1 - math.log(math.tan(lr) + 1 / math.cos(lr)) / math.pi) / 2 * n
    return x, y


def _pixel_size_m(lat: float, z: int) -> float:
    return 40075016.686 * math.cos(math.radians(lat)) / (256 * 2 ** z)


def elevation_patch(lat: float, lon: float, radius_m: float, z: int = config.TERRAIN_ZOOM):
    """Elevation grid centred on the point, covering radius_m (+ margin)."""
    px_m = _pixel_size_m(lat, z)
    r_px = int(math.ceil(radius_m / px_m)) + 3
    gx, gy = _global_px(lat, lon, z)
    cx, cy = int(gx), int(gy)
    x0, x1, y0, y1 = cx - r_px, cx + r_px, cy - r_px, cy + r_px
    patch = np.empty((y1 - y0 + 1, x1 - x0 + 1))
    for ty in range(y0 // 256, y1 // 256 + 1):
        for tx in range(x0 // 256, x1 // 256 + 1):
            tile = _fetch_tile(z, tx, ty)
            ya, yb = max(y0, ty * 256), min(y1, ty * 256 + 255)
            xa, xb = max(x0, tx * 256), min(x1, tx * 256 + 255)
            patch[ya - y0:yb - y0 + 1, xa - x0:xb - x0 + 1] = tile[ya - ty * 256:yb - ty * 256 + 1,
                                                                    xa - tx * 256:xb - tx * 256 + 1]
    return patch, (cy - y0, cx - x0), px_m


def terrain_metrics(lat: float, lon: float, radius_m: float = config.TERRAIN_RADIUS_M) -> dict:
    patch, (cy, cx), px_m = elevation_patch(lat, lon, radius_m)
    yy, xx = np.mgrid[0:patch.shape[0], 0:patch.shape[1]]
    dist = np.hypot(yy - cy, xx - cx) * px_m
    elev = float(patch[cy - 1:cy + 2, cx - 1:cx + 2].mean())  # 3x3 mean at the field
    surround = float(patch[dist <= radius_m].mean())
    w = patch[cy - 2:cy + 3, cx - 2:cx + 3]
    oy, ox = np.mgrid[-2:3, -2:3] * px_m
    A = np.c_[ox.ravel(), oy.ravel(), np.ones(25)]
    (dzdx, dzdy, _), *_ = np.linalg.lstsq(A, w.ravel(), rcond=None)
    slope_deg = math.degrees(math.atan(math.hypot(dzdx, dzdy)))
    rel = surround - elev
    return {"elevation_m": round(elev, 1), "surround_mean_m": round(surround, 1),
            "rel_height_m": round(rel, 1), "slope_deg": round(slope_deg, 1),
            "pixel_m": round(px_m, 1), "radius_m": radius_m}


def susceptibility_from_metrics(m: dict) -> float:
    s_rel = min(max(m["rel_height_m"] / config.TERRAIN_REL_HEIGHT_FULL_M, 0.0), 1.0)
    s_flat = 1.0 - min(max(m["slope_deg"] / config.TERRAIN_SLOPE_DRAIN_DEG, 0.0), 1.0)
    return round(config.TERRAIN_W_REL * s_rel + config.TERRAIN_W_FLAT * s_flat, 3)


def terrain_susceptibility(lat: float, lon: float) -> tuple[float, dict]:
    m = terrain_metrics(lat, lon)
    return susceptibility_from_metrics(m), m
