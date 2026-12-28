**Design it, check it and print it in one app.** This prerelease adds seven resin printers and more help for resin printing. It is for testing: please keep copies of important projects.

### New since v0.8.0-rc1

- **Seven more resin printers**: ELEGOO Mars 4, Mars 4 DLP, Mars 4 Max, Mars 5 and Saturn 4, and Anycubic Photon Mono SE and Photon Mono X. That makes ten, with the Prusa SL1 and SL1S SPEED and the original Photon Mono.
- **Use your own resin**: from the Intermediate level, enter the exposure times from your resin bottle. The project remembers them.
- **Mid-air check**: after slicing a resin print, the app finds parts that start with nothing under them, shows where they are and suggests what to change.
- **New user guide**, with fresh pictures of all three studios.

**The seven new resin printers have not been tried on real machines.** Their files were checked with separate software only. Start with a small test print and stay nearby.

### Downloads

| Computer | File |
| --- | --- |
| Mac with Apple Silicon (M1 or newer) | `3D-Studio-v0.9.0-rc1-macOS-arm64.zip` |
| Mac with Intel | `3D-Studio-v0.9.0-rc1-macOS-x64.zip` |
| Windows, 64-bit | `3D-Studio-v0.9.0-rc1-Windows-x64.zip` |
| Linux, 64-bit | `3D-Studio-v0.9.0-rc1-Linux-x64.tar.gz` |

Your computer will warn you the first time, because the apps are not signed with a paid developer certificate. `INSTALL.md` below shows how to open them. `SHA256SUMS.txt` lets you check a download.

### What was checked

Each app here was opened on its own kind of computer (macOS 15 on Apple Silicon and Intel, Windows Server 2025, Ubuntu 24.04) and used from start to finish: a two-part design, assembly view, save and reopen, first-time printing setup, slicing for the Bambu Lab P1S and saving the print file.

The resin features were checked separately, by making files for all ten resin printers with PrusaSlicer 2.9.7 and reading those for the seven new printers back with [UVtools](https://github.com/sn4k3/UVtools).

Not checked in this build: resin slicing inside the Mac and Windows apps, sending jobs to real printers, a physical print, and separate-part designs from a live AI service. Please check the first print closely.

### Known limits

- Resin printers, the Prusa MK4S MMU3 and the Prusa XL need the official PrusaSlicer 2.9.7, on Mac or Windows. They are not available on Linux.
- ELEGOO Ultra models, the Photon Mono X 6K and newer Anycubic resin printers use other file types and are not supported.
- Bambu Lab P3C and H3C need Bambu Studio 2.9.2 on an Apple Silicon Mac.
- Ubuntu needs a few extra packages, listed in `INSTALL.md`.

[User guide](https://github.com/appajid/3d-studio/blob/v0.9.0-rc1/docs/user-guide.md) · [Report a problem](https://github.com/appajid/3d-studio/issues/new)
