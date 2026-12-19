"""Generate the editor's collectibles catalog from Legilimens and a reference save.

Usage:
    python scripts/generate_collectibles_catalog.py LEGILIMENS_COLLECTIBLES_CPP REFERENCE_DB1_SQLITE

Legilimens (MIT, (c) 2023 Malin001) supplies types, save keys, regions and guide
video timestamps. The reference database (primary DB of a save with the Field Guide
pages collected, extracted locally and never committed) supplies the world
object row each map-keyed Field Guide page has once collected. Moth,
brazier and statue pages are keyed by their map location: Legilimens keys them
by page id, and only the pairs in PAGE_LINKS are known with certainty.
"""
import hashlib
import json
import math
import re
import sqlite3
import sys
from collections import Counter
from pathlib import Path

LEGILIMENS_COMMIT = "707cd14c578699d564e9ad7b0748b7532166cd2f"
ROOT = Path(__file__).resolve().parents[1]
TS_OUT = ROOT / "HLSE-src/src/client/resources/collectibles/catalog.ts"
PY_OUT = ROOT / "src/guide_videos.py"

# Page id -> map location prefix, proven by comparing real saves (19/12/2026).
PAGE_LINKS = {
    "PageCollected23662196952726": "Collect_HW_IncendioDragon_SUB_GroundsQ_TECH_X=340395 Y=-475759",
    "PageCollected26512188552414": "Collect_HW_GuardianLeviosa_SUB_GroundsQ_TECH_X=337734 Y=-474437",
    "PageCollected2862899068052": "Collect_HW_GuardianLeviosa_SUB_Owlery_TECH_X=337225 Y=-442608",
    "PageCollected10231123151900": "Collect_HW_GuardianLeviosa_SUB_NorthTower_TECH_X=343431 Y=-460093",
    "PageCollected38305951291183548": "Collect_HM_MothFrame_WestMain_X=383058 Y=-512911",
    "PageCollected39149851293283347": "Collect_HM_MothFrame_EastMain_X=391498 Y=-512931",
    "PageCollected39297953410780487": "Collect_HM_MothFrame_NorthHills_X=392978 Y=-534107",
    "PageCollected38597752884079543": "Collect_HM_MothFrame_NorthHills_X=385977 Y=-528840",
}
# Types keyed by map location, and the world object name each page leaves once collected.
OBJECT_NAMES = {"Flying": "Collectible_FlyingBook", "Moth": "MothPic", "Brazier": "Brazier_Incendio",
                "Statue": "Guardian_Leviosa"}
# Legilimens keys these by page id; the catalog keys them by map location id fragment instead.
REKEYED = {"Moth": "MothFrame", "Brazier": "IncendioDragon", "Statue": "GuardianLeviosa"}
EXPECTED = {"Revelio": 147, "Flying": 39, "Moth": 20, "Brazier": 15, "Statue": 15}
XYZ = re.compile(r"X=(-?\d+) Y=(-?\d+) Z=(-?\d+)")


def region_name(enum: str) -> str:
    """'TheBellTowerWing' -> 'The Bell Tower Wing'."""
    return re.sub(r"(?<!^)(?=[A-Z])", " ", enum)


def place_name(map_id: str) -> str:
    """'Collect_HW_MothFrame_SUB_ClockTower_TECH_X=..' -> 'Clock Tower'."""
    core = map_id.split("_X=")[0]
    core = re.sub(r"^Collect_H[MW]_[A-Za-z]+?(SUB)?_(SUB_)?", "", core).replace("_TECH", "")
    return re.sub(r"(?<=[a-z])(?=[A-Z0-9])", " ", core).replace("_", " ").strip()


