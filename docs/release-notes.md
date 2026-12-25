**Design it, check it and print it in one app.** This prerelease adds AI Studio, a simpler way in for beginners, and printing that sets itself up. It is for testing: please keep copies of important projects.

### New since v0.7.7-rc1

- **Three studios**: Design Studio, AI Studio and Print Studio work on the same project.
- **Three levels**: Beginner uses plain words and fewer tools, Intermediate adds exact control, and Advanced shows everything. Switch at any time.
- **AI Studio**: pick a ready-made design and adjust its sizes, or describe a part in your own words. Designs can come as separate parts that fit together. Describing a part is optional, needs the internet and uses your own key. Google Gemini and OpenRouter have free options.
- **See it for real**: view a design in a drawing room, on a desk, in a kitchen, on a wall, outdoors or in your own photo. Watch it go together, or look at each part alone.
- **Cost estimate**: material, electricity, machine time and design time, with prices saved in the project if you want.
- **Printing sets itself up**: the app downloads OrcaSlicer 2.5.3 and its printer settings once (about 200 MB, or 365 MB on a Mac), checks every file, and carries on by itself if the connection drops.
- **Crash recovery**: unsaved work is copied automatically and offered back.
- The Windows printing fix from v0.7.7-rc1-windows-fix is included.

### Downloads

| Computer | File |
| --- | --- |
| Mac with Apple Silicon (M1 or newer) | `3D-Studio-v0.8.0-rc1-macOS-arm64.zip` |
| Mac with Intel | `3D-Studio-v0.8.0-rc1-macOS-x64.zip` |
| Windows, 64-bit | `3D-Studio-v0.8.0-rc1-Windows-x64.zip` |
| Linux, 64-bit | `3D-Studio-v0.8.0-rc1-Linux-x64.tar.gz` |

Your computer will warn you the first time, because the apps are not signed with a paid developer certificate. `INSTALL.md` below shows how to open them. `SHA256SUMS.txt` lets you check a download.

### What was checked

Each app here was opened on its own kind of computer (macOS 15 on Apple Silicon and Intel, Windows Server 2025, Ubuntu 24.04) and used from start to finish: a two-part design, assembly view, save and reopen, first-time printing setup, slicing for the Bambu Lab P1S and saving the print file.

Not checked in this build: sending jobs to real printers, a physical print, and separate-part designs from a live AI service. Please check the first print closely.

### Known limits

- Resin printers, the Prusa MK4S MMU3 and the Prusa XL need the official PrusaSlicer 2.9.7, on Mac or Windows. They are not available on Linux.
- Bambu Lab P3C and H3C need Bambu Studio 2.9.2 on an Apple Silicon Mac.
- Ubuntu needs a few extra packages, listed in `INSTALL.md`.

[User guide](https://github.com/appajid/3d-studio/blob/v0.8.0-rc1/docs/user-guide.md) · [Report a problem](https://github.com/appajid/3d-studio/issues/new)
