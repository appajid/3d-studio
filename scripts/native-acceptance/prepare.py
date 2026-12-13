"""Stage checksum-verified public release assets for the native workflow."""
from hashlib import file_digest
from pathlib import Path
import json
import os
import platform
import shutil
import subprocess
import sys
import time
from urllib.request import Request, urlopen
from zipfile import ZipFile

root = Path(os.environ["ACCEPTANCE_DIR"]).resolve()
root.mkdir(parents=True, exist_ok=True)
evidence = root / "evidence"
evidence.mkdir(exist_ok=True)
repo = Path(__file__).resolve().parents[2]
studio_url = "https://github.com/appajid/3d-studio/releases/download/v0.7.7-rc1/"
orca_url = "https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v2.5.3/"
studio_names = {
    "darwin": ("macOS-x64.zip", "87b9ea7cf6690e0e17f080bbca0c431fdd7dfdc7bbd98939fb10699623592bba"),
    "win32": ("Windows-x64.zip", "c15ce7c8ba567daa0c5835f4a35d1cd5e39d16dba81dbf1b9ea9553f9b650721"),
    "linux": ("Linux-x64.tar.gz", "990713c9a2eff127be45b1a7e2925c482dd3a4f2f755dc2bf7b8806d6b41d4c2"),
}
orca_names = {
    "darwin": ("OrcaSlicer_Mac_universal_V2.5.3.dmg", "7bc16298bf452f6c497e639c7e87d7f91725c0758ba97828fb48282a129af7bc"),
    "win32": ("OrcaSlicer_Windows_V2.5.3_x64_portable.zip", "b584b648c650e317fa506490317a57f38d1cf9b71d94656c717ce8ed395ea5e2"),
    "linux": ("OrcaSlicer_Linux_AppImage_Ubuntu2404_V2.5.3.AppImage", "9f267beb0d6264d0326c888616d2a5a81461acb847de1c44a5a3178b3049b89a"),
}


def download(base, name, expected):
    destination = root / name
    for attempt in range(3):
        try:
            with urlopen(Request(base + name, headers={"User-Agent": "3D Studio native QA"}), timeout=120) as remote:
                with destination.open("wb") as local:
                    shutil.copyfileobj(remote, local)
            break
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)
    with destination.open("rb") as blob:
        actual = file_digest(blob, "sha256").hexdigest()
    if actual != expected:
        raise ValueError(f"Checksum mismatch for {name}: {actual}")
    print(f"Verified {name}: {actual}", flush=True)
    return destination


suffix, studio_sha = studio_names[sys.platform]
studio_file = f"3D-Studio-v0.7.7-rc1-{suffix}"
if os.environ.get("INSTALLER_QA") == "1":
    if sys.platform == "win32":
        studio_url = "https://github.com/appajid/3d-studio/releases/download/v0.7.7-rc1-windows-fix/"
        studio_file = "3D-Studio-v0.7.7-rc1-windows-fix-Windows-x64.zip"
        studio_sha = "593df8a930e8a6ae1faa5f366bf1b5cb432b2e6feafdd20dfb51a9b0f901e9dd"
    elif sys.platform == "darwin" and platform.machine() == "arm64":
        studio_file = "3D-Studio-v0.7.7-rc1-macOS-arm64.zip"
        studio_sha = "bc20c1e4b0c4d1bb339e2226eddca64b86151b278681350416dadc62067dfb8d"
studio = download(studio_url, studio_file, studio_sha)
orca = download(orca_url, *orca_names[sys.platform])
app = root / "app"
app.mkdir()
engine = root / "engine"
engine.mkdir()
stage = root / "orca-presets-2.5.3"
tree = root / "orca-tree.json"
with tree.open("wb") as snapshot:
    subprocess.run(["gh", "api",
        "repos/OrcaSlicer/OrcaSlicer/git/trees/40c05129f566f3aef354ef4f9a6b3761fc678365?recursive=1"],
        stdout=snapshot, check=True)
subprocess.run([sys.executable, str(repo / "scripts/stage-orca-profiles.py"),
    "--tree", str(tree), "--output", str(stage)], check=True)

if sys.platform == "darwin":
    subprocess.run(["ditto", "-x", "-k", studio, app], check=True)
    mount = root / "orca-volume"
    mount.mkdir()
    subprocess.run(["hdiutil", "attach", orca, "-readonly", "-nobrowse", "-mountpoint", mount], check=True)
    try:
        subprocess.run(["ditto", mount / "OrcaSlicer.app", engine / "OrcaSlicer.app"], check=True)
    finally:
        subprocess.run(["hdiutil", "detach", mount], check=True)
    binary = app / "3D Studio.app/Contents/MacOS/3D Studio"
    subprocess.run(["codesign", "--verify", "--deep", "--strict", app / "3D Studio.app"], check=True)
    slicer = engine / "OrcaSlicer.app/Contents/MacOS/OrcaSlicer"
elif sys.platform == "win32":
    with ZipFile(studio) as archive:
        archive.extractall(app)
    with ZipFile(orca) as archive:
        archive.extractall(engine)
    binary = app / "3D Studio-win32-x64/3D Studio.exe"
    slicer, = (file for file in engine.rglob("*.exe") if file.name.lower() == "orca-slicer.exe")
else:
    subprocess.run(["tar", "-xzf", studio, "-C", app], check=True)
    # Chromium's setuid launcher splits the helper path at spaces.
    (app / "3D Studio-linux-x64").rename(app / "three-d-studio")
    binary = app / "three-d-studio/three-d-studio"
    (binary.parent / "3D Studio").rename(binary)
    orca.chmod(0o755)
    subprocess.run([orca, "--appimage-extract"], cwd=engine, check=True, stdout=subprocess.DEVNULL)
    slicer = engine / "orca-slicer"
    slicer.write_text('#!/bin/sh\nAPPDIR="$(dirname "$0")/squashfs-root"\nexport APPDIR\nexec "$APPDIR/AppRun" "$@"\n')
    slicer.chmod(0o755)

assert binary.is_file() and slicer.is_file()
if sys.platform == "linux":
    with (evidence / "studio-runtime-libraries.txt").open("w") as log:
        subprocess.run(["ldd", binary], stdout=log, stderr=subprocess.STDOUT)
with (evidence / "orca-probe.txt").open("wb") as log:
    try:
        result = subprocess.run([slicer, "--help"], stdin=subprocess.DEVNULL, stdout=log,
            stderr=subprocess.STDOUT, cwd=root, timeout=20,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0)
        log.write(f"\nProcess exit code: {result.returncode}\n".encode())
    except (OSError, subprocess.TimeoutExpired) as error:
        log.write(f"\n{error}\n".encode())
profile = root / "clean-profile"
profile.mkdir()
(evidence / "packages.json").write_text(json.dumps({"release": studio.name, "sha256": studio_sha,
    "orca": orca.name, "orcaSha256": orca_names[sys.platform][1]}, indent=2))
(root / "config.json").write_text(json.dumps({"binary": str(binary), "slicer": str(slicer),
    "profiles": str(stage), "profile": str(profile)}, indent=2))
