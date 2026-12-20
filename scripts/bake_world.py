"""Bake the hero globe's land data from Natural Earth (public domain), via the world-atlas package.

    npm pack world-atlas@2 && tar xzf world-atlas-*.tgz
    python scripts/bake_world.py package/land-50m.json

Writes data/world.js: coastline rings and an evenly spaced grid of land dots, both in tenths of a degree.
"""
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon
from shapely.ops import unary_union

topo = json.loads(Path(sys.argv[1]).read_text())
sx, sy = topo["transform"]["scale"]
tx, ty = topo["transform"]["translate"]
arcs = []
for arc in topo["arcs"]:
    pts = np.cumsum(np.array(arc), axis=0) * [sx, sy] + [tx, ty]
    arcs.append(pts)


def ring(ids):
    out = []
    for i in ids:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        out.extend(a[1:] if out else a)
    return np.array(out)


def unwrap(r):
    """Keep a ring that crosses the antimeridian in one piece by letting longitude run past 180."""
    r = r.copy()
    r[1:, 0] += np.cumsum(np.round((r[:-1, 0] - r[1:, 0]) / 360)) * 360
    return r


rings = []
polys = []
for geom in topo["objects"]["land"]["geometries"]:
    parts = geom["arcs"] if geom["type"] == "MultiPolygon" else [geom["arcs"]]
    for part in parts:
        outer = ring(part[0])
        rings.append(outer)
        polys.append(Polygon(unwrap(outer), [unwrap(ring(h)) for h in part[1:]]).buffer(0))
land = unary_union(polys)
shapely.prepare(land)

STEP = 1.25
dots = []
for lat in np.arange(-88, 84, STEP):
    n = max(1, round(360 * np.cos(np.radians(lat)) / STEP))
    lons = -180 + (np.arange(n) + .5) * 360 / n
    lats = np.full(n, lat)
    inside = np.any([shapely.contains_xy(land, lons + k, lats) for k in (-360, 0, 360)], axis=0)
    for lon in lons[inside]:
        dots += [round(lon * 10), round(lat * 10)]

coast = []
for r in rings:
    simple = np.array(shapely.LineString(unwrap(r)).simplify(0.07).coords)
    q = np.round(simple * 10).astype(int)
    keep = np.ones(len(q), bool)
    keep[1:] = np.any(q[1:] != q[:-1], axis=1)
    q = q[keep]
    if len(q) >= 6:
        coast.append(q.ravel().tolist())

out = Path(__file__).resolve().parent.parent / "data" / "world.js"
out.write_text("/* Baked by scripts/bake_world.py from Natural Earth 1:50m land. Do not edit. */\n"
               "window.WORLD=" + json.dumps({"dots": dots, "coast": coast}, separators=(",", ":")) + ";\n")
print(len(dots) // 2, "dots,", len(coast), "rings,", out.stat().st_size // 1000, "kB")
