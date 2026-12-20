"""Bake the floodline panel from floodline's own model output.

Runs the same chain as `floodline.assess.assess_watershed` over Whiteoak Bayou
(HUC-10 1204010403) at the Hurricane Harvey peak, from local data only, and packs a
window of it for the browser:

  terrain.webp     hillshaded 3DEP 10 m elevation
  data.js          HAND, reach ids, per-reach stage at every discharge multiplier,
                   building footprints as a wet-threshold raster, and the
                   watershed-wide ladder of flooded area, structures and damage

Run with floodline's environment, from anywhere:

    ~/Downloads/Floodline/.venv/bin/python scripts/bake_floodline.py
"""

from __future__ import annotations

import base64
import json
import os
import sys
import zlib
from pathlib import Path

import numpy as np

FLOODLINE = Path(os.environ.get("FLOODLINE", Path.home() / "Downloads" / "Floodline"))
SITE = Path(__file__).resolve().parent.parent
OUT = SITE / "data" / "floodline"
CACHE = Path(os.environ.get("BAKE_CACHE", SITE / ".bake-cache"))
os.chdir(FLOODLINE)
sys.path.insert(0, str(FLOODLINE / "src"))

HUC = "1204010403"
GAUGE = {"site": "08074500", "name": "Whiteoak Bayou at Houston",
         "lon": -95.3971612, "lat": 29.77522777, "peak_cfs": 50600.0}
CFS = 0.0283168


