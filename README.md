# 3D Studio

**Design, inspect, prepare, slice and preview prints in one desktop app.** 3D Studio brings the entire workflow into one editable project. Move from **Design** to **Prepare** and **Print Setup** without switching apps or exporting a model just to load it into a separate slicer.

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

## Prepare, slice and preview locally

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
