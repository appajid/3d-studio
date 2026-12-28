# 3D Studio user guide

3D Studio takes an idea from a first shape to a file your printer can use. It has three studios, chosen at the top of the window, and all three work on the same project:

- **Design Studio**: build a model from shapes, sketches and imported files.
- **AI Studio**: start from a ready-made design, or describe a part in your own words.
- **Print Studio**: arrange the model, prepare it for your printer, check it layer by layer and see what it costs to make.

New here? Read [Choose your level](#choose-your-level) and [Your first print](#your-first-print), and leave the rest until you need it. To install the app, see [How to install](install.md).

**On this page:** [Levels](#choose-your-level) · [First print](#your-first-print) · [Saving and recovery](#save-your-work-and-get-it-back) · [AI Studio](#use-ai-studio) · [See it for real](#see-it-for-real) · [Design Studio](#use-design-studio) · [Import and export](#exchange-models-with-3mf) · [Arrange](#arrange-and-check-a-model) · [Slice and print](#slice-and-review-a-print) · [Cost](#see-what-it-costs) · [Printing over your network](#print-directly-from-3d-studio) · [Resin](#slice-and-review-a-resin-print) · [Printing setup](#how-printing-sets-itself-up)

## Choose your level

The first time it opens, 3D Studio asks how much you would like to see. You can change your answer at any time in the list at the top of the window. The level changes what is shown, never your project.

![Welcome window with a card for each level: Beginner, Intermediate and Advanced](screenshots/welcome-levels.png)

| | Beginner | Intermediate adds | Advanced adds |
| --- | --- | --- | --- |
| **Design Studio** | Shapes and starter designs, size, position and rotation, colors, holes, joining shapes, Round the edges, Lay flat, Ruler, Point and describe, See it for real | Hardware and Generators, Sketch, Freehand, Revolve, Inspect, Wall thickness, Align, Bundle, Divide, Intersect, patterns, mirror, Pack parts, hide and lock, workplanes on faces | Sweep, Loft, Sculpt, shells and lattices, mesh editing, Clearance, Thickness map, Exploded view, Turntable, Animation |
| **AI Studio** | Ready-made designs, size sliders, describing a part | Exact sizes, choice of AI model, list of shapes used | Edit every step |
| **Print Studio** | Printer, material and six plain questions | Custom values, core slicing controls, calibration prints, custom printers, toolpath filters, Combine solids, overhang check | Bridge speed and flow, the full list of slicer settings |
| **Cost** | Material | Electricity, printer wear, failed prints, your time, design time, copies | Other costs, profit, tax |
| **Files** | Import STL, 3MF, OBJ, STEP, SVG, PNG and JPG. Export STL, 3MF and a preview picture | Every import and export format | |

If this guide mentions a button you cannot see, choose a higher level. Some buttons also have plainer names in Beginner:

| Beginner | Intermediate and Advanced |
| --- | --- |
| Join together | Add |
| Round the edges | Edge treatment |
| Lay flat | Lay flat by face |
| Use this shape as | Shape role |
| 2. Print | 2. Slice and print |
| Prepare my print | Generate layer preview |
| Save print file | Export G-code |
| Get ready to print over Wi-Fi | Prepare connected print package |

The rest of this guide uses the Intermediate and Advanced names.

## Your first print

This makes a small box with a lid. The button names are the ones Beginner shows.

1. Open **AI Studio** and choose **Box with a lid**. It works without internet or a key.
2. Move the sliders to set the sizes, then choose **Add to my project**. The box and lid are placed side by side, ready to print.
3. Choose **Save** and pick a folder you can find again.
4. Open **Print Studio**. In **1. Arrange**, check that everything is within the build space.
5. Choose **2. Print**, then pick your **Printer** and **Material**. The first time, 3D Studio downloads its printing engine. See [How printing sets itself up](#how-printing-sets-itself-up).
6. Choose **Prepare my print**. Drag the layer slider to see how the print is built, and check the time, filament and cost.
7. Choose **Save print file** and copy the file to your printer's memory card or USB stick. The file only suits the printer you chose.

To build your own shape instead, open **Guided lessons** in Design Studio. The lessons cover making a first model and measuring a solid, and from Intermediate, designing a mounting plate.

## Save your work and get it back

**Save** writes one `.3dstudio` file that holds the whole project: the design, the build plates, the print settings and any prices you choose to keep. The **⋯** button beside it saves a copy.

While you work, 3D Studio also keeps a separate automatic copy of unsaved changes. If the app or computer stops before you save, the next start asks **Restore your unsaved work?** Choose **Restore my work** to carry on, then save. **Delete the copy** removes the automatic copy only. Your own saved file is not changed either way.

## Use AI Studio

![AI Studio showing the ready-made designs, a box with a lid and its size sliders](screenshots/ai-studio.png)

### Start from a ready-made design

Choose **Headphone hook**, **Box with a lid**, **Storage box**, **Shelf bracket**, **Phone stand** or **Name sign**. These work offline and need no key. Set the sizes with the sliders, or type exact values from Intermediate. The draft stays out of your project until you choose **Add to my project**, and **Start again** clears it.

A design made of separate parts is shown put together, then placed side by side for printing. A warning appears if a part is too big for the build plate or if two parts overlap.

### Describe a part in your own words

This part is optional. It needs the internet and a key from an AI service. A key is like a password that lets 3D Studio use that service for you.

1. Under **Or describe it to an AI**, choose a service. **Google Gemini** and **OpenRouter free models** have a free daily limit. **Use another AI with my own key** adds OpenAI, Claude (Anthropic), and any service that follows the OpenAI chat format, including Ollama and LM Studio on your own computer.
2. Choose the button that opens the service's website, create a key there and copy it.
3. Paste the key and choose **Check and connect**.
4. Describe what you want, for example "A hook for my headphones that screws under my desk". You can add a PNG or JPG photo or sketch. Choose **Design it**.
5. Adjust the sizes, or say what should change and choose **Change it**. **Earlier versions** takes you back.
6. Choose **Add to my project** when you are happy with it.

To change a saved AI Studio design later, select it in Design Studio and choose **Change with AI**.

**What is sent:** your words, any photo you add and, when you ask for a change, the current design go to the service you chose. The location and camera details stored in a photo are removed first. Free plans may keep or use what you send, and the app shows a note for each service. Nothing else in your project is sent.

**Your key** is protected by your computer's password store and is only sent to the service you chose. If the computer has no password store, the key is forgotten when the app closes. Remove a key under **AI services and keys**.

AI can make mistakes. Check sizes and strength before you print or rely on a part.

## See it for real

Choose **See it for real** in Design Studio or AI Studio to look at a design at its real size. It works offline and never changes the design.

![See it for real showing the lidded box on a drawing room table beside a mug and books](screenshots/see-it-for-real.png)

- **In real life** puts the design in a drawing room, on a desk, in a kitchen, on a wall or outdoors, with everyday things for size. Turn it, or try another colour and finish. Under **Show it in use**, pick a phone, watch, earbuds or keys, then click where it goes on the design.
- **My own photo** places the design in a PNG or JPG picture of your own. Scroll to match the size and drag to match the angle. The size is only by eye, and the photo stays on your computer.
- **Put together** shows the parts being added one at a time, from the bottom up. Check the order against how your parts really fit.
- **Part by part** spreads the parts out and shows each one with its size.

**Save this picture** saves the current view as a PNG.

## Use Design Studio

![Design Studio showing a box and its lid on the build plate, with the size and color controls](screenshots/design-workspace.png)

1. Choose **Design Studio** at the top of the window.
2. Search the shape library and choose a box, sphere, cylinder, cone, wedge, polygonal prism or tube. To work with existing geometry, choose a format from the **Import** dropdown. STL is interpreted in millimetres and its original bytes stay in the project archive. 3MF coordinates and placement are converted from the file’s declared units. OBJ and PLY coordinates are read as millimetres with Z up. GLB and glTF 2.0 use metres with Y up and are converted on import.
3. Select an object on the plate or in the object list. Use Properties to enter its exact local size, world position and rotation. Enter or leave a field to commit it. Enable **Keep proportions** to scale the other two dimensions with the one you edit.
4. Use **Move by an exact distance** to apply a signed X, Y and Z offset in one edit. Use **Center on plate** or **Drop onto plate** for quick placement. **Duplicate object** places a copy on a clear side within the active build space and shares the original mesh asset when applicable. The copy has independent dimensions, position, and rotation.
5. Save the editable project as a `.3dstudio` file. Choose a format from the **Export** dropdown. **STL** writes binary STL. **3MF** writes a millimetre-based geometry package with the objects separated, named and placed as shown on the plate. When you want to check a design for printing, choose **Open in Print Studio**.

The viewport supports drag to orbit, right-drag to pan, scroll to zoom, and Top, Front and Fit views. With viewport focus, arrows orbit, + and − zoom, and Home fits. Use Cmd/Ctrl+D to duplicate, Cmd/Ctrl+Z to undo, Cmd/Ctrl+Shift+Z to redo, Cmd/Ctrl+O to open and Cmd/Ctrl+S to save.

### Browse the shape catalog

Choose a category in Design Studio or enter a name in **Search shapes**. The catalog includes Basic shapes, More shapes, Symbols & flat shapes, Letters & numbers, Starter designs, Hardware and Generators. Use the ready-made hole presets in an editable group to cut space from another solid. Choose **Model text** in Properties to edit a text or glyph tile.

The starter assemblies are editable groups. Select a member in Properties to adjust the original component. From Intermediate, the Hardware and Generators categories are also shown. Generators includes standoffs, fluted knobs, honeycomb panels, cable clips and countersunk or counterbored screw-hole cutters.

### Reuse a starter design

In Design Studio, choose **Starter designs** or **Hardware** under Shape category. Search matches every category. Pick a part, enter its dimensions, and choose **Add to design**. Reopen its original dimensions with **Edit part parameters** in Properties. Copies keep independent settings when edited.

The enclosure lets you set its outside size, wall and floor thickness. Select it and use **Add matching lid** to populate the lid with the current width, length and wall dimensions. Choose its clearance per side. Matching lid dimensions start from that enclosure at insertion. Use the mounting bracket to set the leg widths, mounting-hole diameter and thickness. Hardware generators also include a bin, gear, rack, pulley and threaded rod.

### Make a matching bolt and nut

*Shown in Intermediate and Advanced.*

Choose **Threaded bolt** or **Threaded nut** in **Generators**. Set the major diameter, thread depth and pitch. On a bolt, set its threaded length and head size. On a nut, set the height, width across flats and radial clearance. The same thread settings on both parts produce a matched custom profile.

Select a bolt and choose **Add matching nut** in Properties to copy its thread settings into a new nut. Each part remains editable. Radial clearance is the space on each side of the bolt, so 0.25 mm adds 0.50 mm to the bore’s diameter. A nut created from a mirrored bolt inherits the mirror. The preset uses a custom thread profile, and physical fit is a separate check.

### Make a wall hook or snap clip

*Shown in Intermediate and Advanced.*

Choose **Wall Hook** in **Generators** to set the opening, wall thickness, tip rise and mounting plate dimensions. Use one to three through-holes or set the diameter to zero for a solid mounting plate. Choose **Snap Clip** to set the arm thickness and length, the latch and lead-in, and the mounting block. Set the mounting block length to zero for a flat base. Select **Edit part parameters** after placing either part to change its dimensions.

### Make a three-piece hinge

*Shown in Intermediate and Advanced.*

Choose **Hinge** in **Generators**. Set the leaf extension and thickness, the length along the pin, the number of alternating knuckles, the pin diameter, and the radial and axial gaps. **Add to design** places two leaves and a headed pin separately on the workplane. One Undo removes the inserted set.

Each piece has its own **Edit part parameters** action. When changing dimensions shared by the two leaves, such as the length along the pin or knuckle count, apply the matching values to both leaves.

### Make modular grid storage

*Shown in Intermediate and Advanced.*

Choose **Grid Bin** in **Generators** to make a bin up to six rows by six columns, with a single storage cavity and a tapered foot under each cell. Set its height in 7 mm units, wall thickness and floor thickness above the feet. Earlier single-cell projects open with a 1 × 1 footprint. Choose **Grid Base Plate** to make a matching plate with up to six rows and six columns. The sockets are spaced 42 mm apart, and their clearance is adjustable per side.

Enable **Stacking lip** to add 4 mm of height and seat another Grid Bin with the same footprint. Enable **Magnet recesses (6 × 2 mm)** to put four 6.4 mm diameter, 2.2 mm deep blind pockets under each cell. Both options start off.

Place the bin and base separately on the workplane for export. Select **Edit part parameters** to revise either part after reopening the project.

### Chamfer or round edges

Select a box, round cylinder or round tube and choose **Edge treatment** in Properties. Choose **Chamfer** for a straight bevel or **Fillet** for a round edge. For a box, choose the edge direction and pick one or more of the four parallel edges. For a cylinder or tube, choose the top or bottom outer rim. A tube also supports inner rims at either end of the bore.

Enter the chamfer setback or fillet radius. The preview highlights the selected edges, and the editor checks that there is enough material around them. A native project preserves the treatment as an editable setting. Choose **Remove treatment** in the same editor to restore the original edges. STL and 3MF export the treated part.

### Loft between sections

*Shown in Advanced.*

Choose **Loft** above the Design viewport. Set the shape, size and X/Y offsets for each parallel section, and give the upper sections their own heights. Circle and rectangle profiles can be mixed within a single loft. Use **Insert section** to add up to eight sections. Wall thickness is applied as a horizontal inset at each section. Set it to zero to fill the loft.

Choose **Edit loft** in Properties to change the original sections as one undoable edit. The native project saves the editable sections. STL and 3MF export the resulting shape.

### Sweep a profile

*Shown in Advanced.*

Choose **Sweep** above the viewport. Start with a straight or elbow path, then insert or edit the path points using exact X and Y coordinates. Choose a circular or rectangular cross-section. Set a wall thickness for a tube or duct, or use zero for a solid. Rounded corners use the bend radius listed in the editor.

Choose **Edit sweep** in Properties to change the underlying path, cross-section or wall. The workplane position is preserved relative to the path coordinates. Native projects save the editable sweep, and STL and 3MF export the resulting model.

### Revolve a profile

*Shown in Intermediate and Advanced.*

Choose **Revolve** above the viewport and use the side-profile preview to edit the radius and height of each point. Start with a solid or bushing profile. A profile with an edge on the axis produces a filled centre. Leaving a gap from the axis produces a bore.

Set the sweep angle from 5° to 360°. A partial turn includes flat end faces. Choose **Edit revolved profile** in Properties to change the source and keep the axis and base in place. The native project preserves the source, and STL and 3MF export the resulting solid.

### Sketch and extrude

*Shown in Intermediate and Advanced.*

Choose **Freehand** to trace a single outline with a mouse, pen, or touch. Draw in one or more strokes, use **Undo stroke** if needed, then choose **Close outline**. Set the extrusion depth and add through cutouts as needed. **Edit sketch and extrusion** reopens the saved outline for point edits or redrawing. Freehand projects use native schema 29.

Choose **Sketch** above the Design viewport. Start from a rectangle, an L-shaped bracket, or a custom polygon. Place polygon points on the grid or enter exact X and Y coordinates. Add circular and rectangular through-cutouts, then set the extrusion depth. The sketch uses the active build-plate or face workplane. The initial footprint is centred on that workplane's origin or the centre of the build plate.

Select the resulting part and choose **Edit sketch and extrusion** in Properties to change its source outline, cutouts or depth. Profile edits keep the local origin and base fixed and commit as one undoable edit. The native project uses schema 17 for extrusions. STL and 3MF carry the resulting geometry. A profile supports up to 24 polygon points and 12 cutouts.

### Import SVG artwork

Choose **Import → SVG** in Design Studio. Check the artwork size and separate regions, set a common extrusion depth, and choose **Extrude SVG**. The regions retain their relative placement. Compound-path holes become through cutouts. Use **Edit sketch and extrusion** to change the outline points, cutout points, or depth of an individual region.

Prepare filled paths for import. Convert text and strokes to filled outlines first. The importer uses absolute dimensions and viewBox scaling, with unitless pixels interpreted at 96 pixels per inch. Projects save the resulting editable profiles and cutouts in native schema 30.

### Export selected sketches as SVG

Select sketch extrusions and choose **Export → SVG**. The SVG carries outlines, cutouts, in-plane transforms, and relative spacing in millimetres. Select sketches on parallel workplanes to export them together. On reimport, Design Studio centers the combined layout on the active plate and lets you set the extrusion depth.

### Group solids and holes

Select a shape and set **Shape role** to **Hole** in Properties. Move it through a solid wherever you want the cut. Shift-select the stock and cutters, then choose **Add** in the selection toolbar. A group combines its solids and subtracts its holes. Standalone holes are editing aids and are omitted from model export and slicing.

Use **Group members** in Properties to edit a member’s size, position, rotation or role. Select a subgroup to open it, and use the group path to navigate back. A member edit rebuilds its containing groups in one undoable step. **Ungroup** releases the top-level group’s direct members at their current placement and preserves any subgroups. Each hole cuts within its own group. Groups accept 2 to 32 direct members and can nest up to eight levels. Whole-group resizing keeps proportions. Nested projects use native schema 27.

### Set object and group colors

Select a solid and use **Appearance** in Properties to choose a swatch or enter a six-digit hex color. Select an editable **Add** group and check **Use member colors** to show each member’s color on its exposed faces. Set the group color to change the cut faces, or clear the checkbox to show the full group in one color. Edit a member’s color through **Group members**. **Ungroup** restores the members and their colors.

Native projects preserve these settings through save and reopen. Assign filament channels in Print Studio.

### Adjust transparency

*Shown in Intermediate and Advanced.*

Select one or more solids or editable groups in Design Studio and use **Transparent** or press **T**. The toggle makes opaque objects 35% opaque. If every selected solid is translucent, it restores full opacity. To set an exact value for a single object or group, enter a whole number from 10 to 100 in **Appearance → Opacity (%)**. A multicolor group keeps its member colors under the group-wide opacity setting.

Native projects preserve opacity. Export and slicing continue to use the underlying solid geometry.

### Operate on a selection

Shift-select objects or use **Box select**. The Design viewport toolbar shows the available operations for the selection.

- **Bundle** keeps 2 to 32 selected objects together for selection, movement, rotation, and uniform resizing. The members keep their own geometry and print settings. Select any member or the bundle entry in the object list. **Unbundle** restores independent selection and editing. Use Cmd/Ctrl+B and Cmd/Ctrl+Shift+B for the shortcuts. Unbundle members before using Align, Add, Divide, or Intersect.
- **Align** opens the alignment controls in Properties. Choose a fixed reference from the selection and set the minimum, center, or maximum alignment on each axis.
- **Add** combines 2 to 32 objects, including existing groups, into an editable union group. Solid members add volume and Hole members subtract it. Use **Ungroup** to restore the members.
- **Intersect** keeps the shared volume of two overlapping solids or solid groups as an editable group. Select an operand in **Group members** to move or resize it. The shared volume updates in one undoable step. If both solids touch or separate, the app keeps the last valid edit. **Ungroup** releases both operands with their current placement and dimensions.
- **Divide** keeps the shared volume and each nonempty remainder from two overlapping solids as independently editable mesh objects. Use 3MF to keep the separate objects in one export, or move the parts apart before exporting them together as STL.

Each operation can be undone in one step.

### Edit shape parameters

Use Properties to set a cone’s top width, a polygonal prism’s number of sides, or a tube’s opening. A cone top of 0% makes a point. The tube opening is a percentage of its outside width and depth. Set exact dimensions for any shape, including the wedge. The native project saves these parameters separately from transforms so they remain editable after reopening.

### Place and align shapes

Turn on **Place shapes with a click** and select a shape. **Workplane** places its base on the active build plate. Choose a grid increment or turn snapping off. **Model surface** places the shape at the click and turns its base to meet the face. The orange ring marks the placement point. Press Esc or choose **Cancel placement** to leave placement mode without adding the shape.

To align an object, select it and open **Align to object** in Properties. Choose a **Fixed reference** and match the minimum, center or maximum along any of the build plate’s X, Y and Z axes. Leave other axes unchanged. The command moves only the selected object in one undoable edit. Open **1. Arrange** in Print Studio to verify the fit of the result.

### Lay a model flat by face

Select one solid in Design Studio and choose **Lay flat by face** above the viewport. Orbit if needed, then click the face you want against the build plate. The tool preserves the model’s X and Y position and rotates it until the picked face rests at Z = 0. If another part of the model would extend below that face, choose another face. Press Esc to cancel or use Undo to restore the prior orientation.

### Edit directly in the viewport

Select an object and choose **Move**, **Resize**, or **Rotate** above the viewport. Move and Rotate use the build-plate axes. Resize uses the object's own axes and scales around its origin. The readout shows the changing position and size in millimetres or the rotation in degrees. Release to commit one undoable edit or press Esc to cancel the drag. Use Properties for exact entry.

### Cut, copy and paste objects

Use **Cut**, **Copy**, **Paste**, and **Delete** in the Design viewport toolbar. Select several objects with Shift or Box select to edit them together. Use Ctrl or Command with X, C, or V to cut, copy, or paste. Text fields keep their normal clipboard shortcuts.

The clipboard works within the open project, including between its plates. The first paste of cut objects or of a copy onto another plate preserves its coordinates. Copies pasted back onto their source plate start 5 mm along X, and repeated pastes move 5 mm at a time. Object parameters and editable group members are preserved. Each cut, paste, or delete can be undone in one step.

### Repeat a duplicate transform

Select an object and choose **Duplicate in place** in Properties, or press Cmd/Ctrl+Shift+D. Move, rotate, or resize the selected copy with the viewport handles or exact fields. Choose **Repeat duplicate** or press Cmd/Ctrl+D to apply the same position offset, rotation, and scale ratios to each subsequent copy. The **Duplicate object** button still starts a copy beside the original.

Undo or redo each copy as one action. The project saves the resulting objects and their transforms. Start a new duplicate sequence after reopening the project.

### Hide or lock objects

*Shown in Intermediate and Advanced.*

Use **Hide** and **Show** beside an object in the Design object list to change whether it appears in the Design viewport. Hidden objects stay in the project and appear in Print Studio, slicing, and exports. Use **Lock** and **Unlock** to protect an object's size, position and geometry from edits. A locked group protects its members as well.

For several selected objects, use the state controls in Properties. Undo and Redo restore visibility and locks, and both states survive saving and reopening. A pasted copy starts visible and unlocked.

### Leave a note on a plate or model

Open **Notes** in Design Studio, choose **Add note**, and click the plate or a model surface. Enter plain text and choose **Save note**. Select a pin or its list entry to edit its text, move the pin or delete it. Undo and Redo apply to note edits.

Each plate holds up to 32 notes of 400 characters. A note stays at its saved location even when you move or delete nearby geometry. Projects with notes use schema 14. Notes appear in Design Studio and stay out of exported and sliced geometry.

### Reuse a workplane on a face

*Shown in Intermediate and Advanced.*

Choose **Set workplane on face** and click a visible model face. Select primitives to place them with their bases aligned to the orange grid. The grid extends beyond the source face, and snapping uses its own axes and the selected grid increment. **Pick another face** changes the active plane. Choose **Reset to build plate** to return to the horizontal plate.

The plane clears if its source object is edited or removed, when you change plates, or when you open another project. Placed objects save and reopen with their coordinates and orientation. **1. Arrange** in Print Studio checks their fit against the printer’s physical build plate.

### Measure on the canvas

Choose **Ruler** or press U in Design Studio. Click the plate or a model, then point to a second location to preview the distance. Click to keep the reading. The line shows the 3D distance in millimetres, and the readout shows signed X, Y and Z offsets. With snapping on, the ruler uses a 1 mm plate grid and picks nearby vertices from the face under the pointer. Turn snapping off to measure between free points.

Use **Keep first point** to reuse an origin and **Clear ruler** to start over. When a single object is selected, the ruler options also show its local dimensions. Measurements stay visible through camera changes and are temporary inspection aids. Press Esc to exit.

### Inspect sections and volume

*Shown in Intermediate and Advanced.*

Select one solid object and choose **Inspect** in Design Studio. The panel shows its X, Y and Z dimensions, surface area and whole-part volume. Volume is available for meshes verified as closed solids.

Choose a cut axis and drag the section slider or enter an exact position in millimetres. **Flip visible side** shows the other half. The orange outline marks the intersection. A closed section reports its area, subtracting openings such as a tube bore, and the total outline length. Turn off **Show cutaway** to keep the whole-part measurements visible. Inspection is view-only. Saving and exporting include the complete model.

### Split a solid at a section plane

*Shown in Intermediate and Advanced.*

Select a solid, choose **Inspect**, and set the cut axis and position. When the outline crosses the solid, choose **Split into two meshes**. Both pieces keep their position on the plate and receive closed cut faces. An opening through the cut, such as a tube bore, stays open. Select either piece to move it independently. **Undo** restores the original in one step, including its editable parameters or group members. Saving after a split stores the two meshes.

### Separate disconnected solids

*Shown in Advanced.*

Select a mesh in Design Studio and choose **Separate disconnected solids** in Properties. Each verified closed shell becomes its own mesh object at its original position. Undo restores the combined mesh. The tool checks for open surfaces, internal cavities and overlapping solids before applying the edit. A project saved after separation stores the individual pieces.

### Simplify a mesh

*Shown in Advanced.*

Select a closed mesh in Design Studio and choose **Simplify mesh** in Properties. Enter a surface tolerance in millimetres and choose **Preview simplification**. The preview compares triangle counts and volumes. Use **Before** and **After** to inspect the change, then choose **Apply simplified mesh** to commit it. Undo restores the original mesh.

Smaller tolerances preserve finer detail. The preview checks that the result is a closed solid with the same shell and handle counts. You can simplify meshes with up to 350,000 triangles.

### Check wall thickness

*Shown in Intermediate and Advanced.*

Select one solid and choose **Wall thickness** above the viewport. Click a visible face to measure inward to the first point that exits the solid. The viewport shows the measured segment. Click another point to remeasure or press Esc to close the probe.

### Enter exact values with units and arithmetic

In Design Studio, type a number or expression in size, position, offset, rotation or pattern-spacing fields. Use parentheses, addition, subtraction, multiplication and division. Length fields accept mm, cm, m, in and ft. Rotation fields accept degrees or radians. A value with no unit uses the field’s displayed unit.

For example, `1/4 in` is 6.35 mm, `2 cm + 1/4 in` is 26.35 mm, and `(30-4)/2` is 13. The app saves the evaluated geometry. Press Enter or leave the field to apply. Press Escape to restore the last committed value.

### Select and transform several objects

Shift-click an object in the viewport or the object list to add or remove it. To select several at once, enable **Box select** and drag from empty space over the objects. Shift-drag from empty space also draws an additive box. The box selects objects whose projected bounds overlap it.

Choose **Move**, **Resize**, or **Rotate** for the whole selection. Move and Rotate act from the shared center. Resize uses a uniform factor from the base of the selection, scaling the objects and their spacing together. One Undo reverses the drag for every selected object. Escape cancels the current drag. Select one object to edit its exact values in Properties.

### Mirror and repeat a model

*Shown in Intermediate and Advanced.*

Select an object in **Design Studio**. Open **Mirror object** and choose X, Y or Z to reflect the shape through a plane at the object's current position. Its dimensions, object identity and original mesh asset are preserved. The native archive uses schema 13 on projects that contain reflected objects.

Open **Linear pattern** to make 2 to 50 evenly spaced objects, including the original. Specify X or Y and a center-to-center spacing in millimetres. Use negative spacing to repeat toward the opposite side of the plate. Each copy is independently editable, while the creation is one undoable edit. Use **1. Arrange** in Print Studio to check whether the resulting objects fit. Print Studio slices up to 40 objects per plate.

## Exchange models with 3MF

Choose **Import → 3MF** to add the printable objects from a single build plate as one undoable edit. It keeps their placement relative to the plate origin and their size, including rotated, scaled and mirrored instances. Core components and in-package Production model parts are supported. Each build item becomes one editable mesh. Component transforms are baked into that mesh. The native project saves the resulting mesh assets.

**Export → 3MF** writes Core geometry with object names and plate placement. Use **1. Arrange** in Print Studio if it reports an open or inconsistently oriented surface. 3MF interchange supports up to 350,000 triangles, 500 printable objects, and 96 MiB input packages. Each model XML part is limited to 48 MiB. Slicer settings, material and color assignments, and optional extensions may be omitted with an import notice. Sliced jobs, known multi-plate Bambu/Orca projects, slicer modifier parts and unsupported required extensions are rejected with an explanation. Keep editable designs and saved print settings in the native project.

The interchange reader follows the [3MF Core specification](https://github.com/3MFConsortium/spec_core) and supports geometry references from the [Production extension](https://github.com/3MFConsortium/spec_production).

## Exchange models with OBJ

In Design Studio, choose **Import → OBJ** and open a Wavefront OBJ file. Named objects become individual meshes on the active plate at their file coordinates. OBJ has no standard unit or up-axis field. Design Studio reads coordinates in millimetres with Z up. An imported mesh can be moved, rotated, resized and saved in a native project.

**Export → OBJ** writes the design’s solid geometry as named, triangulated meshes. It applies the current scale, rotation and position to the exported vertices. OBJ exchange carries polygon geometry. Materials, textures, companion files, and non-polygon entities such as freeform surfaces are omitted. Imports and exports support up to 350,000 triangles and 32 MiB per file.

## Exchange models with GLB and glTF

In Design Studio, open a GLB or glTF 2.0 file through **Import → GLB** or **Import → glTF**. Each named mesh node in the active scene becomes a mesh object at its original world placement. Parent transforms, including rotation, scale, and reflection, are applied to the geometry. Keep any external geometry buffers alongside the glTF or within its subfolders. For a model with multiple scenes, the declared default scene is imported, or the first scene if there is no default.

Choose **Export → GLB** for a single binary file or **Export → glTF** for a JSON file with embedded geometry. Both export the active plate’s solid geometry with names and placement. Design Studio converts between its millimetre, Z-up coordinates and glTF’s metre, Y-up coordinates. This workflow carries static, uncompressed triangle geometry. Materials, textures, animations, skinning and morph targets are omitted. Use a native project to keep editable Design Studio features.

## Exchange models with PLY

Choose **Import → PLY** to open ASCII or binary PLY polygon meshes. PLY coordinates are read as millimetres with Z up. The import keeps the mesh at its file coordinates and triangulates polygon faces. Point clouds require a surface mesh before import. Vertex colors are omitted.

**Export → PLY** writes binary little-endian PLY with the active plate’s solid geometry at its current size and placement. Design Studio adds optional comments to retain individual object names when reimporting its own output. Other readers can use the same vertices and faces as a single mesh.

## Exchange models with STEP

Choose **Import → STEP** for a `.step` or `.stp` file. The bundled Open CASCADE reader converts declared units to millimetres, applies file placements, and tessellates CAD surfaces into mesh objects. The import uses 0.02 mm linear deflection for curved faces. Each imported mesh can be moved, resized, and saved in a native project.

**Export → STEP** writes AP214 faceted solids in millimetres. The exporter requires closed, consistently oriented shells and supports up to 60,000 facets. Curves and feature history are represented by the design’s current polygon geometry. The broader analytic CAD and IGES workflow has separate milestones.

STEP import runs offline. The separately loaded Open CASCADE module and license notices ship with the app. The source and build instructions are available in the [pinned occt-import-js release](https://github.com/kovacsv/occt-import-js/tree/0.0.23). To use a compatible replacement, set `STUDIO_OCCT_MODULE` to the absolute path of its CommonJS loader and keep its WASM file beside it.

## Exchange PNG and JPG artwork

Choose **Import → PNG** or **Import → JPG** to trace a silhouette. Transparent images use their alpha channel. Opaque images use dark shapes on a light background. The preview shows outlines and cutouts before you set the extrusion depth. External artwork is centred on the plate with its longest outline dimension at 100 mm. You can edit the resulting sketches and change extrusion depth in Design Studio.

**Export → PNG** writes a top-view silhouette on transparency. **Export → JPG** writes the same silhouette on white. The exported files carry scale and XY placement for reimport into Design Studio. A raster round trip captures the projected outlines and cutouts. Set extrusion depth on reimport to create the new 3D geometry.

## Reuse designs with part bundles

Select one or more objects and choose **Export → Part Bundle** to save a portable `.3dpart` file. The file includes the selected objects, their dimensions and transforms, editable profiles and generators, nested solid and hole groups, and any referenced mesh assets. Existing bundles in the selection retain their membership.

Choose **Import → Part Bundle** to insert independent copies into the active plate. The objects keep their original coordinates, and one Undo removes the whole import. Imported objects start visible and unlocked. Choose **Unbundle** to edit members that are bundled together. Save the destination design as a `.3dstudio` project.

## Open older DabbleCAD projects

Choose **Import → DabbleCAD Project (.dabble)** or select a `.dabble` file from **Open**. The import opens a new project. Save it as a `.3dstudio` file to keep your edits and retain the original DabbleCAD export. The conversion preserves millimetres, placement relative to the source workplane, colors, notes, and supported solid and hole groups. Box, wedge and roof parameters remain editable. Supported curved solids become editable revolved profiles and embedded meshes remain separate transformable objects.

The importer accepts version 1 DabbleCAD exports. Rounded boxes and beveled cylinders and polygonal columns expose radius and step controls. Supported outside rounds or chamfers on these shapes also carry over. Imported shear remains editable in Properties. In a nested bundle, choose **Unbundle** once to release the outside level and keep the inner bundles together. Bundles inside a Boolean participate as individual editable operands. Ungroup the Boolean to recover their bundle hierarchy.

Imported edge rounds and bevels support All, Upper, Top, Bottom and Upright edges. Inside fillets and treatments on Boolean results keep their source objects in Group members. Change the radius, edge set or inside fillet in **Legacy edge treatments**, or edit the members to rebuild the treated result. The original local axes determine which edges count as top, bottom and upright.

A treatment applied directly to a legacy bundle appears as a **Treated bundle**. Its members stay editable under **Bundle members**. The evaluated body merges shared faces and overlapping volume before applying the treatment. Disconnected bodies remain separate. Change the treatment or a member to rebuild it. **Unbundle** releases the original members at their current positions. If bodies still touch only along an edge after treatment, Print Studio may flag the shared edge.

The converter caps treatment sampling at 12 steps and checks solid results before opening them. Unsupported primitive recipes and solids above the treatment detail limits may need mesh export from DabbleCAD. Laser and CNC workspaces remain in the original file. Painted mesh faces use the object's overall color in Design Studio.

## Export 3D preview images

Choose **Export → 3D Preview PNG** or **Export → 3D Preview JPG** in Design Studio. The image keeps the viewport’s current orientation and fits the active plate’s visible solids into a 1600 × 1200 render. It retains design colors and opacity. The PNG has a transparent background and the JPG uses a light grey background. The preview excludes the workplane, selection handles, notes, and construction holes. The PNG and JPG entries for top-view silhouettes remain available separately.

## Export dimensioned drawing sheets

Choose **Export → Drawing Sheet PDF** in Design Studio. Select the visible solids you want to include, or clear the selection to draw all visible solids on the active plate. Choose A4 or A3 landscape and a fixed scale or **Automatic fit**. The PDF uses a shared scale for third-angle Top, Front, and Right views. It shows visible edges and the overall X, Y, and Z dimensions in millimetres. The 25 mm page check measures page scaling independently of the model scale.

## Arrange and check a model

1. Open **Print Studio** and choose **1. Arrange**. Set the build-space width, depth and height to match your printer. The default is 220 × 220 × 220 mm. Fit is calculated from the actual model vertices after applying the object's size, rotation and position. The object list flags models outside or above the plate.
2. Select a model. Choose **Drop onto plate** to set its lowest point to the plate, or **Center on plate** to center its current footprint horizontally. **Lay flat** tries broad faces and prefers a candidate that fits the build volume. Use **Turn X / Y / Z** for 90° turns.
3. Review **Model surface** for gaps, edges with more than two adjoining faces, inconsistent face direction, collapsed or duplicate triangles, and connections between faces. Click an edge finding to show its location in the viewport.
4. Choose **Preview a repair**. Switch between Before and After and compare the dimensions. **Apply repair** commits one undoable edit. The original STL and earlier repair versions are retained inside the project. Orientation and build-space changes are undoable, too.

**Preview a repair** removes collapsed or duplicate triangles, corrects winding where unambiguous, and can cap one planar opening with up to 48 boundary edges and a 30 mm local-space bounding diagonal. **Preview extended repair** can close up to eight separate planar openings, up to 256 edges and 250 mm per opening and 1,024 edges total. Caps are new triangles and can seal intentional openings. Compare Before and After before applying. The original STL stays in the project. The tools reject ambiguous, non-planar, touching or nested opening boundaries and do not rebuild self-intersecting geometry. Closed cap results must pass the Manifold solid check. Surface diagnostics and Boolean eligibility use a 350,000-triangle limit.

**Combine solids** takes the selected object and a second object. Join combines them, Subtract removes the second object from the first, and Keep overlap creates their intersection. The operation uses the current transforms and requires two closed solids. It replaces them with one transform-editable mesh, and Undo restores the original objects while the project is open. The project archives the operand STL snapshots and existing source assets. The saved result can be moved, rotated, scaled, repaired, and used in later Boolean operations.

**Support preparation** highlights downward-facing surfaces at the selected diagnostic angle. Faces touching the plate are excluded when all three vertices are within the bed tolerance. The highlight is a geometry check. OrcaSlicer generates the supports using the settings chosen in **2. Slice and print**. Choose **Enable automatic supports in Slice and print** and inspect the resulting support and interface toolpaths in Review.

Projects saved by earlier versions still open. The edited model is used for later exports.

## Slice and review a print

![Print Studio showing the first of 200 layers of the lidded box for a Bambu Lab P1S, with the time, filament and an example cost](screenshots/p1s-layer-preview.png)

1. In **Design Studio**, make or import a model. Use **1. Arrange** in Print Studio to check its surface, orientation and placement.
2. In **2. Slice and print**, choose your printer. This section covers the **Bambu Lab P1S, P1P, A1, A1 mini, A2L, X1, X1 Carbon, X1E, P2S, X2D, H2D, H2D Pro, H2S, H2C, and Prusa i3 MK3S** with a **0.4 mm nozzle**. Other printers are described below. Choose a matching **PLA or PETG** preset. The Bambu profiles use **Textured PEI Plate**. Verify that the printer, nozzle, build surface and material match your setup.
3. Choose surface detail (including Ultra Fine at 0.12 mm), surface finish (including Extra Smooth), strength (including Extra Strength), pace, material use and supports. Only Where Needed applies a more selective overhang threshold. Review the expected effects before slicing. Beginner asks these as six plain questions. Custom values set at a higher level stay active at every level until you reset them.
4. Click **Generate layer preview**. Review the estimates for time, filament and [cost](#see-what-it-costs). Jump to a layer or show earlier layers for context. Filter walls, fill, top and bottom surfaces, adhesion, supports and travel. G-code details explain commands outside the toolpath and flag any unsupported model motion. A partial toolpath blocks export. **Export G-code** saves the reviewed bytes. Edits to model geometry or print settings require a fresh slice.

Print Studio slices one plate at a time. Bambu models with a connected workflow can generate one to four PLA channels or one PETG channel. The Prusa MK3S profile supports single-filament PLA or PETG. All profiles can be sliced, previewed, and exported without pairing a printer. Save the editable project and generate a fresh slice after reopening. The preview points to the exact generated G-code.

## See what it costs

After slicing, **What it costs to make** shows an estimate for everything on the plate. Open **Prices**, choose a currency and enter what you paid for a spool and its weight, or the price of a litre of resin. The app remembers your prices for the next project.

- **Beginner** counts the material.
- **Intermediate** adds electricity, printer wear, failed prints, setup and clean-up, design time and the number of copies. Printing time and your own time are counted separately. The app notes how long you spent working in Design Studio and AI Studio, and can fill that in for you.
- **Advanced** adds other costs, profit and tax, and shows a selling price.

The estimate lists anything it leaves out. **Save these prices in the project file** keeps them with the project, where anyone you give the file to can see them. Clear it to keep them on this computer only.

## Core slicing controls

In **2. Slice and print**, switch to **Intermediate** or **Advanced** to choose wall generation, infill pattern, seam placement, support style, and ironing. **Advanced** also exposes bridge speed and flow. The core settings apply to OrcaSlicer profiles. Specialty profiles sliced through Bambu Studio keep their own defaults. Switching back to **Beginner** keeps your choices and says that custom settings are in use.

For the **P1S**, select an object to set its wall count or infill density. A **height-range modifier** applies a different infill density within a specified span above the plate. **Adaptive layers** uses thinner layers on slopes for one object per slice and cannot be combined with height-range modifiers. In **Review**, the layer slider shows height and thickness. The toolpath filters include **Bridges** and **Ironing**.

Use **Add plate** to keep separate objects, placement, filament choices, and print settings in one project. Use the plate selector to switch, and generate a new preview for the selected plate before exporting. Projects with the new slicing or object controls use native schema 8. Multi-plate projects use schema 9.

## Calibration and material controls

In **2. Slice and print → Calibration prints**, choose a 20 mm dimension cube, a first-layer adhesion patch, or a top-surface flow coupon. Each opens on a separate editable plate and keeps the current printer and material. Slice and inspect the preview before exporting the coupon. Use measurements from the cube for dimensional checks or inspect the adhesion patch and top surface before applying changes to your print setup.

For the P1S, **Material tuning and prime tower** saves nozzle temperature, extrusion flow ratio, and maximum volumetric flow per PLA or PETG color selection. A blank field uses the selected filament profile. Two or more PLA channels can use a custom prime tower width and a minimum purge into the tower. P1S **Paint model surfaces** assigns filament colors to faces grouped by which way they point on the plate. Use the filament view in Review to check the actual toolpaths. Native schema 10 preserves these controls, their assignments, and the independent plate settings.

## Moonraker and OctoPrint

In **2. Slice and print**, select a matching printer and generate a layer preview. Under **Printer**, choose **Moonraker** or **OctoPrint**, enter the server's private IPv4 URL and API key, then review the connection. Include the configured port or reverse-proxy path if needed. 3D Studio keeps the key for the current session. The printer server must already be connected to its machine.

The Moonraker route covers the Voron 2.4 300 mm preset and rectangular, front-left custom Klipper profiles with one 0.4 mm nozzle. The Voron preset uses the printer's `PRINT_START` and `PRINT_END` macros. The OctoPrint route covers the Creality Ender-3 V3 SE, Original Prusa MK4S, Prusa i3 MK3S, and matching custom Marlin 2 profiles. Its active OctoPrint profile must match the build volume, front-left origin, one 0.4 mm nozzle, and heated bed. Verify the printer and nozzle at the machine when confirming the connection. All these presets continue to support offline export.

**Review and confirm start** names the target and the reviewed job. After confirmation, 3D Studio stages the file without starting it, checks its downloaded bytes, and starts that exact file only while the same printer is idle. Open the Printer panel to monitor status, temperatures, progress, and the server-reported completion of the file. A Moonraker camera can be discovered from the server configuration. You can enter a JPEG or PNG snapshot URL on the same server for either adapter. The first release has API simulation coverage. Physical motion, feed, and print completion still need verification on the connected hardware. [Moonraker API](https://moonraker.readthedocs.io/en/latest/external_api/introduction/) · [OctoPrint REST API](https://docs.octoprint.org/en/main/api/)

## Print directly from 3D Studio

The **Printer** panel supports PIN pairing with the P1S, P1P, A1, A1 mini, A2L, X1, X1 Carbon, and X1E on the same private network. Compare the TLS certificate serial to the printer before trusting it for the session. Enable Bambu's LAN Only Mode and Developer Mode for direct job submission and insert a working microSD card. [Bambu third-party integration](https://blog.bambulab.com/updates-and-third-party-integration-with-bambu-connect/)

The panel reads physical occupancy, the reported material and color, and the active feed for one four-slot feeder. On A1 and A1 mini this workflow targets one AMS Lite. On P1S, P1P, and the X1 family it targets one original AMS. The A2L handles one AMS Lite or one standard four-slot AMS. A2L configurations with multiple units or a single-slot AMS HT still need expanded routing. A single-filament job can also use the external spool. Choose **Prepare connected print package** in **2. Slice and print**, select the source for each filament, and confirm the job in the native dialog. The app checks that the package and paired printer match.

**Show live camera** uses the printer's local JPEG stream on the P1 and A1 series. The P1P needs its optional camera installed. On X1, X1 Carbon, and X1E, enable **LAN Mode Liveview** and make FFmpeg available on PATH or in its standard Homebrew location. FFmpeg decodes a local relay that keeps TLS certificate checks in 3D Studio. Credentials and camera frames are held in memory. The camera connection is opened on demand.

### Up to four colors on a connected Bambu printer

In **2. Slice and print**, select the Bambu printer and PLA. Use **PLA colors by object** to assign White, Black, Green, or Lavender to each object. These swatches are labels for the preview. You can map each label to any occupied slot in the supported feeder. Generate the preview, then open **Printer** and choose a distinct slot for each filament. The native confirmation lists the complete mapping. The Printer panel records which mapped slots were active during printed layers. Native projects save per-object colors and profile references for PLA and PETG. Profiles are stored in the local library. Import the same profiles on another computer to restore an exact match. If a saved profile is missing, Print Studio asks you to reimport it or select a replacement before slicing. Physical slot mappings are selected for each dispatch.

Hardware verified on the P1S with the original AMS. Four 12 × 10 mm PLA tiles finished in a single layer. The printer reported A2 white, A3 black, A1 green, and A4 lavender in that order. This physical test used the built-in PLA preset. Imported preset settings were checked separately with OrcaSlicer 2.5.3.

### Import third-party filament profiles

In **2. Slice and print → Filament profiles**, choose **Import profiles** and select OrcaSlicer filament JSON files, `.orca_filaments` bundles, or ZIP archives of filament presets. The local library supports compatible 1.75 mm PLA and PETG presets for ELEGOO, Anycubic, and eSUN. Pick the profile for each active color. Multicolor jobs currently use PLA.

Import applies nozzle temperatures, Textured PEI temperatures, flow ratio, maximum volumetric speed, density, and fan speed within the supported ranges. When a parent is included in the selected files, its supported settings can be inherited. Unspecified settings use the built-in P1S preset. Exporting a profile with explicit values is the clearest way to preserve the intended tuning. Imported custom G-code is excluded. Profile settings do not change AMS labels or RFID detection.

P1S hardware test on firmware 01.10.00.00 and original AMS firmware 01.00.06.83: a three-layer two-tile PLA job submitted over the local connection finished successfully. Live telemetry changed from A2 (white) to A3 (ELEGOO black) during layer 1 and reported both slots again on later layers. The chamber camera showed the white tile clearly. The black tile could not be distinguished confidently from the dark build plate in the camera image.

| Hardware scope | Planned qualification |
| --- | --- |
| P1S with original AMS | Telemetry, camera, one- to four-filament PLA dispatch and live feed |
| P1P, A1, A1 mini, X1 Carbon | LAN printing, one four-slot feeder, and camera paths implemented. OrcaSlicer package tests pass. Physical pairing, dispatch and feed verification are pending. |
| A2L, X1, X1E | Offline slicing and connected-package tests. LAN dispatch, camera, and one four-slot feeder are implemented. Physical pairing, dispatch, and feed verification are pending. |
| P2S, X2D and H2 family including H2D Pro | Confirm permitted connection methods, camera, AMS setup and multi-nozzle routing where fitted |
| P3C, H3C and future models | Validate compatible slicing, integrated AMS, tool slots, multiple filament paths and camera using the interfaces available on each model |

Qualification is tracked by printer firmware, model, nozzle and feeder combination. For each supported combination, check live camera access, spool occupancy with and without RFID, planned slot and nozzle before confirmation, and the reported feed during deposition. Record occupied but unlabeled slots separately from empty slots. Test AMS, AMS lite, AMS 2 Pro, AMS HT, and integrated AMS variants on compatible printers. Offline OrcaSlicer 2.5.3 slicing and export remain available for the supported offline profiles. Use the vendor handoff where direct submission is unavailable.

## Optional Bambu Connect handoff for the P1S

1. Install Bambu Connect separately and connect the P1S in that application. Select the P1S with a 0.4 mm nozzle and Textured PEI Plate, then choose **Prepare connected print package**. This produces a sliced 3MF and verifies that the embedded toolpath is identical to the one previewed.
2. In Review, choose **Original AMS** and the slot (1–4), or choose **External spool**. Check the loaded spool and enter its actual material. An empty, unknown or mismatched spool blocks handoff. The initial scope is one PLA or PETG filament per job.
3. Choose **Review and open Bambu Connect**. The 3D Studio confirmation identifies the printer profile, plate, material, slot and reviewed layer count. After confirmation, the app hands the verified sliced 3MF to the registered Bambu Connect application.
4. Select the actual connected P1S, then verify and select the same physical slot or external spool in Bambu Connect before pressing **Print**. Bambu Connect owns printer discovery, the live AMS view, connected execution and final print confirmation.

The public file handoff carries the path and display name. The selected slot is an operator-checked plan in 3D Studio. The final physical mapping is selected in Bambu Connect. The 3D Studio status describes the handoff, and Bambu Connect reports device progress. The vendor handoff does not store Bambu passwords, access codes or feeder readings. Keep all printer authorization settings in place. Connected behavior and AMS feeding require a P1S hardware test on the target firmware. [Bambu Lab integration announcement](https://blog.bambulab.com/firmware-update-introducing-new-authorization-control-system-2/) · [Bambu Connect interface](https://wiki.bambulab.com/en/software/bambu-connect)

The **P2S, X2D, H2D, H2D Pro, H2S, and H2C** profiles support offline PLA and PETG slicing, layer review, and G-code export with a 0.4 mm nozzle and Textured PEI. X2D, H2D, H2D Pro, and H2C use the primary nozzle's verified envelope and one material per job. Automatic nozzle switching and mixed nozzle sizes are outside this offline qualification.

### Local P2S, X2D, and H2 family printing

The P2S, X2D, H2D, H2D Pro, H2S, and H2C have local connection support for one AMS 2 Pro and one 0.4 mm nozzle on the primary tool, with PLA or PETG. H2C uses its fixed hotend. Use **Prepare connected print package**, pair in **Printer**, and select the occupied AMS slot. The review checks the reported model, nozzle diameter and feeder route before asking for confirmation, then rechecks the route after the verified package is copied to the printer. Status tracks the reported tool and slot during deposition. Firmware variants, alternate nozzles and additional feeder configurations still require separate qualification.

Local dispatch uses the printer's LAN Only and Developer Mode options where available. For the chamber camera, enable **LAN Only Liveview** on the printer and use FFmpeg on the computer. The new paths have passed software and simulator checks. Hardware pairing, live camera, feed and print completion checks are tracked per model in milestone 5.2.

**Export G-code** remains available from every complete preview without Bambu Connect. The connected option builds a sliced 3MF separately from offline preparation. 3D Studio supplies a top-down plate thumbnail so OrcaSlicer can package the slice without opening its OpenGL thumbnail window. The Connect handoff uses a private copy that stays available after 3D Studio closes and is eligible for cleanup after one day. The locally exported files you choose to save are unaffected.

## Find or create a printer profile

In **2. Slice and print**, use **Find a printer** to search by brand or model. The offline OrcaSlicer catalog includes Original Prusa MK4S, Creality Ender-3 V3 SE, Anycubic Kobra 3, ELEGOO Neptune 4 Pro, and Voron 2.4 with a 300 mm bed. These use the pinned 0.4 mm manufacturer-specific machine/process presets and compatible PLA/PETG. The documented G-code uses each model’s firmware and expected start routine, including the Voron `PRINT_START` and `PRINT_END` macros. [OrcaSlicer 2.5.3](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.3)

Choose **Create custom printer** for a single-extruder FFF printer with a 0.4 mm nozzle and 1.75 mm filament. Enter your firmware, printable dimensions, rectangular or round bed, the firmware’s XY origin, and the speed, acceleration and heater limits. Round beds use a centered origin. Custom profiles generate only generic homing, heating and shutdown routines. Confirm what your printer requires for homing, probing and filament before using exported G-code on physical hardware. Marlin 2, Klipper and RepRapFirmware were each exercised offline.

The editable project stores one custom profile and retains it when you select a catalog printer. **Export printer profile** saves a portable `.studio-printer.json` and **Import printer profile** reuses it in another project. Imports accept the versioned 3D Studio data fields. Files containing scripts or arbitrary G-code are rejected before slicing. Projects with a custom profile use native schema 7.

## Kobra 3 ACE Pro offline slicing

Select **Anycubic Kobra 3** and PLA, then assign two to four colors under **PLA colors by object**. The local OrcaSlicer route generates checked tool selections and a prime tower near X 170, Y 130. Keep that area free of models and review the tower and each object's toolpaths before exporting. Slot mapping and physical feed have separate qualification.

## Prusa MK4S MMU3 and XL 2T offline slicing

On a Mac or 64-bit Windows computer, select **Original Prusa MK4S MMU3** or **Original Prusa XL 2T** in **2. Slice and print**. 3D Studio uses the verified **PrusaSlicer 2.9.7** executable and factory profiles. A copy in the usual place is found automatically. Otherwise, use **Find PrusaSlicer** to select it. [PrusaSlicer 2.9.7](https://github.com/prusa3d/PrusaSlicer/releases/tag/version_2.9.7)

On the MK4S MMU3, assign each object to one of the five filament slots. These share a 0.4 mm nozzle. Choose one material type for the whole plate, PLA or PETG. On the XL, assign each object to Tool 1 or Tool 2. The two standard 0.4 mm nozzles can use separate presets, including PLA in Tool 1 and PETG in Tool 2. A native project saves these assignments in schema 11.

Choose **Generate layer preview**, use the filament filter to check the assignments, and use **Export G-code** to save the reviewed text file. The preview draws explicit extrusion paths and reports firmware-controlled XL docking and parking separately. Follow the printer's slot or tool mapping when you later load a reviewed file. The route is qualified for offline slicing and export. Physical printer setup, feed, tool changes, and print quality are separate checks. [Prusa tool and filament mapping](https://help.prusa3d.com/article/tools-mapping-and-filament-mapping-xl-indx-mmu3_732461)

## P3C and H3C offline slicing

On Apple Silicon, select P3C or H3C in **2. Slice and print** and use **Find Bambu Studio** to select the official Bambu Studio 2.9.2 build 02.09.02.62. An official copy in Applications is detected automatically. [Bambu Studio 2.9.2 release and source](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.02.62)

Use Textured PEI with standard 0.4 mm PrintTools and 1.75 mm filament. Single-filament jobs use PLA Basic or PETG HF on PrintTool 1. For two-filament jobs, assign the objects to two PrintTools. PrintTool 1 uses PLA Basic. PrintTool 2 uses PLA Matte by default and can be set to PETG HF for a mixed-material offline job. Generate a layer preview, inspect the toolpaths and export the reviewed G-code. This offline configuration targets the first two PrintTools and uses no external AMS. The mixed-polymer fixtures used separate objects. Physical print quality, additional tools, feeders, cameras and direct dispatch have separate qualification.

OrcaSlicer 2.5.3 continues to run the P1S and all other existing profiles. The optional Bambu Studio executable and its presets remain separate from the 3D Studio package. Verify the license and corresponding-source obligations for any public redistribution or reuse of upstream code and presets. [Bambu Studio source at the tested release](https://github.com/bambulab/BambuStudio/tree/v02.09.02.62)

## Slice and review a resin print

On a Mac or 64-bit Windows computer, install the official [PrusaSlicer 2.9.7 application](https://github.com/prusa3d/PrusaSlicer/releases/tag/version_2.9.7). 3D Studio verifies the separate executable and the selected printer’s factory catalog before running it locally.

1. Create or import a model. In **2. Slice and print**, choose **Resin (SLA)** under **Print technology**, then select a **Resin printer**.
2. Use **Open resin build space in Arrange** to orient, position and check your model. If you started on a larger plate, use **Center on plate** or adjust individual model positions.
3. Return to **2. Slice and print**. Choose whether to add supports and a base pad, then select **Slice resin plate**. In Beginner, the button is **Prepare my print**.
4. Look under the results for [parts that start in mid-air](#find-parts-that-start-in-mid-air).
5. Step through the exposure masks. Review the time, resin use and exposure values, then use **Export** to save the exact validated device file. Changing the printer, support choice, exposure, model or active plate requires a fresh slice.

| Printer | Factory resin at 0.05 mm | Export |
|---|---|---|
| Original Prusa SL1S SPEED | Prusament Resin Tough Prusa Orange | `.sl1s` |
| Original Prusa SL1 | Prusament Resin Tough Prusa Orange | `.sl1` |
| Original Anycubic Photon Mono | Generic Blue Resin | `.pwmo` |
| Anycubic Photon Mono SE | Generic Blue Resin | `.pwms` |
| Anycubic Photon Mono X | Generic Blue Resin | `.pwmx` |
| ELEGOO Mars 4, Mars 4 DLP, Mars 4 Max, Mars 5 and Saturn 4 | ELEGOO Standard Resin | `.goo` |

Pick the exact model name. The Photon Mono X 6K, Mars 4 Ultra, Mars 5 Ultra, Saturn 4 Ultra and other similar names need different files and are not supported.

ELEGOO support is new, and so are the Photon Mono SE and X. Their files were checked with separate software, but not on a real printer. Start with a small test print and stay nearby. ELEGOO printers with sharp screens take longer to slice: a full-height print on a Saturn 4 can take about 10 minutes to prepare.

The Photon Mono and ELEGOO previews show the layers stored in the finished file. Very wide layers are shown smaller, and layers can look mirrored because that is how the printer’s screen shows them. The native project saves the resin printer, supports, exposure, hollowing, drain-hole positions and dimensions per plate alongside the editable geometry. Reopen the project and slice again to regenerate the preview and export. This release covers offline file output. Other resin printers and physical printer qualification are outside this release.

### Use a different resin

Exposure is how long the light shines on each layer. Every resin needs its own times, and the wrong ones are a common reason for failed prints. The app starts with times for the resin in the table above.

1. Switch to **Intermediate** or **Advanced**, then find **Exposure** in **2. Slice and print → Resin (SLA)**.
2. Enter **Normal layers** and **First layers** in seconds. Use the times on your resin bottle, or from its maker, for your exact printer.
3. Slice again. The project remembers the times for this plate. Changing the printer puts its own times back.

ELEGOO jobs use the first-layer time for 5 layers, then step down over the next 5.

### Find parts that start in mid-air

A resin print grows layer by layer. If a part starts with nothing under it, it can break off and stick to the tank. After slicing, the app checks every layer for this.

1. If it finds any, it says how many and lists the layers. Click a layer to see it, with each loose spot circled in orange.
2. Turn on **Add supports and a base pad**, or turn the model a different way.
3. Slice again and check that it now says **No loose spots found**.

The check looks for parts with nothing at all under them. It does not judge long overhangs, weak supports or trapped resin.

### Hollow a resin model and place drain holes

1. In **2. Slice and print → Resin (SLA)**, turn on **Hollow resin models**. Adjust the wall thickness for the plate.
2. Choose **Place drain hole** and click a model surface in the 3D view. Rotate the view to reach different faces. An orange ring marks each placement. Open the hole’s entry to adjust its diameter or depth, or to remove it. If a model’s source geometry is replaced, remove and place its holes again.
3. Slice, then use the layer slider or **Go to resin layer** to inspect both openings and the space between them. Check that the openings reach the cavity and emerge outside the model and its supports. Re-slice after each change to review the resulting job.

The slicer applies hollowing and hole placement to the print job while the original mesh remains editable. Hollowing is applied plate-wide and drain holes are placed per model. Use appropriate hole placement for each independent cavity. [Prusa hollowing and drain-hole guidance](https://help.prusa3d.com/article/hollowing_117285?product=sl1s-speed)

## How printing sets itself up

3D Studio uses OrcaSlicer 2.5.3 for most printers and runs it in the background. The first time you choose a printer in Print Studio, the app downloads OrcaSlicer and its printer settings, about 200 MB, or 365 MB on a Mac. It checks every file before use, shows its progress and carries on by itself if the connection drops. You can keep designing while it works. This happens once, and printing setup then works offline.

If the download cannot finish, check your internet connection and choose **Check again**. You can also use a copy you already have with **Find OrcaSlicer**, or **Choose preset folder** for the printer settings. On Ubuntu, install the packages listed in [How to install](install.md) first.

Some printers need another program, which you install yourself:

| Printers | Needs | Works on |
| --- | --- | --- |
| Resin printers, Original Prusa MK4S MMU3, Original Prusa XL 2T | [PrusaSlicer 2.9.7](https://github.com/prusa3d/PrusaSlicer/releases/tag/version_2.9.7) | Mac and 64-bit Windows |
| Bambu Lab P3C and H3C | [Bambu Studio 2.9.2](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.02.62) | Apple Silicon Mac |

3D Studio does not include the slicers or their printer profiles in its own download. To prepare the OrcaSlicer settings folder by hand when working from source, run `python3 scripts/stage-orca-profiles.py` from the repository root. See [the tagged OrcaSlicer source](https://github.com/OrcaSlicer/OrcaSlicer/tree/40c05129f566f3aef354ef4f9a6b3761fc678365/resources/profiles) and [the OrcaSlicer license](https://github.com/OrcaSlicer/OrcaSlicer/blob/v2.5.3/LICENSE.txt).

## Build from source

Use Node.js 22.12 or newer.

```sh
npm ci
npm test
npm start
```

`npm run package` creates a platform-native application in `release/`. Set `STUDIO_PLATFORM` and `STUDIO_ARCH` to create a packaging candidate for another target. Use official Electron distribution ZIPs in a local folder via `STUDIO_ELECTRON_ZIPS` when building offline. Public distribution needs host-specific signing and testing.

## Verification

Run `npm test` for automated checks. Set `STUDIO_ORCA_TEST` to the installed 2.5.3 CLI binary to also exercise all 20 OrcaSlicer catalog profiles with PLA and PETG, exercise custom Marlin 2, Klipper and RepRapFirmware, verify placement, read actual layers, export direct G-code and verify both P1S sliced 3MF packages against the reviewed toolpaths. Set `STUDIO_BAMBU_TEST` to the Bambu Studio 2.9.2 application path on Apple Silicon to also check both P3C and H3C profiles, their two-filament tool routes, and reviewed G-code export. Set `STUDIO_PRUSA_TEST` to the official PrusaSlicer 2.9.7 application to exercise the Prusa filament tool assignments and the SL1S SPEED, SL1 and Photon Mono offline slicing, layer review, and export. These tests use local files. An earlier Apple Silicon qualification handed a 130-layer PLA test job into Bambu Connect 2.4.0-beta.10, where the vendor app identified the P1S, 0.4 mm nozzle and Textured PEI Plate. Separate direct-LAN tests on the paired P1S verified physical feed and camera access.

## Architecture

- **Create** owns dimensions, transforms, the object graph, commands and revisioned in-session undo/redo.
- **Geometry** owns the STL codecs, primitive meshes and world-space export. The interchange module reads 3MF packages, OBJ and PLY meshes, and GLB/glTF scenes in the desktop archive worker. The geometry worker writes 3MF Core, OBJ, PLY, and glTF geometry. A browser worker handles parsing, inspection and repair proposals. Manifold 3D verifies closed-solid candidates. Three.js renders the viewport on demand. Closed-solid Boolean editing uses Manifold in the geometry worker.
- **AI** turns a described part into a checked plan of ordinary editable shapes, and holds the ready-made designs that work offline.
- **Print** resolves validated print intent, stages a positioned 3MF, runs the selected offline slicing engine in an isolated job directory, and verifies the resulting toolpaths and estimates before export.
- **Prepare** owns fit and placement using world-space geometry and a user-editable build envelope.
- **Library** reads and writes versioned project archives. The file includes UUIDs, millimetre-based transforms, source assets and SHA-256 integrity records. A worker handles archive encoding and validation. The native file service stages writes before replacement and detects conflicts with externally edited files.
- **Desktop** isolates React in a sandboxed renderer, enables context isolation, disables renderer Node, restricts navigation and exposing privileged APIs, and validates explicit IPC at the main process. File dialogs choose all user-facing paths. See the [Electron security documentation](https://www.electronjs.org/docs/latest/tutorial/security).

Schema version 5 adds color and profile assignments and supports the expanded printer catalog. Schema 6 stores Boolean operand references. Versions 1–5 still load. Import allows up to 36 MiB per STL, and STL export allows up to one million triangles. A reopened project retains its editable design and source files. Undo and redo are session history.

## Release status

See [the release notes](release-notes.md) for tested platforms and current limitations.

## License

The original 3D Studio source is MIT-licensed. Packaged runtime notices are included with their corresponding components. No slicer or vendor network client is included.