def stage1():
    """Terrain, hydraulics, exposure and the damage ladder. Minutes; cached."""
    target = CACHE / "stage1.npz"
    if target.exists():
        return dict(np.load(target, allow_pickle=True))

    import geopandas as gpd
    from pyproj import CRS, Transformer
    from shapely.geometry import Point

    from floodline.compute import geometry_wgs84, discharge_ladder
    from floodline.core.config import Config
    from floodline.core.damage.ladder import damage_ladder
    from floodline.core.damage.usace import load_usace_curves
    from floodline.core.exposure.buildings import building_depths
    from floodline.core.hydro.inundate import inundate
    from floodline.core.hydro.rating import discharge_by_area_ratio
    from floodline.core.hydro.stage import stage_field_from_discharge
    from floodline.io.ingest import ingest_dem, load_watersheds
    from floodline.io.nsi import fetch_nsi_structures, structure_footprints
    from floodline.io.usace import ensure_usace_curves
    from floodline.pipeline import compute_terrain
    import shapely

    cfg = Config()
    unit = next(u for u in load_watersheds(Path("data/raw/watersheds/huc10.geojson"), config=cfg)
                if u.huc == HUC)
    tiles = sorted(Path("data/raw/dem/10m").glob("*.tif"))
    dem = ingest_dem(tiles, resolution_m=10.0, config=cfg, watershed=unit)
    print("dem", dem.data.shape)
    t = dem.transform
    terrain = compute_terrain(dem.data, config=cfg, cellsize=dem.cellsize,
                              transform=(t.a, t.b, t.c, t.d, t.e, t.f), nodata=dem.nodata,
                              resolution_m=10.0)
    chain = terrain.chain
    print(f"terrain {terrain.seconds:.1f}s, {len(terrain.links)} reaches, {len(terrain.curves)} curves")

    # snap the gauge to our own stream network, as gauge_for_watershed does
    fwd = Transformer.from_crs(CRS.from_epsg(4326), cfg.crs.analysis, always_xy=True)
    gx, gy = fwd.transform(GAUGE["lon"], GAUGE["lat"])
    col, row = ~dem.transform * (gx, gy)
    row, col = int(row), int(col)
    rr, cc = np.nonzero(chain.streams[row - 40:row + 41, col - 40:col + 41])
    k = np.argmin((rr - 40) ** 2 + (cc - 40) ** 2)
    grow, gcol = row - 40 + rr[k], col - 40 + cc[k]
    area_cells = float(chain.accumulation.accumulation[grow, gcol])
    q = GAUGE["peak_cfs"] * CFS

    steps = discharge_ladder(cfg)
    acc = chain.accumulation.accumulation
    n_reach = max(terrain.curves) + 1
    stage_table = np.zeros((n_reach, len(steps)))
    flooded_km2 = []
    for i, m in enumerate(steps):
        flows = discharge_by_area_ratio(q * float(m), area_cells, terrain.links, acc, config=cfg)
        for reach, curve in terrain.curves.items():
            stage_table[reach, i] = curve.stage_for_discharge(flows.get(reach, 0.0))
        st = stage_field_from_discharge(terrain.reach_of_cell, terrain.curves, flows)
        fl = inundate(terrain.hand, st.stage_m, streams=terrain.streams, config=cfg,
                      cell_area_m2=terrain.cell_area_m2)
        flooded_km2.append(fl.area_m2 / 1e6)
        if abs(m - 1.0) < 1e-9:
            base_stage, base_flood = st, fl
    print("flooded km2 @1.0", flooded_km2[list(np.round(steps, 6)).index(1.0)])

    margin = np.where(np.isfinite(terrain.hand), base_stage.stage_m - terrain.hand, -np.inf)
    shape = shapely.from_geojson(json.dumps(geometry_wgs84(unit, cfg)))
    nsi = fetch_nsi_structures(shape, cache_key=unit.huc)
    assert nsi.from_cache, "NSI should come from the local cache"
    boxes = structure_footprints(nsi.structures.to_crs(cfg.crs.analysis))
    boxes["building_class"] = boxes["occtype"]
    boxes["num_floors"] = boxes["num_story"]
    exposure = building_depths(base_flood.depth, dem.transform, boxes, unclamped_depth=margin,
                               hand=terrain.hand, reach=terrain.reach_of_cell, config=cfg,
                               class_column="building_class", storeys_column="num_floors",
                               default_class=cfg.damage.usace_default_occupancy)
    frame = exposure.buildings
    curves = load_usace_curves(ensure_usace_curves(download=False), config=cfg)
    ladder = damage_ladder(
        frame["hand_m"].to_numpy(), frame["reach_id"].to_numpy(), frame["found_ht_m"].to_numpy(),
        frame["floor_area_m2"].to_numpy(), frame["building_class"].to_numpy(dtype=object),
        frame["storeys"].to_numpy(), stage_by_multiplier=stage_table,
        multipliers=np.asarray(steps, dtype=np.float64), base_discharge_cms=q,
        structure_value=frame["val_struct"].to_numpy(), contents_value=frame["val_cont"].to_numpy(),
        curves=curves.structure, contents_curves=curves.contents,
        residents=frame["pop_night"].to_numpy(), config=cfg)
    print("ladder @1.0", ladder.at(1.0))

    # footprints to draw: NSI squares carry the model's own per-structure answer
    cx = frame.geometry.centroid.x.to_numpy()
    cy = frame.geometry.centroid.y.to_numpy()
    side = np.sqrt(frame.geometry.area.to_numpy())

    CACHE.mkdir(parents=True, exist_ok=True)
    out = dict(
        filled=np.asarray(chain.filled, np.float32), hand=np.asarray(terrain.hand, np.float32),
        reach=np.asarray(terrain.reach_of_cell, np.int32), streams=np.asarray(terrain.streams),
        transform=np.array(terrain.transform), steps=np.asarray(steps), stage_table=stage_table,
        flooded_km2=np.asarray(flooded_km2), damage=np.asarray(ladder.damage),
        inundated=np.asarray(ladder.inundated), residents=np.asarray(ladder.residents),
        discharge=np.asarray(ladder.discharge_cms), b_x=cx, b_y=cy, b_side=side,
        b_hand=frame["hand_m"].to_numpy(), b_reach=frame["reach_id"].to_numpy(),
        b_found=frame["found_ht_m"].to_numpy(), gauge=np.array([grow, gcol, area_cells, q]),
        bounds=np.array(unit.bounds), boundary=np.array(shapely.to_wkb(unit.geometry), dtype=object),
    )
    np.savez_compressed(target, **out)
    return out




# --------------------------------------------------------------------------- stage 2

WIN_W, WIN_H = 1500, 630          # cells at 10 m: a 15 x 6.3 km window
BUILD_SCALE = 2                   # footprint raster at 5 m


