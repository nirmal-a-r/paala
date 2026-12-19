"""Satellite check of the terrain step (see notebooks/README.md for the pre-registered design).

Used by notebooks/satellite.ipynb. Offline analysis: needs numpy, scipy, rasterio, matplotlib.
Data: MODIS via Microsoft Planetary Computer (anonymous SAS token), Terrain Tiles and ESA WorldCover on AWS.
"""
from __future__ import annotations

import concurrent.futures as cf
import datetime as dt
import json
import math
import os
import sys
import urllib.request

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
from engine import config, score, terrain  # noqa: E402
from backtest.fetch import WINTERS, nights  # noqa: E402

CACHE = os.path.join(HERE, "cache")
REGION = (79.40, 29.28, 79.75, 29.52)  # lon0, lat0, lon1, lat1 (pre-registered)
ELEV_RANGE_M = (1000.0, 2600.0)
WATER_MAX_FRAC = 0.02
MIN_USABLE_FRAC = 0.30
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
SAS = "https://planetarycomputer.microsoft.com/api/sas/v1/token/modiseuwest/modis-061-cogs"
WORLDCOVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N27E078_Map.tif"
FIELDS = json.load(open(os.path.join(ROOT, "engine", "fields.json")))

os.environ.setdefault("CURL_CA_BUNDLE", os.path.expanduser("~/.ccr/ca-bundle.crt"))
os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"

_TOKEN = None


def token() -> str:
    global _TOKEN
    if _TOKEN is None:
        _TOKEN = json.load(urllib.request.urlopen(SAS, timeout=60))["token"]
    return _TOKEN


def stac_items(collection: str, prefix: str, start: str, end: str) -> dict:
    body = {"collections": [collection], "bbox": list(REGION),
            "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z", "limit": 500}
    req = urllib.request.Request(STAC, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    d = json.load(urllib.request.urlopen(req, timeout=120))
    out = {}
    for it in d["features"]:
        if not it["id"].startswith(prefix):
            continue
        doy = it["id"].split(".")[1]
        date = (dt.date(int(doy[1:5]), 1, 1) + dt.timedelta(days=int(doy[5:]) - 1)).isoformat()
        out[date] = it
    return out


# ------------------------------------------------------------------ static layers
def _dem_mosaic(lon0, lat0, lon1, lat1, z=config.TERRAIN_ZOOM):
    n = 2 ** z * 256
    def gx(lon): return (lon + 180) / 360 * n
    def gy(lat):
        lr = math.radians(lat); return (1 - math.log(math.tan(lr) + 1 / math.cos(lr)) / math.pi) / 2 * n
    x0, x1, y0, y1 = int(gx(lon0)), int(gx(lon1)), int(gy(lat1)), int(gy(lat0))
    tx = range(x0 // 256, x1 // 256 + 1); ty = range(y0 // 256, y1 // 256 + 1)
    with cf.ThreadPoolExecutor(8) as ex:
        tiles = dict(zip([(a, b) for b in ty for a in tx], ex.map(lambda ab: terrain._fetch_tile(z, *ab), [(a, b) for b in ty for a in tx])))
    mos = np.vstack([np.hstack([tiles[(a, b)] for a in tx]) for b in ty])
    X0, Y0 = tx[0] * 256, ty[0] * 256
    cols = X0 + np.arange(mos.shape[1]) + 0.5; rows = Y0 + np.arange(mos.shape[0]) + 0.5
    lons = cols / n * 360 - 180
    lats = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * rows / n))))
    return mos, lats, lons


