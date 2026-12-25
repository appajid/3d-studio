import type { AiPlan } from "./plan";

/** Ready-made designs in the same format an AI returns. They work without internet or an API key. */
export const aiExamples: { id: string; name: string; plan: AiPlan }[] = [
  { id: "headphone-hook", name: "Headphone hook", plan: {
    title: "Headphone hook", summary: "Screws to a wall or under a desk. The lip stops headphones sliding off.",
    sizes: [
      { id: "width", label: "Hook width", value: 35, min: 20, max: 80 },
      { id: "reach", label: "How far it sticks out", value: 50, min: 30, max: 100 },
      { id: "height", label: "Back plate height", value: 70, min: 50, max: 140 },
      { id: "thick", label: "Thickness", value: 8, min: 5, max: 14 },
      { id: "screw", label: "Screw hole", value: 4.5, min: 3, max: 6 },
    ],
    parts: [
      { name: "Back plate", shape: "box", size: ["width", "thick", "height"], at: [0, "thick / 2", "height / 2"], round: 2 },
      { name: "Arm", shape: "box", size: ["width", "reach + thick", "thick"], at: [0, "(reach + thick) / 2", "thick / 2"], round: 2 },
      { name: "Lip", shape: "box", size: ["width", "thick", "thick * 2.5"], at: [0, "reach + thick / 2", "thick * 1.25"], round: 2 },
      { name: "Brace", shape: "wedge", turn: [0, 0, -90],
        size: ["min(reach * 0.5, height - thick - 32)", "max(5, width * 0.25)", "min(reach * 0.5, height - thick - 32)"],
        at: [0, "thick + min(reach * 0.5, height - thick - 32) / 2 - 0.5", "thick + min(reach * 0.5, height - thick - 32) / 2 - 0.5"] },
      { name: "Top screw hole", shape: "cylinder", hole: true, size: ["screw", "screw", "thick + 4"], at: [0, "thick / 2", "height - 9"], turn: [90, 0, 0] },
      { name: "Lower screw hole", shape: "cylinder", hole: true, size: ["screw", "screw", "thick + 4"],
        at: [0, "thick / 2", "height - 27"], turn: [90, 0, 0] },
    ],
  } },
  { id: "lidded-box", name: "Box with a lid", plan: {
    title: "Box with a lid", summary: "Two parts that print separately. The rim under the lid slides into the box and keeps it in place.",
    sizes: [
      { id: "width", label: "Width", value: 90, min: 40, max: 180 },
      { id: "depth", label: "Depth", value: 60, min: 40, max: 180 },
      { id: "height", label: "Box height", value: 40, min: 20, max: 150 },
      { id: "wall", label: "Wall thickness", value: 2, min: 1.6, max: 4 },
      { id: "gap", label: "Gap around the lid", value: 0.3, min: 0.15, max: 0.8 },
    ],
    parts: [
      { name: "Box body", piece: "Box", shape: "box", size: ["width", "depth", "height"], at: [0, 0, "height / 2"] },
      { name: "Box inside", piece: "Box", shape: "box", hole: true, size: ["width - wall * 2", "depth - wall * 2", "height"], at: [0, 0, "height / 2 + wall"] },
      { name: "Lid top", piece: "Lid", shape: "box", size: ["width", "depth", 3], at: [0, 0, "height + 1.5"] },
      { name: "Lid rim", piece: "Lid", shape: "box", size: ["width - wall * 2 - gap * 2", "depth - wall * 2 - gap * 2", 6], at: [0, 0, "height - 2.5"] },
      { name: "Rim inside", piece: "Lid", shape: "box", hole: true, size: ["width - wall * 4 - gap * 2", "depth - wall * 4 - gap * 2", 7], at: [0, 0, "height - 3.3"] },
    ],
    flip: ["Lid"],
  } },
  { id: "storage-box", name: "Storage box", plan: {
    title: "Storage box", summary: "An open box with rounded corners for screws, keys or craft supplies.",
    sizes: [
      { id: "width", label: "Width", value: 80, min: 20, max: 200 },
      { id: "depth", label: "Depth", value: 60, min: 20, max: 200 },
      { id: "height", label: "Height", value: 40, min: 10, max: 180 },
      { id: "wall", label: "Wall thickness", value: 2, min: 1.2, max: 5 },
    ],
    parts: [
      { name: "Outside", shape: "box", size: ["width", "depth", "height"], at: [0, 0, "height / 2"], round: 3 },
      { name: "Inside", shape: "box", hole: true, size: ["width - wall * 2", "depth - wall * 2", "height"], at: [0, 0, "height / 2 + wall"], round: 1.5 },
    ],
  } },
  { id: "shelf-bracket", name: "Shelf bracket", plan: {
    title: "Shelf bracket", summary: "An L-shaped bracket with a sloped brace and two holes on each side.",
    sizes: [
      { id: "width", label: "Width", value: 30, min: 16, max: 80 },
      { id: "arm", label: "Shelf arm length", value: 70, min: 40, max: 180 },
      { id: "height", label: "Wall arm height", value: 70, min: 40, max: 180 },
      { id: "thick", label: "Thickness", value: 6, min: 4, max: 14 },
      { id: "screw", label: "Screw hole", value: 4.5, min: 3, max: 6 },
    ],
    parts: [
      { name: "Shelf arm", shape: "box", size: ["arm", "width", "thick"], at: ["arm / 2", 0, "thick / 2"] },
      { name: "Wall arm", shape: "box", size: ["thick", "width", "height"], at: ["thick / 2", 0, "height / 2"] },
      { name: "Brace", shape: "wedge", size: ["arm * 0.55", "max(4, width * 0.2)", "height * 0.55"],
        at: ["thick + arm * 0.275 - 0.5", 0, "thick + height * 0.275 - 0.5"], turn: [0, 0, 180] },
      { name: "Shelf hole 1", shape: "cylinder", hole: true, size: ["screw", "screw", "thick + 4"], at: ["arm - 8", "width / 4", "thick / 2"] },
      { name: "Shelf hole 2", shape: "cylinder", hole: true, size: ["screw", "screw", "thick + 4"], at: ["arm - 8", "-width / 4", "thick / 2"] },
      { name: "Wall hole 1", shape: "cylinder", hole: true, size: ["screw", "screw", "thick + 4"], at: ["thick / 2", "width / 4", "height - 8"], turn: [0, 90, 0] },
      { name: "Wall hole 2", shape: "cylinder", hole: true, size: ["screw", "screw", "thick + 4"], at: ["thick / 2", "-width / 4", "height - 8"], turn: [0, 90, 0] },
    ],
  } },
  { id: "phone-stand", name: "Phone stand", plan: {
    title: "Phone stand", summary: "Holds a phone at a comfortable angle, with a gap for the charging cable.",
    sizes: [
      { id: "width", label: "Width", value: 70, min: 50, max: 120 },
      { id: "height", label: "Back height", value: 90, min: 60, max: 140 },
      { id: "slot", label: "Phone thickness", value: 12, min: 8, max: 20 },
      { id: "thick", label: "Thickness", value: 5, min: 4, max: 8 },
      { id: "cable", label: "Cable gap", value: 14, min: 8, max: 24 },
    ],
    parts: [
      { name: "Base", shape: "box", size: ["width", "height * 0.85", "thick"], at: [0, "height * 0.425", "thick / 2"], round: 2 },
      { name: "Back rest", shape: "box", size: ["width", "thick", "height"], at: [0, "slot + thick * 1.5 + height * 0.17", "height * 0.47 + thick * 0.2"], turn: [-20, 0, 0], round: 2 },
      { name: "Front lip", shape: "box", size: ["width", "thick", "thick + 14"], at: [0, "thick / 2", "(thick + 14) / 2"], round: 2 },
      { name: "Cable gap", shape: "box", hole: true, size: ["cable", "thick + 4", 30], at: [0, "thick / 2", "thick + 14.9"] },
    ],
  } },
  { id: "name-sign", name: "Name sign", plan: {
    title: "Name sign", summary: "A desk or door sign with raised letters. Change the word in Design Studio.",
    sizes: [
      { id: "width", label: "Width", value: 100, min: 40, max: 200 },
      { id: "height", label: "Height", value: 30, min: 16, max: 80 },
      { id: "thick", label: "Plate thickness", value: 3, min: 2, max: 8 },
      { id: "raise", label: "Letter height", value: 2, min: 0.8, max: 6 },
    ],
    parts: [
      { name: "Plate", shape: "box", size: ["width", "height", "thick"], at: [0, 0, "thick / 2"], color: "#4279c7" },
      { name: "Letters", shape: "text", text: "HELLO", size: ["width * 0.8", "height * 0.55", "raise + 0.4"], at: [0, 0, "thick + raise / 2 - 0.2"], color: "#f5f5f5" },
    ],
  } },
];