def thresholds(s):
    """Multiplier at which each structure first takes water above its floor (inf: never)."""
    steps, table = s["steps"], s["stage_table"]
    reach = s["b_reach"].astype(np.int64)
    ok = (reach >= 0) & np.isfinite(s["b_hand"])
    margin = np.full((len(reach), len(steps)), -np.inf)
    margin[ok] = table[reach[ok]] - (s["b_hand"][ok] + s["b_found"][ok])[:, None]
    wet = margin > 0
    first = np.where(wet.any(1), wet.argmax(1), -1)
    out = np.full(len(reach), np.inf)
    for i in np.nonzero(first >= 0)[0]:
        k = first[i]
        if k == 0:
            out[i] = 0.0
            continue
        m0, m1 = margin[i, k - 1], margin[i, k]
        f = 0.0 if not np.isfinite(m0) else (-m0) / (m1 - m0)
        out[i] = steps[k - 1] + f * (steps[k] - steps[k - 1])
    return out


def choose_window(s, thr):
    """Slide the window over the basin; keep the one with the most structures flooded at the peak."""
    H, W = s["hand"].shape
    a, _, c, _, e, f = s["transform"]
    col = ((s["b_x"] - c) / a).astype(int)
    row = ((s["b_y"] - f) / e).astype(int)
    grid = np.zeros((H, W))
    hit = (thr <= 1.0) & (row >= 0) & (row < H) & (col >= 0) & (col < W)
    np.add.at(grid, (row[hit], col[hit]), 1)
    valid = np.isfinite(s["hand"]).astype(float)
    ig = np.pad(grid.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    iv = np.pad(valid.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    best = None
    g_row, g_col = s["gauge"][0], s["gauge"][1]
    for r in range(0, H - WIN_H, 20):
        for q in range(0, W - WIN_W, 20):
            # keep the gauge the discharge is measured at on the map, clear of the edge fade
            if not (r + 60 <= g_row <= r + WIN_H - 60 and q + 90 <= g_col <= q + WIN_W - 90):
                continue
            v = iv[r + WIN_H, q + WIN_W] - iv[r, q + WIN_W] - iv[r + WIN_H, q] + iv[r, q]
            if v < 0.72 * WIN_W * WIN_H:
                continue
            n = ig[r + WIN_H, q + WIN_W] - ig[r, q + WIN_W] - ig[r + WIN_H, q] + ig[r, q]
            if best is None or n > best[0]:
                best = (n, r, q)
    print("window", best)
    return best[1], best[2]


def hillshade(z, cell=10.0, exaggerate=6.0, az=315, alt=38):
    zz = np.where(np.isfinite(z), z, np.nanmin(z))
    gy, gx = np.gradient(zz * exaggerate, cell)
    slope = np.pi / 2 - np.arctan(np.hypot(gx, gy))
    aspect = np.arctan2(-gx, gy)
    azr, altr = np.radians(360 - az + 90), np.radians(alt)
    return np.clip(np.sin(altr) * np.sin(slope) + np.cos(altr) * np.cos(slope) * np.cos(azr - aspect), 0, 1)


def delta(arr):
    """Difference each row from its left neighbour (wrapping), which deflate likes far better."""
    d = arr.copy()
    d[:, 1:] = arr[:, 1:] - arr[:, :-1]
    return d


def pack(arr):
    return base64.b64encode(zlib.compress(np.ascontiguousarray(arr).tobytes(), 9)).decode()


def stage2(s):
    from PIL import Image

    thr = thresholds(s)
    r0, c0 = choose_window(s, thr)
    sl = (slice(r0, r0 + WIN_H), slice(c0, c0 + WIN_W))
    hand = s["hand"][sl]
    reach = s["reach"][sl]
    filled = s["filled"][sl]
    valid = np.isfinite(hand) & (reach >= 0)

    # terrain: a pale grey hillshade for a white page, white outside the basin
    hs = hillshade(filled)
    lo, hi = np.nanpercentile(filled, 2), np.nanpercentile(filled, 98)
    t = np.clip((np.nan_to_num(filled, nan=lo) - lo) / (hi - lo), 0, 1)
    lum = np.interp(t, [0, .5, 1], [39, 61, 93]) * (0.30 + 1.05 * hs)
    a, b = np.percentile(lum[np.isfinite(filled)], 1), np.percentile(lum[np.isfinite(filled)], 99)
    g = 206 + 48 * np.clip((lum - a) / (b - a), 0, 1)
    rgb = np.clip(np.stack([g - 1, g, g + 1], -1), 0, 255)
    rgb[~np.isfinite(filled)] = 255
    OUT.mkdir(parents=True, exist_ok=True)
    img = Image.fromarray(rgb.astype(np.uint8)).resize((WIN_W * 2, WIN_H * 2), Image.LANCZOS)
    img.save(OUT / "terrain.webp", quality=84, method=6)

    # hydraulics for the window: local reach index, stage per reach per rung
    used = np.unique(reach[valid])
    local = np.full(int(s["reach"].max()) + 1, 65535, np.uint16)
    local[used] = np.arange(len(used), dtype=np.uint16)
    reach_local = np.where(valid, local[np.clip(reach, 0, None)], 65535).astype(np.uint16)
    # decimetres: 254 is 25.4 m, above the highest stage anywhere in the window; 255 is no data
    assert s["stage_table"][used].max() < 25.4
    hand_dm = np.where(valid, np.clip(np.round(hand * 10), 0, 254), 255).astype(np.uint8)
    stages = s["stage_table"][used].astype(np.float32)          # (reaches, rungs)
    streams = s["streams"][sl].astype(np.uint8)

    # structures inside the window, burned into a 5 m raster of wet thresholds
    a, _, c, _, e, f = s["transform"]
    bx = (s["b_x"] - c) / a - c0
    by = (s["b_y"] - f) / e - r0
    # drawn size only: the model samples the full NSI footprint, but warehouse-sized squares
    # swamp a 15 km map, so marks are capped at 24 m a side
    half = np.clip(s["b_side"], 8.0, 24.0) / 10.0 / 2.0
    inside = (bx > 0) & (bx < WIN_W) & (by > 0) & (by < WIN_H)
    q = np.where(np.isfinite(thr), np.clip(np.round(thr / 3.0 * 253) + 1, 1, 254), 255).astype(np.uint8)
    B = np.zeros((WIN_H * BUILD_SCALE, WIN_W * BUILD_SCALE), np.uint8)
    order = np.argsort(-q[inside])                               # low thresholds drawn last win
    for i in np.nonzero(inside)[0][order]:
        x0 = int(np.floor((bx[i] - half[i]) * BUILD_SCALE)); x1 = int(np.ceil((bx[i] + half[i]) * BUILD_SCALE))
        y0 = int(np.floor((by[i] - half[i]) * BUILD_SCALE)); y1 = int(np.ceil((by[i] + half[i]) * BUILD_SCALE))
        B[max(0, y0):y1, max(0, x0):x1] = q[i]
    n_in = int(inside.sum())

    g_row, g_col = s["gauge"][0] - r0, s["gauge"][1] - c0
    gauge = None
    if 0 <= g_row < WIN_H and 0 <= g_col < WIN_W:
        gauge = {"x": float(g_col), "y": float(g_row), "site": GAUGE["site"]}

    meta = {
        "w": WIN_W, "h": WIN_H, "cell_m": 10, "buildScale": BUILD_SCALE,
        "huc": HUC, "name": "Whiteoak Bayou-Buffalo Bayou", "gauge": gauge,
        "gaugeSite": GAUGE["site"], "peakCms": round(float(s["gauge"][3]), 1),
        "steps": [round(float(x), 4) for x in s["steps"]],
        "minDepth": 0.05,
        "ladder": {
            "flooded_km2": [round(float(x), 2) for x in s["flooded_km2"]],
            "structures": [int(x) for x in s["inundated"]],
            "damage": [round(float(x)) for x in s["damage"]],
            "discharge": [round(float(x), 1) for x in s["discharge"]],
        },
        "structuresInWindow": n_in,
        "reaches": int(len(used)),
    }
    blobs = {
        "hand": pack(delta(hand_dm)), "reach": pack(delta(reach_local)), "streams": pack(streams),
        "stages": pack(stages.T.copy()),                            # (rungs, reaches)
        "buildings": pack(delta(B)),
    }
    js = ("/* Baked by scripts/bake_floodline.py from floodline's model output. Do not edit. */\n"
          f"window.FLOODLINE_DATA={json.dumps({'meta': meta, **blobs})};\n")
    (OUT / "data.js").write_text(js)
    for k, v in blobs.items():
        print(f"  {k:10s} {len(v) / 1e3:8.1f} kB")
    print("  terrain   ", round((OUT / "terrain.webp").stat().st_size / 1e3, 1), "kB")
    print("  structures in window", n_in, "reaches", len(used), "gauge in window", gauge is not None)


if __name__ == "__main__":
    stage2(stage1())
