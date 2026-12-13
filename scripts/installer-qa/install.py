"""Create installer QA artifacts and exercise the real OS installation path."""
from hashlib import file_digest
from pathlib import Path
from struct import unpack_from
from zipfile import ZipFile
from urllib.request import Request, urlopen
import json
import os
import platform
import shutil
import subprocess
import sys

root = Path(os.environ["ACCEPTANCE_DIR"]).resolve()
config_path = root / "config.json"
config = json.loads(config_path.read_text(encoding="utf-8"))
binary = Path(config["binary"])
evidence = root / "evidence"
packages = root / "installer"
packages.mkdir()
recipe = Path(__file__).resolve().parent
log = (evidence / "install.log").open("w", encoding="utf-8", buffering=1)


def run(*args, check=True):
    result = subprocess.run([str(arg) for arg in args], stdout=log,
        stderr=subprocess.STDOUT, check=check)
    return result.returncode


def add_notices(directory):
    target = directory / "third-party"
    target.mkdir()
    licenses = recipe.parents[1] / "licenses"
    for filename in ("dabblecad-2.0.0.txt", "dabblecad-2.0.0.NOTICE",
            "occt-d2abb6d-LGPL-EXCEPTION.txt", "SOURCE-REFERENCES.md"):
        shutil.copyfile(licenses / filename, target / filename)


def certificate_table(executable):
    with executable.open("rb") as stream:
        stream.seek(0x3c)
        offset, = unpack_from("<I", stream.read(4))
        stream.seek(offset)
        assert stream.read(4) == b"PE\0\0"
        stream.seek(offset + 24)
        magic, = unpack_from("<H", stream.read(2))
        assert magic in (0x10b, 0x20b)
        stream.seek(offset + 24 + (112 if magic == 0x20b else 96) + 8 * 4)
        address, size = unpack_from("<II", stream.read(8))
        return bool(address and size)


if sys.platform == "darwin":
    machine = platform.machine()
    electron = f"electron-v44.9.2-darwin-{machine}.zip"
    expected = {
        "arm64": "f333fa20926d265812c0caaefb7398c02bc8658fdb5b252c6aeb9465b67407b1",
        "x86_64": "3bf52b96b094e3778e85ee98ad91a01c07b6daec5b0e4c65cca6d25887350557",
    }[machine]
    if machine == "x86_64":
        electron = "electron-v44.9.2-darwin-x64.zip"
    downloaded = root / electron
    with urlopen(Request(f"https://github.com/electron/electron/releases/download/v44.9.2/{electron}",
            headers={"User-Agent": "3D Studio installer QA"}), timeout=120) as stream:
        with downloaded.open("wb") as output:
            shutil.copyfileobj(stream, output)
    with downloaded.open("rb") as stream:
        assert file_digest(stream, "sha256").hexdigest() == expected
    payload = binary.parents[3]
    with ZipFile(downloaded) as upstream:
        (payload / "Electron-LICENSE.txt").write_bytes(upstream.read("LICENSE"))
        (payload / "Chromium-LICENSES.html").write_bytes(upstream.read("LICENSES.chromium.html"))
    add_notices(payload)
    destination = Path("/Applications/3D Studio")
    package = packages / f"3D-Studio-0.7.7-macOS-{machine}-unsigned.pkg"
    run("pkgbuild", "--root", payload, "--identifier", "org.threedstudio.installer.qa",
        "--version", "0.7.7", "--install-location", destination, package)
    run("pkgutil", "--check-signature", package, check=False)
    run("sudo", "installer", "-pkg", package, "-target", "/")
    installed = destination / "3D Studio.app/Contents/MacOS/3D Studio"
    run("codesign", "--verify", "--deep", "--strict", installed.parents[2])
    run("codesign", "-dv", installed.parents[2])
    run("spctl", "--assess", "--type", "execute", "--verbose=4", installed.parents[2], check=False)
    assert (destination / "Electron-LICENSE.txt").stat().st_size
    assert (destination / "Chromium-LICENSES.html").stat().st_size
    assert (destination / "third-party/dabblecad-2.0.0.NOTICE").stat().st_size
elif sys.platform == "win32":
    inno = Path(os.environ["ProgramFiles(x86)"]) / "Inno Setup 6/ISCC.exe"
    if not inno.is_file():
        run("choco", "install", "innosetup", "--yes", "--no-progress")
    add_notices(binary.parent)
    run(inno, f"/DSourceDir={binary.parent}", f"/DOutputDir={packages}", recipe / "setup.iss")
    package = packages / "3D-Studio-0.7.7-Windows-x64-unsigned-setup.exe"
    run(package, "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/SP-")
    installed = Path(os.environ["LOCALAPPDATA"]) / "Programs/3D Studio/3D Studio.exe"
    for executable in (package, installed):
        has_certificate = certificate_table(executable)
        log.write(f"{executable.name} Authenticode certificate table present: {has_certificate}\n")
        assert not has_certificate, executable
    assert (installed.parent / "third-party/dabblecad-2.0.0.NOTICE").stat().st_size
    assert (installed.parent / "LICENSE").stat().st_size
    assert (installed.parent / "LICENSES.chromium.html").stat().st_size
else:
    payload = root / "deb-root"
    payload.mkdir()
    target = payload / "opt/three-d-studio"
    target.parent.mkdir()
    shutil.copytree(binary.parent, target, symlinks=True)
    add_notices(target)
    for item in [target, *target.rglob("*")]:
        if not item.is_symlink():
            mode = item.stat().st_mode
            item.chmod(0o755 if item.is_dir() or mode & 0o111 else 0o644)
    (target / "chrome-sandbox").chmod(0o4755)
    control = payload / "DEBIAN"
    control.mkdir()
    (control / "control").write_text(
        "Package: three-d-studio\nVersion: 0.7.7~qa1\nArchitecture: amd64\n"
        "Maintainer: 3D Studio contributors\nSection: graphics\nPriority: optional\n"
        "Depends: libgtk-3-0t64, libnss3, libgbm1, libasound2t64\n"
        "Description: 3D Studio desktop Design and Print Setup\n")
    apps = payload / "usr/share/applications"
    apps.mkdir(parents=True)
    (apps / "three-d-studio.desktop").write_text(
        "[Desktop Entry]\nType=Application\nName=3D Studio\nExec=/opt/three-d-studio/three-d-studio\nCategories=Graphics;\n")
    package = packages / "3D-Studio-0.7.7-Ubuntu-amd64-unsigned.deb"
    run("dpkg-deb", "--root-owner-group", "--build", payload, package)
    run("sudo", "dpkg", "--install", package)
    run("dpkg-query", "-W", "three-d-studio")
    installed = Path("/opt/three-d-studio/three-d-studio")
    sandbox = installed.parent / "chrome-sandbox"
    assert sandbox.stat().st_uid == 0 and sandbox.stat().st_mode & 0o7777 == 0o4755
    assert (installed.parent / "LICENSE").stat().st_size
    assert (installed.parent / "LICENSES.chromium.html").stat().st_size

def digest(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


assert installed.is_file()
assert digest(installed) == digest(binary), "Installed executable must match the previously tested archive."
info = {"installer": package.name, "installerSha256": digest(package),
    "installedExecutableSha256": digest(installed), "installedExecutable": str(installed),
    "scope":"Unsigned installer QA on a disposable native runner"}
(evidence / "installer.json").write_text(json.dumps(info, indent=2) + "\n")
print(json.dumps(info, indent=2))
config["binary"] = str(installed)
config["expectedArch"] = "arm64" if platform.machine() == "arm64" else "x64"
config_path.write_text(json.dumps(config, indent=2) + "\n")