def main(cpp_path: str, ref_db: str) -> None:
    cpp = Path(cpp_path).read_text(encoding="utf-8")
    videos = re.findall(r'"([A-Za-z0-9_-]{11})"', re.search(r"videoIds\[\]\s*=\s*\{([^}]*)\}", cpp).group(1))
    rows = re.findall(r'\{\s*(\w+),\s*"([^"]*)",\s*(\d+),\s*(\d+),\s*(\w+),\s*"([^"]*)"\s*\}', cpp)
    db = sqlite3.connect(ref_db)
    objects = db.execute(
        "SELECT WorldObjectID, WorldObjectUID, ParentUID, EInteractiveState, ObjectName, LevelName,"
        " XPos, YPos, ZPos, ZRot FROM WorldObjectDynamic").fetchall()

    def world_object(map_id: str, name_fragment: str):
        point = tuple(map(float, XYZ.search(map_id).groups()))
        near = [o for o in objects if name_fragment in o[4] and math.dist(point, o[6:9]) <= 5]
        if len(near) != 1:
            return None
        o = near[0]
        return {"id": o[0], "uid": o[1], "parent": o[2], "state": o[3], "name": o[4], "level": o[5],
                "x": o[6], "y": o[7], "z": o[8], "rot": o[9]}

    by_page = {r[1]: r for r in rows}
    linked = {}
    for page, prefix in PAGE_LINKS.items():
        (map_id,) = db.execute("SELECT MapLocationID FROM MapLocationDataDynamic WHERE MapLocationID LIKE ?",
                               (prefix + "%",)).fetchone()
        linked[map_id] = page

    entries = []
    for t, key, video, time, region, index in rows:
        if t in REKEYED:
            continue  # replaced below by their map locations
        entry = {"type": t, "key": key, "region": region_name(region), "name": f"#{index}",
                 "video": int(video), "time": int(time)}
        if t in OBJECT_NAMES:
            entry["object"] = world_object(key, OBJECT_NAMES[t])
        entries.append(entry)
    for t, fragment in REKEYED.items():
        for (map_id,) in db.execute("SELECT MapLocationID FROM MapLocationDataDynamic WHERE MapLocationID LIKE ?"
                                    " ORDER BY MapLocationID", (f"Collect_H%{fragment}%",)):
            entry = {"type": t, "key": map_id, "region": "Hogsmeade" if "_HM_" in map_id else "Hogwarts",
                     "name": place_name(map_id), "object": world_object(map_id, OBJECT_NAMES[t])}
            page = linked.get(map_id)
            if page:
                _, _, video, time, region, index = by_page[page]
                entry.update(region=region_name(region), name=f"#{index} {entry['name']}", page=page.removeprefix("PageCollected"),
                             video=int(video), time=int(time))
            entries.append(entry)

    counts = Counter(e["type"] for e in entries)
    assert len(entries) == 699 and all(counts[t] == n for t, n in EXPECTED.items()), counts
    assert len({(e["type"], e["key"]) for e in entries}) == len(entries), "duplicate keys"
    assert len(linked) == len(PAGE_LINKS)
    missing_objects = [e["key"] for e in entries if e["type"] in OBJECT_NAMES and not e["object"]]
    assert not missing_objects, missing_objects
    # A page the reference save has not collected keeps an unsolved object row: give it the
    # state its type has once collected.
    done = dict(db.execute("SELECT MapLocationID, State FROM MapLocationDataDynamic"))
    for t in OBJECT_NAMES:
        typed = [e for e in entries if e["type"] == t]
        usual = Counter(e["object"]["state"] for e in typed if done.get(e["key"]) == 11).most_common(1)[0][0]
        for e in typed:
            if done.get(e["key"]) != 11:
                print(f"{t} {e['key']}: not collected in the reference save, object state -> {usual}")
                e["object"]["state"] = usual

    digest = hashlib.sha256(cpp.encode("utf-8")).hexdigest()
    TS_OUT.parent.mkdir(parents=True, exist_ok=True)
    TS_OUT.write_text(
        "// Generated by scripts/generate_collectibles_catalog.py. Do not edit by hand.\n"
        f"// Source: Legilimens (MIT, (c) 2023 Malin001), commit {LEGILIMENS_COMMIT},\n"
        f"// collectibles.cpp sha256 {digest}.\n"
        "import type { CatalogEntry } from './types';\n\n"
        f"export const GUIDE_VIDEOS: readonly string[] = {json.dumps(videos)};\n\n"
        "export const CATALOG: readonly CatalogEntry[] = [\n"
        + "".join(f"    {json.dumps(e, separators=(',', ':'))},\n" for e in entries)
        + "];\n", encoding="utf-8", newline="\n")
    PY_OUT.write_text(
        '"""Guide video ids accepted by the editor bridge. Generated by\n'
        'scripts/generate_collectibles_catalog.py from Legilimens; do not edit by hand."""\n\n'
        f"GUIDE_VIDEO_IDS = frozenset({json.dumps(sorted(set(videos)))})\n", encoding="utf-8", newline="\n")
    print(f"{len(entries)} entries, {len(videos)} videos, {len(linked)} linked pages -> {TS_OUT.name}, {PY_OUT.name}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
