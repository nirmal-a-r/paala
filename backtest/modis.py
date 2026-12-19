"""Aqua MODIS MYD11A1 v061 night LST at each field's 1 km pixel (truth for Addendum 1).

  python -m backtest.modis

Reads COGs from Microsoft Planetary Computer (collection modis-11A1-061, anonymous SAS token).
For night D the product dated D+1 is used (night overpass ~01:30 local solar time on D+1).
Cache: backtest/cache/modis/<winter>.json = {night: {field_id: {raw, lst_c, qc, view_time_h, usable}}}
"""
from __future__ import annotations

import concurrent.futures as cf
import datetime as dt
import json
import os
import sys
import urllib.request

from .fetch import CACHE, WINTERS, nights

STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
SAS = "https://planetarycomputer.microsoft.com/api/sas/v1/token/modiseuwest/modis-061-cogs"
ASSETS = ("LST_Night_1km", "QC_Night", "Night_view_time")


def usable(raw: int, qc: int) -> bool:
    """Addendum 1: mandatory QA 00/01 and LST error <= 2 K; raw 0 = no retrieval."""
    return raw != 0 and (qc & 0b11) in (0, 1) and ((qc >> 6) & 0b11) in (0, 1)


def search(bbox, start: str, end: str) -> list[dict]:
    items, body = [], {"collections": ["modis-11A1-061"], "bbox": bbox,
                       "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z", "limit": 500}
    url, data = STAC, json.dumps(body).encode()
    while url:
        req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
        d = json.load(urllib.request.urlopen(req, timeout=120))
        items += d["features"]
        nxt = [l for l in d.get("links", []) if l.get("rel") == "next"]
        if not nxt:
            break
        url, data = nxt[0]["href"], json.dumps(nxt[0].get("body", {})).encode() if nxt[0].get("body") else None
    return [i for i in items if i["id"].startswith("MYD11A1")]


def main() -> int:
    os.environ.setdefault("CURL_CA_BUNDLE", os.path.expanduser("~/.ccr/ca-bundle.crt"))
    os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
    import rasterio
    from rasterio.warp import transform

    with open(os.path.join(CACHE, "fields_used.json")) as f:
        fields = json.load(f)
    lats = [fl["lat"] for fl in fields]; lons = [fl["lon"] for fl in fields]
    bbox = [min(lons) - 0.01, min(lats) - 0.01, max(lons) + 0.01, max(lats) + 0.01]
    token = json.load(urllib.request.urlopen(SAS, timeout=60))["token"]

    def read_item(item):
        out = {}
        for k in ASSETS:
            with rasterio.open(item["assets"][k]["href"] + "?" + token) as src:
                xs, ys = transform("EPSG:4326", src.crs, lons, lats)
                out[k] = [int(v[0]) for v in src.sample(list(zip(xs, ys)))]
                if k == "LST_Night_1km":
                    out["pixel"] = [list(src.index(x, y)) for x, y in zip(xs, ys)]
        return item, out

    for winter in WINTERS:
        p = os.path.join(CACHE, "modis", f"{winter}.json")
        if os.path.exists(p):
            print("cached", winter); continue
        ns = nights(winter)
        d0 = (dt.date.fromisoformat(ns[0]) + dt.timedelta(days=1)).isoformat()
        d1 = (dt.date.fromisoformat(ns[-1]) + dt.timedelta(days=1)).isoformat()
        items = search(bbox, d0, d1)
        by_date = {}
        for it in items:
            doy = it["id"].split(".")[1]  # AYYYYDDD
            date = (dt.date(int(doy[1:5]), 1, 1) + dt.timedelta(days=int(doy[5:]) - 1)).isoformat()
            by_date[date] = it
        res = {}
        with cf.ThreadPoolExecutor(max_workers=6) as ex:
            for item, vals in ex.map(read_item, [by_date[d] for d in sorted(by_date)]):
                doy = item["id"].split(".")[1]
                prod = dt.date(int(doy[1:5]), 1, 1) + dt.timedelta(days=int(doy[5:]) - 1)
                night = (prod - dt.timedelta(days=1)).isoformat()
                res[night] = {"item": item["id"]}
                for i, fl in enumerate(fields):
                    raw, qc, vt = vals["LST_Night_1km"][i], vals["QC_Night"][i], vals["Night_view_time"][i]
                    res[night][fl["field_id"]] = {
                        "raw": raw, "lst_c": round(raw * 0.02 - 273.15, 2) if raw else None, "qc": qc,
                        "view_time_h": round(vt * 0.1, 1) if vt != 255 else None,
                        "pixel": vals["pixel"][i], "usable": usable(raw, qc)}
        missing = [n for n in ns if n not in res]
        res["_missing_products"] = missing
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w") as f:
            json.dump(res, f, indent=1)
        nu = sum(1 for n in ns if n in res for fl in fields if res[n][fl["field_id"]]["usable"])
        print(winter, "products", len(by_date), "missing", len(missing), "usable field-nights", nu, flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