def build_static(force: bool = False) -> dict:
    p = os.path.join(CACHE, "static.npz")
    if os.path.exists(p) and not force:
        return dict(np.load(p))
    import rasterio
    from rasterio.warp import transform
    from rasterio.windows import from_bounds
    from scipy import ndimage, signal

    m = 0.02  # ~2 km margin for the 1 km neighbourhood
    dem, lats, lons = _dem_mosaic(REGION[0] - m, REGION[1] - m, REGION[2] + m, REGION[3] + m)
    px = terrain._pixel_size_m(float(lats.mean()), config.TERRAIN_ZOOM)
    r = int(round(config.TERRAIN_RADIUS_M / px))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    disk = ((xx ** 2 + yy ** 2) <= r * r).astype(float); disk /= disk.sum()
    elev3 = ndimage.uniform_filter(dem, 3)                       # engine: 3x3 mean at the field
    rel = signal.fftconvolve(dem, disk, mode="same") - elev3     # surroundings mean - field
    k = np.tile(np.arange(-2, 3), (5, 1)) / (5 * 10 * px)        # 5x5 plane-fit gradient (engine)
    dzdx = ndimage.correlate(dem, k); dzdy = ndimage.correlate(dem, k.T)
    slope = np.degrees(np.arctan(np.hypot(dzdx, dzdy)))
    s_rel = np.clip(rel / config.TERRAIN_REL_HEIGHT_FULL_M, 0, 1)
    s_flat = 1 - np.clip(slope / config.TERRAIN_SLOPE_DRAIN_DEG, 0, 1)
    susc = config.TERRAIN_W_REL * s_rel + config.TERRAIN_W_FLAT * s_flat

    # WorldCover water at each DEM pixel
    with rasterio.open(WORLDCOVER) as src:
        win = from_bounds(lons.min() - 0.01, lats.min() - 0.01, lons.max() + 0.01, lats.max() + 0.01, src.transform)
        wc = src.read(1, window=win); tr = src.window_transform(win)
    ci = ((lons - tr.c) / tr.a).astype(int); ri = ((lats - tr.f) / tr.e).astype(int)
    water = (wc[np.ix_(ri, ci)] == 80).astype(float)
    crop = (wc[np.ix_(ri, ci)] == 40).astype(float)

    # MODIS 1 km grid (all items are tile h24v06 -> one grid)
    it = next(iter(stac_items("modis-11A1-061", "MYD11A1", "2025-01-05", "2025-01-05").values()))
    with rasterio.open(it["assets"]["LST_Night_1km"]["href"] + "?" + token()) as src:
        T, crs = src.transform, src.crs
    inner = (lats[:, None] >= REGION[1]) & (lats[:, None] <= REGION[3]) & (lons[None, :] >= REGION[0]) & (lons[None, :] <= REGION[2])
    LAT, LON = np.meshgrid(lats, lons, indexing="ij")
    xs, ys = transform("EPSG:4326", crs, LON[inner].tolist(), LAT[inner].tolist())
    col = np.floor((np.array(xs) - T.c) / T.a).astype(int); row = np.floor((np.array(ys) - T.f) / T.e).astype(int)
    r0, c0 = row.min(), col.min(); h, w = row.max() - r0 + 1, col.max() - c0 + 1
    idx = (row - r0) * w + (col - c0)
    cnt = np.bincount(idx, minlength=h * w)
    def agg(a): return (np.bincount(idx, a[inner], minlength=h * w) / np.maximum(cnt, 1)).reshape(h, w)
    out = {"z_mean": agg(dem), "susc_mean": agg(susc), "water_frac": agg(water), "crop_frac": agg(crop),
           "n_dem": cnt.reshape(h, w), "window": np.array([r0, c0, h, w]),
           "transform": np.array([T.a, T.b, T.c, T.d, T.e, T.f]),
           # fine layers for the map
           "fine_susc": susc[::3, ::3], "fine_lats": lats[::3], "fine_lons": lons[::3]}
    # pixel centres in lat/lon
    rr, cc = np.mgrid[0:h, 0:w]
    px_x = T.c + (c0 + cc + 0.5) * T.a; px_y = T.f + (r0 + rr + 0.5) * T.e
    plon, plat = transform(crs, "EPSG:4326", px_x.ravel().tolist(), px_y.ravel().tolist())
    out["pix_lon"] = np.array(plon).reshape(h, w); out["pix_lat"] = np.array(plat).reshape(h, w)
    # the two demo fields' pixels
    fx, fy = transform("EPSG:4326", crs, [f["lon"] for f in FIELDS], [f["lat"] for f in FIELDS])
    out["field_rc"] = np.array([[int((y - T.f) // T.e) - r0, int((x - T.c) // T.a) - c0] for x, y in zip(fx, fy)])
    os.makedirs(CACHE, exist_ok=True)
    np.savez_compressed(p, **out)
    return out


# ------------------------------------------------------------------ MODIS nights
def fetch_modis(static: dict, force: bool = False) -> dict:
    import rasterio
    from rasterio.windows import Window
    r0, c0, h, w = static["window"].tolist()
    res = {}
    for winter in WINTERS:
        p = os.path.join(CACHE, f"modis_{winter}.npz")
        if os.path.exists(p) and not force:
            res[winter] = dict(np.load(p)); continue
        ns = nights(winter)
        d0 = (dt.date.fromisoformat(ns[0]) + dt.timedelta(days=1)).isoformat()
        d1 = (dt.date.fromisoformat(ns[-1]) + dt.timedelta(days=1)).isoformat()
        lst_items = stac_items("modis-11A1-061", "MYD11A1", d0, d1)
        snow_items = stac_items("modis-10A1-061", "MYD10A1", d0, d1)

        def read(night):
            prod = (dt.date.fromisoformat(night) + dt.timedelta(days=1)).isoformat()
            it = lst_items.get(prod)
            if it is None:
                return night, None
            arrs = {}
            for k in ("LST_Night_1km", "QC_Night", "Night_view_time"):
                with rasterio.open(it["assets"][k]["href"] + "?" + token()) as src:
                    arrs[k] = src.read(1, window=Window(c0, r0, w, h))
            sit = snow_items.get(prod)
            if sit is not None:
                with rasterio.open(sit["assets"]["NDSI_Snow_Cover"]["href"] + "?" + token()) as src:
                    s = src.read(1, window=Window(2 * c0, 2 * r0, 2 * w, 2 * h)).astype(int)
                sn = ((s >= 10) & (s <= 100)).reshape(h, 2, w, 2).any(axis=(1, 3))
                arrs["snow"] = sn; arrs["snow_ok"] = True
            else:
                arrs["snow"] = np.zeros((h, w), bool); arrs["snow_ok"] = False
            return night, arrs

        with cf.ThreadPoolExecutor(6) as ex:
            got = dict(ex.map(read, ns))
        keep = [n for n in ns if got[n] is not None]
        res[winter] = {
            "nights": np.array(keep), "missing": np.array([n for n in ns if got[n] is None]),
            "raw": np.stack([got[n]["LST_Night_1km"] for n in keep]),
            "qc": np.stack([got[n]["QC_Night"] for n in keep]),
            "vt": np.stack([got[n]["Night_view_time"] for n in keep]),
            "snow": np.stack([got[n]["snow"] for n in keep]),
            "snow_ok": np.array([got[n]["snow_ok"] for n in keep]),
        }
        np.savez_compressed(p, **res[winter])
    return res


def clear_calm_factor(night: str, view_time_h: float) -> float | None:
    """ECMWF 00 UTC run of D for valley-01 (backtest cache): engine clear-calm factor at the hour nearest the overpass."""
    p = os.path.join(ROOT, "backtest", "cache", "forecast", "valley-01", f"{night}.json")
    if not os.path.exists(p):
        return None
    rec = json.load(open(p)).get(config.PRIMARY_MODEL)
    if not rec:
        return None
    target = dt.datetime.combine(dt.date.fromisoformat(night) + dt.timedelta(days=1), dt.time()) + \
        dt.timedelta(hours=view_time_h + (5.5 - 79.6 / 15))  # local solar time -> IST
    times = [dt.datetime.fromisoformat(t) for t in rec["time"]]
    i = int(np.argmin([abs((t - target).total_seconds()) for t in times]))
    a = lambda k: np.array([np.nan if rec[k][i] is None else rec[k][i]], float)
    cloud = score.effective_cloud(a("cloud_low"), a("cloud_mid"), a("cloud_high"))[0]
    return float((1 - cloud / 100) * score.wind_factor(a("wind_ms"))[0])


def build_table(static: dict, modis: dict) -> dict:
    z = static["z_mean"]; S = static["susc_mean"]
    pix_ok = (static["n_dem"] > 0) & (z >= ELEV_RANGE_M[0]) & (z <= ELEV_RANGE_M[1]) & (static["water_frac"] <= WATER_MAX_FRAC)
    rows = {k: [] for k in ("winter", "night", "pix", "z", "S", "f", "anom", "lst")}
    nights_info = []
    for winter, m in modis.items():
        for i, night in enumerate(m["nights"]):
            raw, qc = m["raw"][i].astype(int), m["qc"][i].astype(int)
            ok = pix_ok & (raw != 0) & np.isin(qc & 3, (0, 1)) & np.isin((qc >> 6) & 3, (0, 1)) & ~m["snow"][i]
            frac = ok.sum() / pix_ok.sum()
            info = {"winter": winter, "night": str(night), "usable_frac": round(float(frac), 3),
                    "snow_px": int((m["snow"][i] & pix_ok).sum()), "snow_ok": bool(m["snow_ok"][i])}
            if frac < MIN_USABLE_FRAC:
                info["used"] = False; nights_info.append(info); continue
            lst = raw * 0.02 - 273.15
            vt = m["vt"][i][ok]; vt = vt[vt != 255] * 0.1
            f = clear_calm_factor(str(night), float(np.median(vt)) if vt.size else 2.0)
            if f is None:
                info["used"] = False; nights_info.append(info); continue
            anom = lst - np.median(lst[ok])
            idx = np.flatnonzero(ok)
            rows["winter"] += [winter] * idx.size; rows["night"] += [str(night)] * idx.size
            rows["pix"].append(idx); rows["z"].append(z.ravel()[idx] / 1000.0); rows["S"].append(S.ravel()[idx])
            rows["f"].append(np.full(idx.size, f)); rows["anom"].append(anom.ravel()[idx]); rows["lst"].append(lst.ravel()[idx])
            info.update(used=True, f=round(f, 2), median_lst=round(float(np.median(lst[ok])), 2)); nights_info.append(info)
    tab = {k: (np.concatenate(v) if k in ("pix", "z", "S", "f", "anom", "lst") else np.array(v)) for k, v in rows.items()}
    tab["nights_info"] = nights_info; tab["pix_ok"] = pix_ok
    return tab


def design(t: dict, model: str, sel) -> np.ndarray:
    z, S, f = t["z"][sel], t["S"][sel], t["f"][sel]
    cols = [np.ones_like(z), z, z * f]
    if model == "M1":
        cols += [S, S * f]
    return np.c_[tuple(cols)]


def fit_test(t: dict, fit="2024-25", test="2025-26", n_boot=1000, seed=0) -> dict:
    fs, ts = t["winter"] == fit, t["winter"] == test
    out = {"n_pixel_nights": {fit: int(fs.sum()), test: int(ts.sum())},
           "n_nights": {fit: len(set(t["night"][fs])), test: len(set(t["night"][ts]))},
           "n_pixels": int(t["pix_ok"].sum())}
    err = {}
    for m in ("M0", "M1"):
        coef, *_ = np.linalg.lstsq(design(t, m, fs), t["anom"][fs], rcond=None)
        pred = design(t, m, ts) @ coef
        err[m] = (t["anom"][ts] - pred) ** 2
        out[m] = {"coef": [round(float(c), 3) for c in coef],
                  "names": ["a", "b_elev_km", "c_elev_x_f"] + (["d_terrain", "e_terrain_x_f"] if m == "M1" else []),
                  "test_rmse_c": round(float(np.sqrt(err[m].mean())), 3)}
    tn = t["night"][ts]; un = np.unique(tn)
    by = {n: (err["M0"][tn == n].sum(), err["M1"][tn == n].sum(), (tn == n).sum()) for n in un}
    rng = np.random.default_rng(seed); diffs = []
    for _ in range(n_boot):
        pick = rng.choice(un, un.size)
        s0 = sum(by[n][0] for n in pick); s1 = sum(by[n][1] for n in pick); k = sum(by[n][2] for n in pick)
        diffs.append(math.sqrt(s1 / k) - math.sqrt(s0 / k))
    lo, hi = np.percentile(diffs, [2.5, 97.5])
    out["rmse_diff_M1_minus_M0"] = round(out["M1"]["test_rmse_c"] - out["M0"]["test_rmse_c"], 4)
    out["rmse_diff_95ci"] = [round(float(lo), 4), round(float(hi), 4)]
    out["terrain_helps"] = bool(out["rmse_diff_M1_minus_M0"] < 0 and hi < 0)
    return out


# ------------------------------------------------------------------ descriptive extras
def where_it_fails(t: dict, res: dict, test="2025-26") -> dict:
    """Test-winter RMSE of M0 and M1 by night type and elevation band (descriptive)."""
    ts = t["winter"] == test
    out = {}
    preds = {m: design(t, m, ts) @ np.array(res[m]["coef"]) for m in ("M0", "M1")}
    y = t["anom"][ts]; f = t["f"][ts]; z = t["z"][ts]
    groups = {"clear-calm nights (f >= 0.8)": f >= 0.8, "other nights (f < 0.8)": f < 0.8,
              "pixels < 1.5 km": z < 1.5, "pixels 1.5-2.0 km": (z >= 1.5) & (z < 2.0), "pixels >= 2.0 km": z >= 2.0}
    for g, m in groups.items():
        if m.sum() == 0:
            continue
        out[g] = {"n": int(m.sum()), **{f"rmse_{k}": round(float(np.sqrt(((y[m] - p[m]) ** 2).mean())), 3) for k, p in preds.items()}}
    return out


def pixel_residual_map(st: dict, t: dict, res: dict, f_min: float = 0.8) -> np.ndarray:
    """Mean anomaly left after the elevation-only model (M0), clear-calm nights, both winters (descriptive)."""
    h, w = st["z_mean"].shape
    sel = t["f"] >= f_min
    resid = t["anom"][sel] - design(t, "M0", sel) @ np.array(res["M0"]["coef"])
    s = np.bincount(t["pix"][sel], resid, minlength=h * w); n = np.bincount(t["pix"][sel], minlength=h * w)
    out = np.where(n >= 10, s / np.maximum(n, 1), np.nan).reshape(h, w)
    out[~t["pix_ok"]] = np.nan
    return out


def plot_map(st: dict, resid: np.ndarray, path: str, note: str = ""):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.colors import LinearSegmentedColormap, TwoSlopeNorm
    blue_seq = LinearSegmentedColormap.from_list("seq", ["#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"])
    div = LinearSegmentedColormap.from_list("div", ["#1757ac", "#84b9f3", "#efefef", "#f39a9a", "#ec4647"])
    ink, ink2 = "#1f1f1f", "#5c5c5c"
    fig, axes = plt.subplots(1, 2, figsize=(13, 5.6), constrained_layout=True)
    lon0, lat0, lon1, lat1 = REGION
    fl, fa = st["fine_lons"], st["fine_lats"]
    xi = (fl >= lon0) & (fl <= lon1); yi = (fa >= lat0) & (fa <= lat1)
    im0 = axes[0].pcolormesh(fl[xi], fa[yi], st["fine_susc"][np.ix_(yi, xi)], cmap=blue_seq, vmin=0, vmax=1, shading="nearest", rasterized=True)
    lim = float(np.nanpercentile(np.abs(resid), 98)) or 1.0
    im1 = axes[1].pcolormesh(st["pix_lon"], st["pix_lat"], resid, cmap=div, norm=TwoSlopeNorm(0, -lim, lim), shading="nearest")
    water = np.where(st["water_frac"] > WATER_MAX_FRAC, 1.0, np.nan)
    axes[1].pcolormesh(st["pix_lon"], st["pix_lat"], water, cmap=LinearSegmentedColormap.from_list("w", ["#9e9e9e", "#9e9e9e"]), shading="nearest")
    for ax in axes:
        for f in FIELDS:
            ax.plot(f["lon"], f["lat"], marker="o", ms=8, mfc="white", mec=ink, mew=2, zorder=5)
            ax.annotate(f["field_id"], (f["lon"], f["lat"]), xytext=(8, -4 if "slope" in f["field_id"] else 6),
                        textcoords="offset points", fontsize=10, color=ink, zorder=6)
        ax.set_xlim(lon0, lon1); ax.set_ylim(lat0, lat1); ax.set_aspect(1 / math.cos(math.radians(29.4)))
        ax.tick_params(colors=ink2, labelsize=9)
        for s in ax.spines.values():
            s.set_color("#d0d0d0")
        ax.set_xlabel("Longitude (°E)", color=ink2, fontsize=9); ax.set_ylabel("Latitude (°N)", color=ink2, fontsize=9)
    axes[0].set_title("Paala terrain susceptibility (Terrain Tiles, ~17 m)", color=ink, fontsize=12, loc="left")
    axes[1].set_title("MODIS night surface temperature not explained by elevation\n(clear, calm nights, both winters, °C; grey = lakes)",
                      color=ink, fontsize=12, loc="left")
    c0 = fig.colorbar(im0, ax=axes[0], shrink=0.8); c0.set_label("0 = drains cold air · 1 = cold-air pool", color=ink2, fontsize=9)
    c1 = fig.colorbar(im1, ax=axes[1], shrink=0.8); c1.set_label("colder ← 0 → warmer than elevation predicts", color=ink2, fontsize=9)
    if note:
        import textwrap
        fig.text(0.01, -0.02, "\n".join(textwrap.wrap(note, 190)), fontsize=8.5, color=ink2, ha="left", va="top")
    fig.savefig(path, dpi=160, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    return path
