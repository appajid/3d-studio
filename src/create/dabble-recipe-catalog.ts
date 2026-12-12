// Fields adapted from DabbleCAD v2.0.0 (Apache-2.0).
export const dabbleRecipeCatalog = {
  sphere: { name: "Sphere", controls: [{ key: "steps", label: "Steps", type: "range", min: 6, max: 96, step: 1, def: 40 }] },
  halfsphere: { name: "Half Sphere", controls: [{ key: "steps", label: "Steps", type: "range", min: 6, max: 96, step: 1, def: 40 }] },
  paraboloid: { name: "Paraboloid", controls: [{ key: "steps", label: "Steps", type: "range", min: 6, max: 96, step: 1, def: 40 }] },
  torus: { name: "Torus", controls: [
    { key: "radius", label: "Radius", type: "range", min: 2, max: 20, step: 0.1, def: 7.5 },
    { key: "tube", label: "Tube", type: "range", min: 0.5, max: 10, step: 0.1, def: 2.5 },
    { key: "sides", label: "Sides", type: "range", min: 3, max: 96, step: 1, def: 48 },
    { key: "steps", label: "Steps", type: "range", min: 3, max: 48, step: 1, def: 24 },
  ] },
  roundroof: { name: "Round Roof", controls: [
    {"key":"sides","label":"Sides","type":"range","min":4,"max":64,"step":1,"def":32},
  ] },
  tube: { name: "Tube", sized: true, controls: [
    {"key":"wall","label":"Wall Thickness","type":"range","min":0.2,"max":50,"step":0.1,"def":2.5},
    {"key":"sides","label":"Sides","type":"range","min":3,"max":96,"step":1,"def":48},
    {"key":"bevel","label":"Bevel","type":"range","min":0,"max":25,"step":0.05,"def":0},
    {"key":"segments","label":"Segments","type":"range","min":1,"max":120,"step":1,"def":4,"auto":"bevel"},
  ] },
  ring: { name: "Ring", controls: [
    {"key":"wall","label":"Thickness","type":"range","min":0.3,"max":5,"step":0.1,"def":1.2},
    {"key":"sides","label":"Sides","type":"range","min":3,"max":96,"step":1,"def":64},
  ] },
  heart: { name: "Heart", controls: [

  ] },
  star: { name: "Star", controls: [
    {"key":"points","label":"Points","type":"range","min":3,"max":24,"step":1,"def":5},
    {"key":"inner","label":"Inner Radius","type":"range","min":0.1,"max":0.95,"step":0.01,"def":0.5},
  ] },
  icosahedron: { name: "Icosahedron", controls: [

  ] },
  dodecahedron: { name: "Dodecahedron", controls: [

  ] },
  octahedron: { name: "Octahedron", controls: [

  ] },
  tetrahedron: { name: "Tetrahedron", controls: [

  ] },
  diamond: { name: "Diamond", controls: [
    {"key":"sides","label":"Sides","type":"range","min":4,"max":24,"step":1,"def":8},
  ] },
  rhombus: { name: "Diamond Prism", sized: true, controls: [
    {"key":"bevel","label":"Bevel","type":"range","min":0,"max":50,"step":0.1,"def":0},
    {"key":"segments","label":"Segments","type":"range","min":1,"max":120,"step":1,"def":3,"auto":"bevel"},
  ] },
  capsule: { name: "Capsule", controls: [
    {"key":"steps","label":"Steps","type":"range","min":6,"max":96,"step":1,"def":40},
  ] },
  egg: { name: "Egg", controls: [
    {"key":"steps","label":"Steps","type":"range","min":6,"max":96,"step":1,"def":40},
  ] },
  bowl: { name: "Bowl", controls: [
    {"key":"wall","label":"Wall Thickness","type":"range","min":0.4,"max":6,"step":0.1,"def":1.5},
    {"key":"steps","label":"Steps","type":"range","min":8,"max":96,"step":1,"def":48},
  ] },
  cup: { name: "Cup", controls: [
    {"key":"wall","label":"Wall Thickness","type":"range","min":0.4,"max":6,"step":0.1,"def":1.5},
    {"key":"sides","label":"Sides","type":"range","min":3,"max":96,"step":1,"def":48},
  ] },
  hollowbox: { name: "Open Box", controls: [
    {"key":"wall","label":"Wall Thickness","type":"range","min":0.4,"max":8,"step":0.1,"def":1.6},
  ] },
  gear: { name: "Gear", controls: [
    {"key":"teeth","label":"Teeth","type":"range","min":6,"max":48,"step":1,"def":12},
    {"key":"depth","label":"Tooth Depth","type":"range","min":0.5,"max":4,"step":0.1,"def":2},
    {"key":"bore","label":"Bore","type":"range","min":0,"max":6,"step":0.1,"def":2.5},
  ] },
  spring: { name: "Spring", controls: [
    {"key":"turns","label":"Turns","type":"range","min":1,"max":12,"step":0.5,"def":4},
    {"key":"wire","label":"Wire Radius","type":"range","min":0.4,"max":2.5,"step":0.1,"def":1},
    {"key":"radius","label":"Coil Radius","type":"range","min":3,"max":12,"step":0.1,"def":8},
  ] },
  stairs: { name: "Stairs", controls: [
    {"key":"steps","label":"Steps","type":"range","min":2,"max":20,"step":1,"def":5},
  ] },
  arch: { name: "Arch", controls: [
    {"key":"opening","label":"Opening Radius","type":"range","min":2,"max":9,"step":0.1,"def":6},
  ] },
  profile: { name: "Profile", controls: [
    {"key":"shape","label":"Profile","type":"select","options":["L","U","T","I","Z"],"def":"L"},
    {"key":"wall","label":"Wall Thickness","type":"range","min":0.5,"max":6,"step":0.1,"def":3},
  ] },
  flat: { name: "Flat Shape", controls: [
    {"key":"shape","label":"Shape","type":"select","options":["arrow","cross","moon","bolt","drop","slot","trapezoid","parallelogram","bubble","hexnut","washer","semicircle","quarter"],"def":"arrow"},
  ] },
  knot: { name: "Torus Knot", controls: [
    {"key":"p","label":"P","type":"range","min":1,"max":6,"step":1,"def":2},
    {"key":"q","label":"Q","type":"range","min":1,"max":8,"step":1,"def":3},
    {"key":"tube","label":"Tube","type":"range","min":0.5,"max":3,"step":0.1,"def":1.6},
  ] },
  text: { name: "Text", controls: [
    {"key":"text","label":"Text","type":"text","def":"TEXT"},
    {"key":"font","label":"Font","type":"select","def":"Sans Bold","options":["Sans","Sans Bold"]},
    {"key":"align","label":"Align","type":"select","options":["left","center","right"],"def":"left"},
    {"key":"bevel","label":"Bevel","type":"range","min":0,"max":1.5,"step":0.05,"def":0},
    {"key":"segments","label":"Segments","type":"range","min":1,"max":120,"step":1,"def":2,"auto":"bevel"},
  ] },
  extrusion: { name: "Scribble", controls: [
    {"key":"mode","label":"Operation","type":"select","def":"extrude","options":["extrude","revolve"]},
    {"key":"depth","label":"Depth (mm)","type":"range","min":0.1,"max":1000,"step":0.1,"def":10},
    {"key":"twist","label":"Twist (°)","type":"range","min":-720,"max":720,"step":1,"def":0},
    {"key":"taper","label":"Top size (%)","type":"range","min":5,"max":300,"step":1,"def":100},
    {"key":"angle","label":"Spin angle (°)","type":"range","min":5,"max":360,"step":1,"def":360},
    {"key":"sides","label":"Smoothness","type":"range","min":6,"max":160,"step":1,"def":64},
  ] },
  bolt: { name: "Bolt", controls: [
    {"key":"diameter","label":"Diameter (mm)","type":"range","min":3,"max":30,"step":0.5,"def":8},
    {"key":"pitch","label":"Thread pitch (mm)","type":"range","min":0.8,"max":5,"step":0.05,"def":1.5},
    {"key":"length","label":"Thread length (mm)","type":"range","min":4,"max":120,"step":1,"def":20},
    {"key":"head","label":"Head","type":"select","options":["hex","round","none"],"def":"hex"},
  ] },
  nut: { name: "Nut", controls: [
    {"key":"diameter","label":"Thread diameter (mm)","type":"range","min":3,"max":30,"step":0.5,"def":8},
    {"key":"pitch","label":"Thread pitch (mm)","type":"range","min":0.8,"max":5,"step":0.05,"def":1.5},
    {"key":"height","label":"Height (mm)","type":"range","min":2,"max":30,"step":0.5,"def":6.5},
    {"key":"clearance","label":"Clearance (mm)","type":"range","min":0,"max":0.8,"step":0.05,"def":0.3},
  ] },
  standoff: { name: "Standoff", controls: [
    {"key":"style","label":"Style","type":"select","options":["hex","round"],"def":"hex"},
    {"key":"outer","label":"Outer size (mm)","type":"range","min":3,"max":40,"step":0.5,"def":8},
    {"key":"hole","label":"Hole diameter (mm)","type":"range","min":0,"max":30,"step":0.1,"def":3.2},
    {"key":"height","label":"Height (mm)","type":"range","min":1,"max":100,"step":0.5,"def":12},
  ] },
  hinge: { name: "Hinge", controls: [
    {"key":"width","label":"Width (mm)","type":"range","min":10,"max":150,"step":1,"def":40},
    {"key":"leaf","label":"Leaf length (mm)","type":"range","min":6,"max":80,"step":1,"def":20},
    {"key":"thickness","label":"Thickness (mm)","type":"range","min":1.2,"max":8,"step":0.1,"def":2.4},
    {"key":"knuckles","label":"Knuckles","type":"range","min":3,"max":9,"step":2,"def":5},
    {"key":"pin","label":"Pin diameter (mm)","type":"range","min":1,"max":6,"step":0.05,"def":1.75},
    {"key":"clearance","label":"Clearance (mm)","type":"range","min":0.1,"max":0.8,"step":0.05,"def":0.3},
  ] },
  snapclip: { name: "Snap Clip", controls: [
    {"key":"length","label":"Arm length (mm)","type":"range","min":5,"max":80,"step":0.5,"def":18},
    {"key":"width","label":"Width (mm)","type":"range","min":2,"max":40,"step":0.5,"def":6},
    {"key":"thickness","label":"Arm thickness (mm)","type":"range","min":0.8,"max":6,"step":0.1,"def":1.6},
    {"key":"hook","label":"Hook height (mm)","type":"range","min":0.4,"max":6,"step":0.1,"def":1.4},
    {"key":"base","label":"Base length (mm)","type":"range","min":0,"max":30,"step":0.5,"def":6},
  ] },
  lidbox: { name: "Box with Lid", controls: [
    {"key":"width","label":"Width (mm)","type":"range","min":10,"max":250,"step":1,"def":60},
    {"key":"depth","label":"Depth (mm)","type":"range","min":10,"max":250,"step":1,"def":40},
    {"key":"height","label":"Height (mm)","type":"range","min":5,"max":200,"step":1,"def":30},
    {"key":"wall","label":"Wall (mm)","type":"range","min":0.8,"max":6,"step":0.1,"def":1.6},
    {"key":"radius","label":"Corner radius (mm)","type":"range","min":0,"max":30,"step":0.5,"def":4},
    {"key":"lip","label":"Lid lip (mm)","type":"range","min":1,"max":20,"step":0.5,"def":4},
    {"key":"clearance","label":"Lid clearance (mm)","type":"range","min":0,"max":1,"step":0.05,"def":0.2},
    {"key":"part","label":"Part","type":"select","options":["both","box","lid"],"def":"both"},
  ] },
  loft: { name: "Loft / Vase", controls: [
    {"key":"from","label":"Bottom outline","type":"select","options":["circle","square","triangle","hexagon","octagon","star"],"def":"square"},
    {"key":"bottom","label":"Bottom size (mm)","type":"range","min":2,"max":300,"step":0.5,"def":30},
    {"key":"to","label":"Top outline","type":"select","options":["circle","square","triangle","hexagon","octagon","star"],"def":"circle"},
    {"key":"top","label":"Top size (mm)","type":"range","min":2,"max":300,"step":0.5,"def":40},
    {"key":"height","label":"Height (mm)","type":"range","min":2,"max":400,"step":0.5,"def":60},
    {"key":"twist","label":"Twist (degrees)","type":"range","min":-360,"max":360,"step":1,"def":0},
    {"key":"bulge","label":"Belly (%)","type":"range","min":-60,"max":150,"step":1,"def":0},
    {"key":"wall","label":"Wall (mm, 0 = solid)","type":"range","min":0,"max":20,"step":0.1,"def":0},
  ] },
  boxshell: { name: "Box Shell", sized: true, controls: [
    {"key":"wall","label":"Wall Thickness","type":"range","min":0.4,"max":50,"step":0.1,"def":2},
    {"key":"radius","label":"Corner Radius","type":"range","min":0,"max":50,"step":0.1,"def":0},
    {"key":"floor","label":"Bottom Thickness","type":"range","min":0,"max":50,"step":0.1,"def":0},
  ] },
  spurgear: { name: "Spur Gear", controls: [
    {"key":"module","label":"Module (tooth size, mm)","type":"range","min":0.5,"max":6,"step":0.05,"def":1.5},
    {"key":"teeth","label":"Teeth","type":"range","min":6,"max":150,"step":1,"def":20},
    {"key":"thickness","label":"Thickness (mm)","type":"range","min":1,"max":80,"step":0.5,"def":6},
    {"key":"bore","label":"Bore (mm)","type":"range","min":0,"max":60,"step":0.1,"def":5},
    {"key":"pressure","label":"Pressure angle (°)","type":"range","min":14.5,"max":25,"step":0.5,"def":20},
    {"key":"helix","label":"Helix angle (°)","type":"range","min":-45,"max":45,"step":1,"def":0},
    {"key":"backlash","label":"Backlash (mm)","type":"range","min":0,"max":0.6,"step":0.01,"def":0.1},
  ] },
  gearrack: { name: "Gear Rack", controls: [
    {"key":"module","label":"Module (tooth size, mm)","type":"range","min":0.5,"max":6,"step":0.05,"def":1.5},
    {"key":"teeth","label":"Teeth","type":"range","min":2,"max":80,"step":1,"def":10},
    {"key":"thickness","label":"Thickness (mm)","type":"range","min":1,"max":80,"step":0.5,"def":6},
    {"key":"base","label":"Base height (mm)","type":"range","min":1,"max":40,"step":0.5,"def":4},
    {"key":"pressure","label":"Pressure angle (°)","type":"range","min":14.5,"max":25,"step":0.5,"def":20},
  ] },
  gridbin: { name: "Grid Bin", controls: [
    {"key":"nx","label":"Width (42 mm units)","type":"range","min":1,"max":6,"step":1,"def":1},
    {"key":"ny","label":"Depth (42 mm units)","type":"range","min":1,"max":6,"step":1,"def":1},
    {"key":"hu","label":"Height (7 mm units)","type":"range","min":2,"max":15,"step":1,"def":3},
    {"key":"wall","label":"Wall (mm)","type":"range","min":0.8,"max":3,"step":0.05,"def":1.2},
    {"key":"lip","label":"Stacking lip","type":"select","options":["yes","no"],"def":"yes"},
    {"key":"magnets","label":"Magnet holes","type":"select","options":["none","6 x 2 mm"],"def":"none"},
  ] },
  gridbase: { name: "Grid Base Plate", controls: [
    {"key":"nx","label":"Width (42 mm units)","type":"range","min":1,"max":8,"step":1,"def":2},
    {"key":"ny","label":"Depth (42 mm units)","type":"range","min":1,"max":8,"step":1,"def":2},
  ] },
  knob: { name: "Knob", controls: [
    {"key":"diameter","label":"Diameter (mm)","type":"range","min":8,"max":100,"step":0.5,"def":30},
    {"key":"height","label":"Height (mm)","type":"range","min":4,"max":60,"step":0.5,"def":14},
    {"key":"flutes","label":"Grip flutes","type":"range","min":0,"max":36,"step":1,"def":8},
    {"key":"shaft","label":"Shaft hole (mm)","type":"range","min":0,"max":20,"step":0.05,"def":6},
    {"key":"shaftType","label":"Shaft","type":"select","options":["D shaft","round","hex"],"def":"D shaft"},
    {"key":"depth","label":"Hole depth (mm)","type":"range","min":2,"max":60,"step":0.5,"def":10},
    {"key":"clearance","label":"Clearance (mm)","type":"range","min":0,"max":0.6,"step":0.05,"def":0.15},
  ] },
  screwhole: { name: "Screw Hole", controls: [
    {"key":"size","label":"Screw","type":"select","options":["M2","M2.5","M3","M4","M5","M6","M8"],"def":"M3"},
    {"key":"head","label":"Top","type":"select","options":["countersunk","counterbore","nut trap","heat-set insert","screw bites in","plain"],"def":"countersunk"},
    {"key":"length","label":"Length (mm)","type":"range","min":2,"max":120,"step":0.5,"def":12},
    {"key":"extra","label":"Extra clearance (mm)","type":"range","min":0,"max":1,"step":0.05,"def":0},
  ] },
  bracket: { name: "Corner Bracket", controls: [
    {"key":"width","label":"Width (mm)","type":"range","min":8,"max":150,"step":1,"def":24},
    {"key":"legA","label":"Bottom leg (mm)","type":"range","min":10,"max":200,"step":1,"def":40},
    {"key":"legB","label":"Upright leg (mm)","type":"range","min":10,"max":200,"step":1,"def":40},
    {"key":"thickness","label":"Thickness (mm)","type":"range","min":1.6,"max":12,"step":0.2,"def":4},
    {"key":"hole","label":"Hole diameter (mm)","type":"range","min":0,"max":12,"step":0.1,"def":4.5},
    {"key":"holes","label":"Holes on each leg","type":"range","min":1,"max":5,"step":1,"def":2},
    {"key":"gusset","label":"Side ribs","type":"select","options":["yes","no"],"def":"yes"},
  ] },
  ventpanel: { name: "Honeycomb Panel", controls: [
    {"key":"width","label":"Width (mm)","type":"range","min":10,"max":300,"step":1,"def":80},
    {"key":"depth","label":"Depth (mm)","type":"range","min":10,"max":300,"step":1,"def":60},
    {"key":"thickness","label":"Thickness (mm)","type":"range","min":0.6,"max":20,"step":0.2,"def":2},
    {"key":"cell","label":"Cell size (mm)","type":"range","min":2,"max":40,"step":0.5,"def":8},
    {"key":"wall","label":"Wall between cells (mm)","type":"range","min":0.6,"max":10,"step":0.1,"def":1.2},
    {"key":"border","label":"Border (mm)","type":"range","min":0,"max":40,"step":0.5,"def":4},
  ] },
  pulley: { name: "Timing Pulley", controls: [
    {"key":"belt","label":"Belt","type":"select","options":["GT2 (2 mm)","GT3 (3 mm)"],"def":"GT2 (2 mm)"},
    {"key":"teeth","label":"Teeth","type":"range","min":10,"max":120,"step":1,"def":20},
    {"key":"width","label":"Belt width (mm)","type":"range","min":3,"max":30,"step":0.5,"def":6},
    {"key":"bore","label":"Bore (mm)","type":"range","min":0,"max":30,"step":0.1,"def":5},
    {"key":"flanges","label":"Flanges","type":"select","options":["both","bottom","none"],"def":"both"},
    {"key":"clearance","label":"Groove clearance (mm)","type":"range","min":0,"max":0.4,"step":0.01,"def":0.08},
  ] },
  coilspring: { name: "Coil Spring", controls: [
    {"key":"outer","label":"Outside diameter (mm)","type":"range","min":4,"max":100,"step":0.5,"def":16},
    {"key":"wire","label":"Wire thickness (mm)","type":"range","min":0.8,"max":10,"step":0.1,"def":2},
    {"key":"length","label":"Length (mm)","type":"range","min":5,"max":200,"step":1,"def":30},
    {"key":"coils","label":"Coils","type":"range","min":1,"max":40,"step":0.5,"def":6},
    {"key":"ends","label":"Ends","type":"select","options":["flat rings","open"],"def":"flat rings"},
  ] },
  enclosure: { name: "Project Box", controls: [
    {"key":"width","label":"Width (mm)","type":"range","min":20,"max":250,"step":1,"def":80},
    {"key":"depth","label":"Depth (mm)","type":"range","min":20,"max":250,"step":1,"def":50},
    {"key":"height","label":"Height (mm)","type":"range","min":8,"max":150,"step":1,"def":25},
    {"key":"wall","label":"Wall (mm)","type":"range","min":1.2,"max":5,"step":0.1,"def":2},
    {"key":"radius","label":"Corner radius (mm)","type":"range","min":0,"max":20,"step":0.5,"def":3},
    {"key":"screw","label":"Lid screws","type":"select","options":["M2.5","M3","M4"],"def":"M3"},
    {"key":"clearance","label":"Lid clearance (mm)","type":"range","min":0,"max":0.8,"step":0.05,"def":0.2},
    {"key":"part","label":"Part","type":"select","options":["both","box","lid"],"def":"both"},
  ] },
  wallhook: { name: "Wall Hook", controls: [
    {"key":"width","label":"Width (mm)","type":"range","min":6,"max":80,"step":1,"def":18},
    {"key":"height","label":"Plate height (mm)","type":"range","min":20,"max":200,"step":1,"def":55},
    {"key":"reach","label":"Hook opening (mm)","type":"range","min":4,"max":80,"step":1,"def":16},
    {"key":"thickness","label":"Thickness (mm)","type":"range","min":2,"max":12,"step":0.2,"def":4},
    {"key":"tip","label":"Tip height (mm)","type":"range","min":0,"max":60,"step":1,"def":10},
    {"key":"hole","label":"Screw hole (mm)","type":"range","min":0,"max":8,"step":0.1,"def":4},
    {"key":"holes","label":"Screw holes","type":"range","min":1,"max":3,"step":1,"def":2},
  ] },
  cableclip: { name: "Cable Clip", controls: [
    {"key":"cable","label":"Cable diameter (mm)","type":"range","min":2,"max":40,"step":0.5,"def":6},
    {"key":"wall","label":"Wall (mm)","type":"range","min":1,"max":5,"step":0.1,"def":1.6},
    {"key":"width","label":"Width (mm)","type":"range","min":4,"max":40,"step":0.5,"def":10},
    {"key":"gap","label":"Opening (% of the cable)","type":"range","min":30,"max":95,"step":5,"def":70},
    {"key":"tab","label":"Screw tab length (mm)","type":"range","min":0,"max":40,"step":1,"def":10},
    {"key":"hole","label":"Screw hole (mm)","type":"range","min":0,"max":6,"step":0.1,"def":3.4},
  ] },
};
