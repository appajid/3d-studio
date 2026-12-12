# 3D Studio

**3D Studio is an offline-first desktop app for designing parts and preparing them for 3D printing.** Start with a shape or sketch, set exact dimensions, and save an editable project. Inspect the finished part, then review sliced layers and export G-code locally when you’re ready.

[Download the Apple Silicon prerelease](https://github.com/appajid/3d-studio/releases/tag/v0.7.7-rc1) · [Install guide](docs/install.md) · [User guide](docs/user-guide.md) · [Report an issue](https://github.com/appajid/3d-studio/issues/new)

![Design workspace showing a practice box, the guided lesson and exact dimension controls](docs/screenshots/design-workspace.png)

## Model and edit

Build with shape presets, face-aligned sketches and freehand profiles. Extrude, revolve, sweep and loft profiles, or combine parts with editable Boolean groups. Save reusable components in Assets and place linked copies in linear or circular patterns. Import and export models through the format menus, including STL, 3MF and OBJ.

## Inspect before exporting

Check dimensions, section views, volume and material-based mass estimates. The guided lessons walk through creating, measuring, saving and reopening a model, then exporting and reimporting an STL.

![Solid inspection showing a cutaway, the center of mass and the measured volume](docs/screenshots/solid-inspection.png)

## Preview print layers locally

Check plate fit in **Prepare**, then inspect sliced toolpaths and estimates in **Print Setup**. The Apple Silicon beta was tested with an offline Bambu Lab P1S workflow using OrcaSlicer 2.5.3. Install the slicer separately to generate a preview and export G-code.

![Offline Bambu Lab P1S toolpath preview showing the first of 130 layers](docs/screenshots/p1s-layer-preview.png)

## Availability

The first downloadable build is **v0.7.7-rc1 for Apple Silicon Macs**. Fresh-account launch and the guided VoiceOver workflow passed on a Mac mini running macOS 27.0.1. This is an ad hoc signed prerelease, so macOS may block a downloaded copy. See the [release notes](docs/release-notes.md) for the tested scope.

## Run from source

With Node.js 22.12 or newer, run:

```sh
npm ci
npm test
npm start
```

See the [user guide](docs/user-guide.md) for packaging and optional slicer setup. The project is distributed under the [MIT License](LICENSE).
