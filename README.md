# 3D Studio

**Design, slice and print in one desktop app.** 3D Studio keeps the entire workflow in one editable project, across three studios:

- **Design Studio**: build a model from shapes, sketches and imported files.
- **AI Studio**: start from a ready-made design and adjust its sizes, or describe a part in your own words, with a photo or sketch if you like. The AI suggests a draft made of ordinary editable shapes, and nothing joins your project until you accept it.
- **Print Studio**: arrange, check, slice, preview and see what the print costs to make.

**See it for real** shows a design in a drawing room, on a desk, in a kitchen, on a wall, outdoors or in your own photo, with everyday things for size. Place a phone, watch, earbuds or keys on it to see it in use, watch it go together step by step, or look at each part on its own. It works offline and never changes the design.

Choose **Beginner**, **Intermediate** or **Advanced** at the top of the window. The level changes how much is shown, never your project. Unsaved work is copied automatically and offered back after a crash.

Printing sets itself up the first time you open Print Studio with a printer chosen: 3D Studio downloads the verified OrcaSlicer 2.5.3 (Mac, Windows and Linux) and its printer settings, about 200 to 365 MB, and checks every file. After that, everything works offline except the AI. Resin printers and the Prusa MMU3 and XL also need the official PrusaSlicer 2.9.7, on Mac or Windows.

The AI is optional and uses your own key for Google Gemini, OpenRouter, OpenAI, Anthropic or a compatible service, including one running on your computer. Your description, any photo you add and, when you ask for changes, the selected design go to that service.

[Download the cross-platform prerelease](https://github.com/appajid/3d-studio/releases/tag/v0.7.7-rc1) · [Download the Windows P1S fix](https://github.com/appajid/3d-studio/releases/tag/v0.7.7-rc1-windows-fix) · [Install and test guide](https://github.com/appajid/3d-studio/releases/download/v0.7.7-rc1/INSTALL-AND-TEST.md) · [User guide](docs/user-guide.md) · [Report an issue](https://github.com/appajid/3d-studio/issues/new)

![Design workspace showing a practice box, the guided lesson and exact dimension controls](docs/screenshots/design-workspace.png)

## Model and edit

- Start with shape presets or draw directly on a model face using snaps, exact dimensions and freehand tools.
- Extrude profiles, revolve, sweep and loft solids, or use editable Boolean groups to add and cut geometry.
- Save reusable components in Assets and place linked copies in editable linear and circular patterns.
- Exchange geometry through formats including STL, 3MF, OBJ and STEP.

![Full All shapes catalog showing shape presets, letters, numbers, hardware and starter designs](docs/screenshots/all-shapes-catalog.png)

## Inspect before exporting

Check dimensions, section views, volume and material-based mass estimates. The guided lessons walk through creating, measuring, saving and reopening a model, then exporting and reimporting an STL.

![Solid inspection showing a cutaway, the center of mass and the measured volume](docs/screenshots/solid-inspection.png)

## Print Studio: prepare, slice and preview locally

- Fit, orient and arrange models on the build plate. Inspect mesh problems, preview repairs and check overhangs before slicing.
- Choose printer and material profiles, then set layer detail, walls, infill and supports. Keep multiple build plates and their settings in one project.
- Review individual toolpath layers, estimated print time and filament use, then save the reviewed G-code locally.

For the verified Bambu Lab P1S workflow, install OrcaSlicer 2.5.3 once. 3D Studio runs its engine in the background. Printer setup, slicing, preview and export all happen inside 3D Studio.

![Offline Bambu Lab P1S toolpath preview showing the first of 130 layers](docs/screenshots/p1s-layer-preview.png)

## Availability

**v0.7.7-rc1** includes builds for **Apple Silicon Macs, Intel Macs, Windows x64, and Linux x64**. Fresh-account launch, guided VoiceOver, and the offline P1S workflow passed on Apple Silicon. Launch, save, reopen, and offline P1S export also passed on Intel macOS and Ubuntu x64 with the documented runtime setup. For Windows x64, those checks passed on the [Windows P1S fix](https://github.com/appajid/3d-studio/releases/tag/v0.7.7-rc1-windows-fix). The macOS bundles are ad hoc signed and the Windows executable is unsigned. See the [GitHub release](https://github.com/appajid/3d-studio/releases/tag/v0.7.7-rc1) for platform-specific verification and downloads.

## Run from source

With Node.js 22.12 or newer, run:

```sh
npm ci
npm test
npm start
```

See the [user guide](docs/user-guide.md) for packaging and optional slicer setup. The project is distributed under the [MIT License](LICENSE).
