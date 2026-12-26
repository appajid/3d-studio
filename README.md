# 3D Studio

**Design, slice and print in one desktop app.** 3D Studio keeps the entire workflow in one editable project, across three studios:

- **Design Studio**: build a model from shapes, sketches and imported files.
- **AI Studio**: start from a ready-made design and adjust its sizes, or describe a part in your own words, with a photo or sketch if you like. The AI suggests a draft made of ordinary editable shapes, and nothing joins your project until you accept it.
- **Print Studio**: arrange, check, slice, preview and see what the print costs to make.

**See it for real** shows a design in a drawing room, on a desk, in a kitchen, on a wall, outdoors or in your own photo, with everyday things for size. Place a phone, watch, earbuds or keys on it to see it in use, watch it go together step by step, or look at each part on its own. It works offline and never changes the design.

Choose **Beginner**, **Intermediate** or **Advanced** at the top of the window. The level changes how much is shown, never your project. Unsaved work is copied automatically and offered back after a crash.

Printing sets itself up the first time you open Print Studio with a printer chosen: 3D Studio downloads the verified OrcaSlicer 2.5.3 (Mac, Windows and Linux) and its printer settings, about 200 to 365 MB, and checks every file. After that, everything works offline except the AI. Resin printers and the Prusa MMU3 and XL also need the official PrusaSlicer 2.9.7, on Mac or Windows.

The AI is optional and uses your own key for Google Gemini, OpenRouter, OpenAI, Anthropic or a compatible service, including one running on your computer. Your description, any photo you add and, when you ask for changes, the selected design go to that service.

[Download v0.8.0-rc1 for Mac, Windows and Linux](https://github.com/appajid/3d-studio/releases/tag/v0.8.0-rc1) · [How to install](docs/install.md) · [User guide](docs/user-guide.md) · [Report an issue](https://github.com/appajid/3d-studio/issues/new)

![Design Studio showing a box and its lid on the build plate, with the size and color controls](docs/screenshots/design-workspace.png)

![AI Studio showing the ready-made designs, a box with a lid and its size sliders](docs/screenshots/ai-studio.png)

![See it for real showing the lidded box on a drawing room table beside a mug and books](docs/screenshots/see-it-for-real.png)

## Model and edit

- Start with shape presets or draw directly on a model face using snaps, exact dimensions and freehand tools.
- Extrude profiles, revolve, sweep and loft solids, or use editable Boolean groups to add and cut geometry.
- Save reusable components in Assets and place linked copies in editable linear and circular patterns.
- Exchange geometry through formats including STL, 3MF, OBJ and STEP.

![Design Studio at the Intermediate level with the All shapes catalog open](docs/screenshots/all-shapes-catalog.png)

## Inspect before exporting

Check dimensions, section views, volume and material-based mass estimates. The guided lessons walk through creating, measuring, saving and reopening a model, then exporting and reimporting an STL.

![Solid inspection showing a cutaway box, its center of mass and the measured volume](docs/screenshots/solid-inspection.png)

## Print Studio: prepare, slice and preview locally

- Fit, orient and arrange models on the build plate. Inspect mesh problems, preview repairs and check overhangs before slicing.
- Choose printer and material profiles, then set layer detail, walls, infill and supports. Keep multiple build plates and their settings in one project.
- Review individual toolpath layers, estimated print time and filament use, then save the reviewed G-code locally.

For the verified Bambu Lab P1S workflow, 3D Studio downloads OrcaSlicer 2.5.3 once and runs its engine in the background. Printer setup, slicing, preview and export all happen inside 3D Studio.

![Print Studio showing the first of 200 layers for a Bambu Lab P1S, with the time, filament and an example cost](docs/screenshots/p1s-layer-preview.png)

## Availability

**v0.8.0-rc1** is a prerelease for **Apple Silicon Macs, Intel Macs, Windows x64 and Linux x64**. Every build must pass an automatic check on its own kind of computer before it is published: first launch, a two-part design, save and reopen, first-time printing setup, and Bambu Lab P1S slicing and export. The Mac apps are ad hoc signed and the Windows app is unsigned, so your computer will warn you the first time. See the [release page](https://github.com/appajid/3d-studio/releases/tag/v0.8.0-rc1) for downloads and known limits.

## Run from source

With Node.js 22.12 or newer, run:

```sh
npm ci
npm test
npm start
```

See the [user guide](docs/user-guide.md) for packaging and optional slicer setup. The project is distributed under the [MIT License](LICENSE).
