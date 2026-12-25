#!/usr/bin/env python3
"""Stage local profile snapshots from OrcaSlicer's exact release; never run downloaded code."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

REPO = "https://api.github.com/repos/OrcaSlicer/OrcaSlicer"
VERSION = "2.5.3"
COMMIT = "40c05129f566f3aef354ef4f9a6b3761fc678365"
PACK = (
    ("p1s-machine", "BBL", "machine", "Bambu Lab P1S 0.4 nozzle"),
    ("p1s-process", "BBL", "process", "0.20mm Standard @BBL X1C"),
    ("p1s-pla", "BBL", "filament", "Bambu PLA Basic @BBL X1C"),
    ("p1s-petg", "BBL", "filament", "Bambu PETG HF @BBL X1C"),
    ("p1p-machine", "BBL", "machine", "Bambu Lab P1P 0.4 nozzle"),
    ("p1p-process", "BBL", "process", "0.20mm Standard @BBL P1P"),
    ("p1p-pla", "BBL", "filament", "Bambu PLA Basic @BBL P1P"),
    ("p1p-petg", "BBL", "filament", "Generic PETG HF @BBL P1P"),
    ("a1-machine", "BBL", "machine", "Bambu Lab A1 0.4 nozzle"),
    ("a1-process", "BBL", "process", "0.20mm Standard @BBL A1"),
    ("a1-pla", "BBL", "filament", "Bambu PLA Basic @BBL A1"),
    ("a1-petg", "BBL", "filament", "Bambu PETG HF @BBL A1"),
    ("a1mini-machine", "BBL", "machine", "Bambu Lab A1 mini 0.4 nozzle"),
    ("a1mini-process", "BBL", "process", "0.20mm Standard @BBL A1M"),
    ("a1mini-pla", "BBL", "filament", "Bambu PLA Basic @BBL A1M"),
    ("a1mini-petg", "BBL", "filament", "Bambu PETG HF @BBL A1M"),
    ("x1c-machine", "BBL", "machine", "Bambu Lab X1 Carbon 0.4 nozzle"),
    ("x1c-process", "BBL", "process", "0.20mm Standard @BBL X1C"),
    ("x1c-pla", "BBL", "filament", "Bambu PLA Basic @BBL X1C"),
    ("x1c-petg", "BBL", "filament", "Bambu PETG HF @BBL X1C"),
    ("a2l-machine", "BBL", "machine", "Bambu Lab A2L 0.4 nozzle"),
    ("a2l-process", "BBL", "process", "0.20mm Standard @BBL A2L"),
    ("a2l-pla", "BBL", "filament", "Bambu PLA Basic @BBL A2L 0.4 nozzle"),
    ("a2l-petg", "BBL", "filament", "Bambu PETG HF @BBL A2L"),
    ("x1-machine", "BBL", "machine", "Bambu Lab X1 0.4 nozzle"),
    ("x1-process", "BBL", "process", "0.20mm Standard @BBL X1C"),
    ("x1-pla", "BBL", "filament", "Bambu PLA Basic @BBL X1"),
    ("x1-petg", "BBL", "filament", "Bambu PETG HF @BBL X1C"),
    ("x1e-machine", "BBL", "machine", "Bambu Lab X1E 0.4 nozzle"),
    ("x1e-process", "BBL", "process", "0.20mm Standard @BBL X1C"),
    ("x1e-pla", "BBL", "filament", "Bambu PLA Basic @BBL X1C"),
    ("x1e-petg", "BBL", "filament", "Bambu PETG HF @BBL X1C"),
    ("p2s-machine", "BBL", "machine", "Bambu Lab P2S 0.4 nozzle"),
    ("p2s-process", "BBL", "process", "0.20mm Standard @BBL P2S"),
    ("p2s-pla", "BBL", "filament", "Bambu PLA Basic @BBL P2S"),
    ("p2s-petg", "BBL", "filament", "Bambu PETG HF @BBL P2S 0.4 nozzle"),
    ("x2d-machine", "BBL", "machine", "Bambu Lab X2D 0.4 nozzle"),
    ("x2d-process", "BBL", "process", "0.20mm Standard @BBL X2D"),
    ("x2d-pla", "BBL", "filament", "Bambu PLA Basic @BBL X2D 0.4 nozzle"),
    ("x2d-petg", "BBL", "filament", "Bambu PETG HF @BBL X2D 0.4 nozzle"),
    ("h2d-machine", "BBL", "machine", "Bambu Lab H2D 0.4 nozzle"),
    ("h2d-process", "BBL", "process", "0.20mm Standard @BBL H2D"),
    ("h2d-pla", "BBL", "filament", "Bambu PLA Basic @BBL H2D"),
    ("h2d-petg", "BBL", "filament", "Bambu PETG HF @BBL H2D 0.4 nozzle"),
    ("h2dpro-machine", "BBL", "machine", "Bambu Lab H2D Pro 0.4 nozzle"),
    ("h2dpro-process", "BBL", "process", "0.20mm Standard @BBL H2DP"),
    ("h2dpro-pla", "BBL", "filament", "Bambu PLA Basic @BBL H2DP"),
    ("h2dpro-petg", "BBL", "filament", "Bambu PETG HF @BBL H2DP 0.4 nozzle"),
    ("h2s-machine", "BBL", "machine", "Bambu Lab H2S 0.4 nozzle"),
    ("h2s-process", "BBL", "process", "0.20mm Standard @BBL H2S"),
    ("h2s-pla", "BBL", "filament", "Bambu PLA Basic @BBL H2S"),
    ("h2s-petg", "BBL", "filament", "Bambu PETG HF @BBL H2S"),
    ("h2c-machine", "BBL", "machine", "Bambu Lab H2C 0.4 nozzle"),
    ("h2c-process", "BBL", "process", "0.20mm Standard @BBL H2C"),
    ("h2c-pla", "BBL", "filament", "Bambu PLA Basic @BBL H2C"),
    ("h2c-petg", "BBL", "filament", "Bambu PETG HF @BBL H2C"),
    ("mk3s-machine", "Prusa", "machine", "Prusa MK3S 0.4 nozzle"),
    ("mk3s-process", "Prusa", "process", "0.20mm Speed @MK3S 0.4"),
    ("mk3s-pla", "Prusa", "filament", "Prusament PLA @MK3S"),
    ("mk3s-petg", "Prusa", "filament", "Prusament PETG @MK3S"),
)

CROSS_BRAND_PACK = (
    ("ender3v3se-machine", "Creality", "machine", "Creality Ender-3 V3 SE 0.4 nozzle"),
    ("ender3v3se-process", "Creality", "process", "0.20mm Standard @Creality Ender3V3SE 0.4"),
    ("ender3v3se-pla", "Creality", "filament", "CR-PLA @Ender-3 V3 SE-all"),
    ("ender3v3se-petg", "Creality", "filament", "Generic PETG @Ender-3 V3 SE-all"),
    ("kobra3-machine", "Anycubic", "machine", "Anycubic Kobra 3 0.4 nozzle"),
    ("kobra3-process", "Anycubic", "process", "0.16mm Optimal @Anycubic Kobra 3 0.4 nozzle"),
    ("kobra3-pla", "Anycubic", "filament", "Anycubic PLA @Anycubic Kobra 3 0.4 nozzle"),
    ("kobra3-petg", "Anycubic", "filament", "Anycubic PETG @Anycubic Kobra 3 0.4 nozzle"),
    ("mk4s-machine", "Prusa", "machine", "Prusa MK4S 0.4 nozzle"),
    ("mk4s-process", "Prusa", "process", "0.20mm SPEED @MK4S 0.4"),
    ("mk4s-pla", "Prusa", "filament", "Prusament PLA @MK4S"),
    ("mk4s-petg", "Prusa", "filament", "Prusament PETG @MK4S"),
    ("neptune4pro-machine", "Elegoo", "machine", "Elegoo Neptune 4 Pro 0.4 nozzle"),
    ("neptune4pro-process", "Elegoo", "process", "0.20mm Standard @Elegoo N4Pro 0.4 nozzle"),
    ("neptune4pro-pla", "Elegoo", "filament", "Elegoo PLA @EN4 Series"),
    ("neptune4pro-petg", "Elegoo", "filament", "Elegoo PETG @EN4 Series"),
    ("voron24-machine", "Voron", "machine", "Voron 2.4 300 0.4 nozzle"),
    ("voron24-process", "Voron", "process", "0.20mm Standard @Voron"),
    ("voron24-pla", "Voron", "filament", "Generic PLA @System"),
    ("voron24-petg", "Voron", "filament", "Generic PETG @System"),
)

def fetch(url, limit):
    request = Request(url, headers={"User-Agent": "3DStudio-Phase3-Preset-Staging"})
    with urlopen(request, timeout=30) as file:
        body = file.read(limit + 1)
    if len(body) > limit:
        raise ValueError(f"Response exceeds allowed size: {url}")
    return json.loads(body)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", default="orca-presets-2.5.3", type=Path)
    parser.add_argument("--tree", type=Path, help=argparse.SUPPRESS)
    parser.add_argument("--cross-brand-only", action="store_true", help="Stage only the optional cross-brand catalog")
    args = parser.parse_args()
    tree = json.loads(args.tree.read_bytes()) if args.tree else fetch(f"{REPO}/git/trees/{COMMIT}?recursive=1", 16_000_000)
    if tree.get("truncated") or not tree.get("sha", "").startswith(COMMIT):
        raise ValueError("GitHub did not return the pinned OrcaSlicer tree")
    prefix = "resources/profiles/"
    index = {}
    for entry in tree["tree"]:
        path = entry["path"]
        if not path.startswith(prefix) or not path.endswith(".json"):
            continue
        parts = path[len(prefix):].split("/")
        if len(parts) >= 3:
            vendor, role = parts[:2]
            index.setdefault((vendor, role, parts[-1][:-5]), []).append(path)
    source = f"https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/{tree['sha']}/"
    metadata = {"name", "type", "from", "instantiation", "setting_id", "filament_id"}
    def flatten(vendor, role, name, active=(), dependencies=None):
        if dependencies is None:
            dependencies = set()
        key = vendor, role, name
        choices = index.get(key, [])
        if not choices and vendor != "OrcaFilamentLibrary" and role == "filament":
            return flatten("OrcaFilamentLibrary", role, name, active, dependencies)
        if len(choices) != 1 or key in active or len(active) > 24:
            raise ValueError(f"Ambiguous or unresolved preset {vendor}/{role}/{name}: {choices}")
        dependencies.add(choices[0][len(prefix):])
        local = fetch(source + quote(choices[0]), 1_000_000)
        parent = local.pop("inherits", "")
        fragments = local.pop("include", [])
        values = flatten(vendor, role, parent, (*active, key), dependencies) if parent else {}
        for fragment in fragments:
            values.update({k: v for k, v in flatten(vendor, role, fragment, (*active, key), dependencies).items() if k not in metadata})
        values.update(local)
        return values
    # Some reviewed profiles intentionally contain only a subset of inherited fields.
    # The release manifest still verifies the exact serialized bytes.
    fields_file = Path(__file__).resolve().with_name("orca-profile-fields.json")
    snapshot_fields = json.loads(fields_file.read_text()) if fields_file.is_file() else {}

    def stage(spec):
        filename, vendor, role, name = spec
        dependencies = set()
        values = flatten(vendor, role, name, dependencies=dependencies)
        values.update({"name": name, "type": role, "from": "system"})
        if filename in snapshot_fields:
            values = {key: values[key] for key in snapshot_fields[filename]}
        data = (json.dumps(values, sort_keys=True, ensure_ascii=True, separators=(",", ":")) + "\n").encode()
        return filename, data, dependencies
    packs = [
        ("orca-profile-sha256.json", "provenance.json", PACK),
        ("cross-brand-profile-sha256.json", "cross-brand-provenance.json", CROSS_BRAND_PACK),
    ]
    if args.cross_brand_only:
        packs = packs[1:]
    args.output.mkdir(parents=True, exist_ok=True)
    for reference_file, provenance_file, pack in packs:
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(stage, pack))
        checksums = {key: hashlib.sha256(data).hexdigest() for key, data, _ in sorted(results)}
        reference = Path(__file__).resolve().with_name(reference_file)
        if reference.is_file() and json.loads(reference.read_text()) != checksums:
            raise ValueError("The prepared snapshots do not match the reviewed release checksums.")
        for key, data, _ in results:
            (args.output / f"{key}.json").write_bytes(data)
        provenance = {"version": VERSION, "commit": tree["sha"], "sha256": checksums}
        if pack == CROSS_BRAND_PACK:
            provenance["sourceProfiles"] = sorted(set().union(*(paths for _, _, paths in results)))
        (args.output / provenance_file).write_text(json.dumps(provenance, indent=2) + "\n")
        print(json.dumps(provenance, indent=2))

if __name__ == "__main__":
    main()
