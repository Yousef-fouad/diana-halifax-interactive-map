"""
Computes real shortest walking paths (over OSM streets/footways/steps) between
every pair of the 9 conference points of interest, reusing the already-fetched
Overpass road extract from the sibling Dalhousie map project so we don't hit
the network again. Outputs assets/data/routes.json for the website.
"""
import heapq
import itertools
import json
import math
from pathlib import Path

HERE = Path(__file__).parent
REPO = HERE.parent
SIBLING_ROADS = Path(r"C:\Users\YFZ\OneDrive\Desktop\Altreryx_independent_test\map\osm_roads.json")
LOCATIONS_FILE = REPO / "assets" / "data" / "locations.json"
OUT_FILE = REPO / "assets" / "data" / "routes.json"

LAT0 = 44.64
M_PER_DEG_LAT = 111_320
M_PER_DEG_LON = 111_320 * math.cos(math.radians(LAT0))

WALK_SPEED_M_PER_MIN = 80  # ~4.8 km/h


def meters_between(a, b):
    dlat = (a[0] - b[0]) * M_PER_DEG_LAT
    dlon = (a[1] - b[1]) * M_PER_DEG_LON
    return math.hypot(dlat, dlon)


def build_walk_graph(roads_path):
    els = json.loads(roads_path.read_text(encoding="utf-8"))["elements"]
    graph = {}

    def node_key(p):
        return (round(p[0], 6), round(p[1], 6))

    def add_edge(a, b):
        ka, kb = node_key(a), node_key(b)
        if ka == kb:
            return
        d = meters_between(a, b)
        graph.setdefault(ka, []).append((kb, d))
        graph.setdefault(kb, []).append((ka, d))

    for e in els:
        if e["type"] != "way":
            continue
        t = e.get("tags", {})
        if t.get("highway") == "construction":
            continue
        pts = [(g["lat"], g["lon"]) for g in e["geometry"]]
        for i in range(len(pts) - 1):
            add_edge(pts[i], pts[i + 1])
    return graph


def nearest_node(graph, point):
    return min(graph.keys(), key=lambda k: meters_between(k, point))


def shortest_path(graph, start_pt, end_pt):
    start = nearest_node(graph, start_pt)
    end = nearest_node(graph, end_pt)
    dist = {start: 0.0}
    prev = {}
    visited = set()
    heap = [(0.0, start)]
    while heap:
        d, u = heapq.heappop(heap)
        if u in visited:
            continue
        visited.add(u)
        if u == end:
            break
        for v, w in graph.get(u, []):
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v] = nd
                prev[v] = u
                heapq.heappush(heap, (nd, v))
    if end not in dist:
        return None, None
    path = [end]
    while path[-1] != start:
        path.append(prev[path[-1]])
    path.reverse()
    return [[round(p[0], 6), round(p[1], 6)] for p in path], dist[end]


def main():
    locations = json.loads(LOCATIONS_FILE.read_text(encoding="utf-8"))["locations"]
    graph = build_walk_graph(SIBLING_ROADS)
    print(f"graph nodes: {len(graph)}")

    routes = []
    for a, b in itertools.combinations(locations, 2):
        pts, dist_m = shortest_path(graph, (a["lat"], a["lon"]), (b["lat"], b["lon"]))
        if pts is None:
            print(f"NO PATH: {a['id']} -> {b['id']}")
            continue
        routes.append({
            "from": a["id"],
            "to": b["id"],
            "distance_m": round(dist_m),
            "duration_min": round(dist_m / WALK_SPEED_M_PER_MIN),
            "points": pts,
        })
        print(f"{a['id']} -> {b['id']}: {dist_m:.0f} m, {len(pts)} pts")

    OUT_FILE.write_text(json.dumps({"walk_speed_m_per_min": WALK_SPEED_M_PER_MIN, "routes": routes}), encoding="utf-8")
    print(f"Wrote {OUT_FILE} ({len(routes)} routes)")


if __name__ == "__main__":
    main()
