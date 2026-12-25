import {
  AmbientLight, BackSide, Box3, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Euler, HemisphereLight, Float32BufferAttribute, Group,
  LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  Matrix4, PointLight, Raycaster,
  RepeatWrapping, Scene, ShadowMaterial, SphereGeometry, SRGBColorSpace, Texture, TorusGeometry, Vector2, Vector3, WebGLRenderer, type WebGLRenderTarget, type Material,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { designFacePalette } from "../create/appearance";
import type { ObjectNode, Vec3 } from "../create/design";
import { objectGeometry, objectMatrix, type MeshData } from "../geometry/mesh";

export const showPlaces = { room: "Drawing room", desk: "Desk", kitchen: "Kitchen", wall: "On a wall", garden: "Outdoors", photo: "My own photo" } as const;
export type ShowPlace = keyof typeof showPlaces;
export const showFinishes = { matte: "Matte", silk: "Silky", shiny: "Shiny", clear: "See-through" } as const;
export type ShowFinish = keyof typeof showFinishes;
export const showThings = { phone: "Phone", watch: "Watch", earbuds: "Earbuds", keys: "Keys" } as const;
export type ShowThing = keyof typeof showThings;
export type ShowItem = { id: string; object: ObjectNode; mesh?: MeshData; color: string };
/** One view of the design. Positions are offsets from the finished design, in millimetres. */
export type ShowState = {
  mode: "place" | "pieces"; place: ShowPlace; finish: ShowFinish; color?: string; props: boolean; turn: number;
  photo?: { image: HTMLImageElement; x: number; y: number };
  offsets?: ReadonlyMap<string, Vec3>; hidden?: ReadonlySet<string>; faint?: ReadonlySet<string>;
};
export const savedPicture = { width: 1600, height: 1200 };

const finishes: Record<ShowFinish, object> = {
  matte: { roughness: 0.62, clearcoat: 0 }, silk: { roughness: 0.34, clearcoat: 0.25, sheen: 0.6, sheenRoughness: 0.4 },
  shiny: { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 }, clear: { roughness: 0.18, clearcoat: 0.6, transparent: true, opacity: 0.45 },
};

// Same picture every time, on every computer.
function random(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}
function paint(width: number, height: number, draw: (context: CanvasRenderingContext2D, next: () => number) => void, repeat: [number, number]) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext("2d")!, random(7));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(...repeat);
  texture.anisotropy = 8;
  return texture;
}
const wood = (base: string, dark: string, planks: number, repeat: [number, number]) => paint(1024, 1024, (context, next) => {
  const size = 1024 / planks;
  for (let plank = 0; plank < planks; plank++) {
    context.fillStyle = base; context.fillRect(0, plank * size, 1024, size);
    context.save(); context.beginPath(); context.rect(0, plank * size, 1024, size); context.clip();
    for (let line = 0; line < 150 / planks + 12; line++) {
      const y = plank * size + next() * size, bend = (next() - 0.5) * 16;
      context.strokeStyle = dark; context.globalAlpha = 0.03 + next() * 0.09; context.lineWidth = 0.6 + next() * 3;
      context.beginPath(); context.moveTo(0, y); context.bezierCurveTo(340, y + bend, 680, y - bend, 1024, y); context.stroke();
    }
    context.globalAlpha = planks > 1 ? 0.75 : 0; context.fillStyle = dark; context.fillRect(0, plank * size, 1024, 4);
    context.restore();
  }
}, repeat);
const speckle = (base: string, marks: string[], count: number, radius: number, repeat: [number, number]) => paint(512, 512, (context, next) => {
  context.fillStyle = base; context.fillRect(0, 0, 512, 512);
  for (let i = 0; i < count; i++) {
    context.fillStyle = marks[Math.floor(next() * marks.length)]; context.globalAlpha = 0.15 + next() * 0.45;
    context.beginPath(); context.arc(next() * 512, next() * 512, next() * radius, 0, 7); context.fill();
  }
}, repeat);
const tiles = (repeat: [number, number]) => paint(512, 256, context => {
  context.fillStyle = "#cfd4d2"; context.fillRect(0, 0, 512, 256);
  context.fillStyle = "#f4f6f4";
  for (const [x, y] of [[4, 4], [260, 4], [-252 + 128, 132], [132, 132], [388, 132]]) context.fillRect(x, y, 248, 120);
}, repeat);

const solid = (color: string, roughness = 0.6, extra: object = {}) => new MeshStandardMaterial({ color, roughness, ...extra });
const upright = (geometry: BufferGeometry) => geometry.rotateX(Math.PI / 2);
function add(group: Object3D, geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

/** Everyday things at their true size, so the design's size is easy to judge. */
function mug() {
  const group = new Group(), glaze = solid("#3f6f8f", 0.25);
  const outline = [[0, 0], [37, 0], [41, 4], [41, 95], [38, 95], [38, 6], [0, 6]].map(([x, y]) => new Vector2(x, y));
  add(group, upright(new LatheGeometry(outline, 48)), glaze).material.side = DoubleSide;
  add(group, new CircleGeometry(38, 48), solid("#3b2417", 0.2), 0, 0, 80);
  add(group, upright(new TorusGeometry(25, 5.5, 14, 32, Math.PI)).rotateY(Math.PI / 2), glaze, 40, 0, 50);
  return group;
}
function phone() {
  const group = new Group();
  add(group, new RoundedBoxGeometry(72, 148, 8, 4, 4), solid("#23262b", 0.35), 0, 0, 4);
  add(group, new PlaneGeometry(66, 142), solid("#0c1220", 0.08), 0, 0, 8.1);
  return group;
}
function phoneInUse() {
  const group = phone();
  const screen = paint(330, 710, context => {
    const sky = context.createLinearGradient(0, 0, 330, 710);
    sky.addColorStop(0, "#23406e"); sky.addColorStop(0.55, "#b0667f"); sky.addColorStop(1, "#f0b277");
    context.fillStyle = sky; context.fillRect(0, 0, 330, 710);
    context.fillStyle = "#fff"; context.textAlign = "center";
    context.font = "600 92px sans-serif"; context.fillText("10:09", 165, 190);
    context.globalAlpha = 0.28;
    context.beginPath(); context.roundRect(24, 500, 282, 76, 20); context.roundRect(24, 590, 282, 76, 20); context.fill();
  }, [1, 1]);
  const glass = group.children[1] as Mesh<BufferGeometry, MeshStandardMaterial>;
  glass.material.setValues({ color: 0, emissive: "#ffffff", emissiveMap: screen, map: screen, emissiveIntensity: 0.85 });
  return group;
}
function watch() {
  const group = new Group(), strap = solid("#3a4a5c", 0.75);
  add(group, upright(new CylinderGeometry(20, 21, 9, 48)), solid("#c9ccd1", 0.25, { metalness: 0.8 }), 0, 0, 4.5);
  add(group, new CircleGeometry(18.5, 48), solid("#10141b", 0.1), 0, 0, 9.1);
  for (const side of [-1, 1]) {
    // The strap hangs down from both sides of the watch.
    const band = add(group, new RoundedBoxGeometry(20, 62, 2.6, 2, 1.2), strap, 0, side * 45, -7);
    band.rotation.x = -side * 0.42;
  }
  for (const [turn, length] of [[0.9, 10], [-0.95, 14]] as const) {
    const hand = add(group, new BoxGeometry(1.3, length, 0.4).translate(0, length / 2, 0), solid("#ffffff", 0.4), 0, 0, 9.4);
    hand.rotation.z = turn;
  }
  return group;
}
function earbuds() {
  const group = new Group();
  add(group, new RoundedBoxGeometry(60, 46, 22, 6, 10), solid("#f7f7f5", 0.18), 0, 0, 11);
  add(group, new BoxGeometry(56.6, 43.4, 0.5), solid("#b9bbbb", 0.5), 0, 0, 15);
  return group;
}
function keys() {
  const group = new Group(), metal = solid("#c8b176", 0.35, { metalness: 0.75 });
  add(group, new TorusGeometry(13, 1.3, 10, 36), solid("#c5c8cc", 0.3, { metalness: 0.8 }), 0, 0, 1.6);
  for (const turn of [0.5, 1.15]) {
    const key = new Group();
    add(key, upright(new CylinderGeometry(11, 11, 2.2, 28)), metal, 0, -21, 1.4);
    add(key, new BoxGeometry(7, 34, 2.2), metal, 0, -44, 1.4);
    for (const y of [-46, -52, -57]) add(key, new BoxGeometry(4, 3, 2.2), metal, 4.5, y, 1.4);
    key.rotation.z = turn; key.position.z = turn > 1 ? 2.3 : 0;
    group.add(key);
  }
  return group;
}
const makeThing: Record<ShowThing, () => Group> = { phone: phoneInUse, watch, earbuds, keys };
const phoneHeight = 148;
const thingReach: Record<ShowThing, number> = { phone: 36, watch: 19, earbuds: 24, keys: 12 };

/** A sitting room around a low table. Everything is at true size, and the table top is at zero. */
function drawingRoom(room: Group, tableBack: number) {
  const floorZ = -430, wallY = tableBack + 1850;
  const quiet = (mesh: Mesh) => { mesh.castShadow = false; return mesh; };
  const top = solid("#ffffff", 0.4, { map: wood("#9c6a41", "#4d2c16", 1, [1.6, 0.8]) }), dark = solid("#4a3020", 0.55);
  // Box-shaped, because the wood picture follows its faces.
  add(room, new BoxGeometry(1300, 640, 34), top, 0, tableBack - 320, -17);
  for (const x of [-590, 590]) for (const y of [-580, -60]) add(room, new BoxGeometry(46, 46, 396), dark, x, tableBack + y, floorZ + 198);
  quiet(add(room, new PlaneGeometry(9000, 9000), solid("#ffffff", 0.6, { map: wood("#c79f74", "#7d5633", 6, [7, 7]) }), 0, 0, floorZ));
  quiet(add(room, new BoxGeometry(2700, 1900, 14), solid("#ffffff", 1, { map: speckle("#b9583f", ["#d98a5f", "#8f3e2e", "#e9c08d"], 1500, 5, [5, 4]) }), 0, tableBack + 100, floorZ + 7));
  quiet(add(room, new PlaneGeometry(9000, 5200).rotateX(Math.PI / 2), solid("#e9dfcd", 0.95), 0, wallY, floorZ + 2600));
  add(room, new BoxGeometry(9000, 24, 120), solid("#fbf8f1", 0.6), 0, wallY - 12, floorZ + 60);
  // Sofa with cushions
  const cloth = solid("#5f7f86", 0.95), pad = solid("#6b8d94", 0.95), sofaY = tableBack + 980;
  const soft = (w: number, d: number, h: number, x: number, y: number, z: number, material = cloth, radius = 45) =>
    add(room, new RoundedBoxGeometry(w, d, h, 5, radius), material, x, y, floorZ + z);
  soft(2100, 850, 260, 0, sofaY, 220); soft(2100, 230, 640, 0, sofaY + 330, 500);
  for (const x of [-1000, 1000]) soft(220, 850, 460, x, sofaY, 350);
  for (const x of [-450, 450]) { soft(870, 640, 170, x, sofaY - 90, 420, pad, 60); soft(850, 190, 430, x, sofaY + 190, 690, pad, 80); }
  for (const [x, color, turn] of [[-640, "#d9a441", 0.25], [-300, "#e8ddc8", -0.12], [660, "#b9583f", -0.25]] as const) {
    const cushion = soft(400, 130, 400, x, sofaY + 30, 680, solid(color, 0.95), 60);
    cushion.rotation.set(-0.22, turn, 0);
  }
  // Pictures above the sofa
  for (const [x, scale] of [[-430, 2.3], [230, 1.7]] as const) { const art = picture(); art.scale.setScalar(scale); art.position.set(x, wallY, floorZ + 1630); room.add(art); }
  // Floor lamp and a plant
  const brass = solid("#b08d4f", 0.35, { metalness: 0.7 }), lampX = 1380, lampY = tableBack + 1350;
  add(room, upright(new CylinderGeometry(150, 160, 26, 40)), brass, lampX, lampY, floorZ + 13);
  add(room, upright(new CylinderGeometry(12, 12, 1450, 16)), brass, lampX, lampY, floorZ + 740);
  quiet(add(room, upright(new CylinderGeometry(150, 230, 300, 40, 1, true)), solid("#fff3d9", 0.9, { side: DoubleSide, emissive: "#ffd48a", emissiveIntensity: 0.75 }), lampX, lampY, floorZ + 1500));
  const glow = new PointLight("#ffca82", 1.6e6, 3800, 2);
  glow.position.set(lampX, lampY - 60, floorZ + 1450);
  room.add(glow);
  const pot = plant(); pot.scale.setScalar(5); pot.position.set(-1480, tableBack + 1250, floorZ); room.add(pot);
}
function books() {
  const group = new Group();
  for (const [index, color] of ["#b5533c", "#e3dccb", "#44604f"].entries()) {
    const book = new Group(), width = 150 - index * 8;
    add(book, new RoundedBoxGeometry(width, 210 - index * 8, 22, 2, 2), solid(color, 0.7), 0, 0, 11);
    add(book, new BoxGeometry(width - 4, 206 - index * 8, 17), solid("#f3eee2", 0.9), 3, 0, 11);
    book.position.z = index * 22; book.rotation.z = (index - 1) * 0.09;
    group.add(book);
  }
  return group;
}
function plant() {
  const group = new Group(), leaf = solid("#4c7d4a", 0.65, { side: DoubleSide }), next = random(11);
  const pot = [[0, 0], [38, 0], [52, 88], [55, 88], [55, 98], [48, 98], [46, 84], [0, 84]].map(([x, y]) => new Vector2(x, y));
  add(group, upright(new LatheGeometry(pot, 40)), solid("#c0714c", 0.85, { side: DoubleSide }));
  for (let i = 0; i < 26; i++) {
    const blade = new SphereGeometry(1, 12, 8), length = 38 + next() * 34;
    blade.scale(9 + next() * 5, 1.4, length / 1.4).translate(0, 0, length / 1.6);
    const item = add(group, blade, leaf, 0, 0, 82);
    item.rotation.copy(new Euler(0.15 + next() * 0.95, 0, next() * Math.PI * 2, "ZXY"));
  }
  return group;
}
function jar() {
  const group = new Group();
  add(group, upright(new CylinderGeometry(42, 42, 120, 40)), solid("#d8b36a", 0.8), 0, 0, 62);
  add(group, upright(new CylinderGeometry(46, 46, 132, 40)), new MeshStandardMaterial({ color: "#eaf4f4", roughness: 0.05, transparent: true, opacity: 0.28 }), 0, 0, 67).castShadow = false;
  add(group, upright(new CylinderGeometry(47, 47, 20, 40)), solid("#8a5a34", 0.7), 0, 0, 142);
  return group;
}
function picture() {
  const group = new Group();
  add(group, new BoxGeometry(210, 14, 297), solid("#2f2a26", 0.5), 0, -7, 0);
  add(group, new BoxGeometry(186, 2, 273), solid("#f5f1e8", 0.9), 0, -15, 0);
  for (const [x, z, r, color] of [[-20, 30, 48, "#dd8a5b"], [32, -20, 38, "#5f8a8b"], [-14, -52, 26, "#e4c36a"]] as const)
    add(group, new CircleGeometry(r, 40).rotateX(Math.PI / 2), solid(color, 0.9), x, -16.2 - r / 100, z);
  return group;
}
function lightSwitch() {
  const group = new Group();
  add(group, new RoundedBoxGeometry(86, 9, 86, 3, 3), solid("#fbfbf8", 0.35), 0, -4.5, 0);
  add(group, new RoundedBoxGeometry(34, 6, 52, 2, 2), solid("#ffffff", 0.3), 0, -10, 0).rotation.x = 0.07;
  return group;
}

/** Adds the room and returns the everyday things in it, first one to the right of the design. */
function buildPlace(place: ShowPlace, room: Group, backWall: number): Object3D[] {
  const floor = (map: Texture, width: number, depth: number, roughness: number) => {
    const mesh = add(room, new BoxGeometry(width, depth, 40), solid("#ffffff", roughness, { map }), 0, backWall - depth / 2, -20);
    mesh.castShadow = false;
  };
  const wall = (material: MeshStandardMaterial) => {
    add(room, new PlaneGeometry(9000, 6000).rotateX(Math.PI / 2), material, 0, backWall, 0).castShadow = false;
  };
  if (place === "room") { drawingRoom(room, backWall); return [mug(), books()]; }
  if (place === "desk") {
    floor(wood("#c89a66", "#7a4c25", 1, [2, 1]), 3000, 1500, 0.45); wall(solid("#dfe3e2", 0.95));
    return [mug(), books(), phone()];
  }
  if (place === "kitchen") {
    floor(speckle("#e9e7e2", ["#b7b2a8", "#cfcac0", "#8f8a82"], 900, 3.2, [8, 4]), 3000, 1500, 0.25);
    wall(solid("#ffffff", 0.2, { map: tiles([30, 40]) }));
    return [mug(), jar(), plant()];
  }
  if (place === "garden") {
    floor(wood("#a98560", "#4f3620", 5, [3, 2]), 3000, 1700, 0.8);
    return [plant(), mug(), phone()];
  }
  wall(solid("#d9ddd3", 0.95, { map: speckle("#f1f1ec", ["#ffffff", "#e3e3dc"], 700, 5, [20, 14]) }));
  return [lightSwitch(), picture()];
}

function clear(object: Object3D) {
  object.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of [node.material].flat() as MeshStandardMaterial[]) { material.map?.dispose(); material.dispose(); }
  });
  object.clear();
}

/** Computers without a graphics chip draw everything on the processor, which is many times slower. */
function drawsOnProcessor() {
  const gl = document.createElement("canvas").getContext("webgl2"), info = gl?.getExtension("WEBGL_debug_renderer_info");
  const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(name);
}

export function createShowcase(host: HTMLElement, items: readonly ShowItem[]) {
  const slow = drawsOnProcessor();
  const renderer = new WebGLRenderer({ antialias: !slow, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // Looking around does not change the shadows, so they are drawn again only when something moves.
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = NeutralToneMapping;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute("role", "img");
  renderer.domElement.setAttribute("aria-label", "Picture of your design. Drag to look around, scroll to zoom.");
  host.append(renderer.domElement);
  const scene = new Scene(), camera = new PerspectiveCamera(32, 1, 1, 20_000);
  camera.up.set(0, 0, 1);
  let environment: WebGLRenderTarget | undefined;
  if (slow) scene.add(new HemisphereLight("#ffffff", "#b9a890", 2.3));
  else {
    const studio = new RoomEnvironment(), maker = new PMREMGenerator(renderer);
    environment = maker.fromScene(studio, 0.04);
    studio.dispose(); maker.dispose();
    scene.environment = environment.texture;
  }
  scene.environmentIntensity = 0.55;
  scene.environmentRotation.set(Math.PI / 2, 0, 0);
  const ambient = new AmbientLight("#ffffff", 0.12), sun = new DirectionalLight("#fff3e2", 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(slow ? 1024 : 2048);
  sun.shadow.radius = 4;
  scene.add(ambient, sun, sun.target);
  const room = new Group(), things = new Group(), turned = new Group();
  scene.add(room, things, turned);
  const placed = new Map<ShowThing, Group>(), ray = new Raycaster();

  const models = new Map(items.map(item => {
    const geometry = objectGeometry(item.object, item.mesh);
    if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
    const matrix = objectMatrix(item.object.transform);
    const palette = item.mesh?.groupFaceMembers && !geometry.index && designFacePalette(item.object, item.color);
    if (palette && item.mesh?.groupFaceMembers) {
      const values = new Float32Array(item.mesh.groupFaceMembers.length * 9);
      item.mesh.groupFaceMembers.forEach((member, face) => {
        const color = new Color(palette[member] ?? palette[0]);
        for (let vertex = 0; vertex < 3; vertex++) color.toArray(values, face * 9 + vertex * 3);
      });
      geometry.setAttribute("color", new Float32BufferAttribute(values, 3));
    }
    const mesh = new Mesh<BufferGeometry, MeshStandardMaterial>(geometry, slow ? new MeshStandardMaterial() : new MeshPhysicalMaterial());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.applyMatrix4(matrix);
    turned.add(mesh);
    return [item.id, { mesh, home: mesh.position.clone(), item, painted: Boolean(palette) }] as const;
  }));
  turned.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(turned, true);
  const size = bounds.getSize(new Vector3()), middle = bounds.getCenter(new Vector3());
  // The design turns about its own centre and stands on the table.
  for (const model of models.values()) { model.home.sub(new Vector3(middle.x, middle.y, bounds.min.z)); model.mesh.position.copy(model.home); }

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI * 0.94;
  let state: ShowState | undefined, builtRoom = "", photoTexture: Texture | undefined, photoSource: HTMLImageElement | undefined, frame = 0, framed = "";
  let currentRadius = size.length() / 2;

  function fitPhoto(width: number, height: number) {
    if (!photoTexture || !photoSource) return;
    const view = width / height, own = photoSource.naturalWidth / photoSource.naturalHeight;
    photoTexture.repeat.set(Math.min(1, view / own), Math.min(1, own / view));
    photoTexture.offset.set((1 - photoTexture.repeat.x) / 2, (1 - photoTexture.repeat.y) / 2);
  }
  function aim(width: number, height: number) {
    camera.aspect = width / height;
    const photo = state?.mode === "place" && state.place === "photo" ? state.photo : undefined;
    if (photo) camera.setViewOffset(width, height, -photo.x * width, photo.y * height, width, height); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    fitPhoto(width, height);
  }
  let detail = slow ? 0.6 : Math.min(devicePixelRatio, 2), measured = 0;
  function draw() {
    frame = 0;
    const start = performance.now();
    renderer.render(scene, camera);
    if (measured >= 3) return;
    // The first pictures show how fast this computer draws. Slow ones get a coarser picture; saved pictures keep full detail.
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    if (++measured > 1 && performance.now() - start > 180 && detail > 0.5) { detail = Math.max(0.5, detail * 0.6); measured = 1; resize(); }
  }
  const later = () => { frame ||= requestAnimationFrame(draw); };
  const moved = () => { renderer.shadowMap.needsUpdate = true; later(); };
  function resize() {
    const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(detail);
    renderer.setSize(width, height);
    aim(width, height);
    later();
  }
  function look() {
    if (!state) return;
    camera.fov = state.mode === "place" && state.place === "room" ? 46 : 32;
    const radius = Math.max(currentRadius, 12), wall = state.mode === "place" && state.place === "wall";
    const sitting = state.mode === "place" && state.place === "room";
    const target = new Vector3(0, 0, state.mode === "pieces" ? currentMiddle.z : size.z * 0.45);
    if (state.mode === "pieces") target.copy(currentMiddle);
    // Leaves some of the room in view around the design.
    const around = state.mode === "pieces" ? 1.1 : state.place === "photo" ? 1.5 : sitting ? 2.15 : 1.45;
    if (sitting) target.z += radius * 0.75;
    const distance = radius * around / Math.sin(camera.fov * Math.PI / 360) / Math.min(1, camera.aspect);
    const direction = wall ? new Vector3(-0.45, -1, 0.22) : sitting ? new Vector3(-0.24, -1, 0.24) : new Vector3(-0.42, -1, 0.5);
    camera.position.copy(direction.normalize().multiplyScalar(distance)).add(target);
    camera.near = distance / 100; camera.far = distance * 40 + 10_000;
    camera.updateProjectionMatrix();
    controls.target.copy(target);
    controls.minDistance = radius * 0.5; controls.maxDistance = distance * 5;
    controls.update();
  }
  const currentMiddle = new Vector3();

  function show(next: ShowState) {
    const previous = state;
    state = next;
    turned.rotation.z = next.mode === "place" ? next.turn * Math.PI / 180 : 0;
    for (const [id, { mesh, home, item, painted }] of models) {
      const offset = next.offsets?.get(id);
      mesh.position.copy(home);
      if (offset) mesh.position.add(new Vector3(...offset));
      mesh.visible = !next.hidden?.has(id);
      const faint = next.faint?.has(id) ?? false, material = mesh.material;
      const look = { roughness: 0.6, clearcoat: 0, clearcoatRoughness: 0, sheen: 0, transparent: false, opacity: 1, ...finishes[next.finish] };
      material.setValues(slow ? { roughness: look.roughness, transparent: look.transparent, opacity: look.opacity } : look);
      if (faint) material.setValues({ transparent: true, opacity: 0.1 });
      material.depthWrite = !faint;
      material.vertexColors = painted && !next.color;
      material.color.set(next.color ?? (painted ? "#ffffff" : item.color));
      material.side = next.finish === "clear" ? DoubleSide : material.side;
      material.needsUpdate = true;
      mesh.castShadow = !faint;
    }
    for (const thing of placed.values()) thing.visible = next.mode === "place";
    turned.updateMatrixWorld(true);
    const area = new Box3();
    for (const { mesh } of models.values()) area.expandByObject(mesh, true);
    const wall = next.mode === "place" && next.place === "wall";
    const gap = Math.max(40, size.y * 0.3);
    const roomKey = next.mode === "place" ? next.place : "plain";
    const backWall = wall ? area.max.y : next.place === "room" ? area.max.y + 150 : area.max.y + gap + 170;
    if (builtRoom !== `${roomKey}/${Math.round(backWall)}`) {
      builtRoom = `${roomKey}/${Math.round(backWall)}`;
      clear(room); clear(things);
      things.position.set(0, 0, 0);
      scene.background = null;
      sun.color.set(next.place === "garden" && next.mode === "place" ? "#fff0d6" : "#fff6ea");
      if (next.mode === "pieces" || next.place === "photo") {
        const ground = add(room, new PlaneGeometry(20_000, 20_000), new ShadowMaterial({ opacity: next.mode === "pieces" ? 0.18 : 0.38 }));
        ground.castShadow = false;
        scene.background = new Color("#eceeee");
      } else {
        scene.background = new Color(next.place === "garden" ? "#cfe3ea" : next.place === "room" ? "#e9dfcd" : "#dfe3e2");
        if (next.place === "garden") {
          const sky = paint(8, 512, context => {
            const shade = context.createLinearGradient(0, 0, 0, 512);
            shade.addColorStop(0, "#8fbfdc"); shade.addColorStop(0.49, "#dcebee"); shade.addColorStop(0.51, "#a9bf93"); shade.addColorStop(1, "#6d8a57");
            context.fillStyle = shade; context.fillRect(0, 0, 8, 512);
          }, [1, 1]);
          const dome = add(room, new SphereGeometry(6000, 32, 24).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: 0, emissive: "#ffffff", emissiveMap: sky, map: sky, side: BackSide }));
          dome.castShadow = dome.receiveShadow = false;
        }
        const everyday = buildPlace(next.place, room, backWall);
        everyday.forEach((thing, index) => {
          const box = new Box3().setFromObject(thing), width = box.max.x - box.min.x, side = index % 2 ? -1 : 1;
          const reach = side > 0 ? area.max.x : -area.min.x;
          const away = Math.max(18, size.x * 0.12) + (index === 2 ? 130 : 0);
          const x = side * (reach + away + width / 2) - (box.max.x + box.min.x) / 2;
          if (wall) thing.position.set(x, backWall, size.z / 2 + (index ? 40 : 0));
          else thing.position.set(x, index === 1 ? backWall - (next.place === "room" ? 170 : 120) : index === 2 ? area.min.y + 40 : 0, 0);
          if (!wall && index === 2) thing.rotation.z = -0.25;
          things.add(thing);
        });
      }
    }
    things.visible = next.props;
    if (next.mode === "place" && next.place === "photo" && next.photo) {
      if (photoSource !== next.photo.image) {
        photoTexture?.dispose();
        photoSource = next.photo.image;
        photoTexture = new Texture(photoSource);
        photoTexture.colorSpace = SRGBColorSpace;
        photoTexture.needsUpdate = true;
      }
      scene.background = photoTexture ?? null;
    } else if (scene.background === photoTexture) scene.background = new Color("#eceeee");

    // Frame everything that this view can reach, so the picture does not jump between steps.
    const seen = new Box3();
    for (const { mesh } of models.values()) if (mesh.visible) seen.expandByObject(mesh, true);
    const frameKey = `${next.mode}/${next.mode === "place" ? next.place : ""}`;
    if (framed !== frameKey) {
      framed = frameKey;
      const whole = next.mode === "pieces" || seen.isEmpty() ? area : seen;
      currentRadius = whole.getSize(new Vector3()).length() / 2;
      whole.getCenter(currentMiddle);
      const reach = Math.max(currentRadius * 1.7, 320);
      sun.position.set(-reach * 0.9, -reach * 1.1, reach * 1.9);
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 6 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.normalBias = reach / 700;
      resize(); look();
    } else if (previous?.photo !== next.photo) resize();
    moved();
  }

  controls.addEventListener("change", later);
  const watcher = new ResizeObserver(resize);
  watcher.observe(host);

  /** The surface of the design under a point on the screen. */
  function surfaceAt(clientX: number, clientY: number) {
    const area = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new Vector2((clientX - area.left) / area.width * 2 - 1, 1 - (clientY - area.top) / area.height * 2), camera);
    return ray.intersectObjects([...models.values()].map(({ mesh }) => mesh), false)[0];
  }
  /** Rests a thing where the person clicked. Phones lean on upright faces and slide down until something holds them. */
  function put(kind: ShowThing, clientX: number, clientY: number) {
    const hit = surfaceAt(clientX, clientY);
    if (!hit?.face) return false;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const lying = kind !== "phone";
    if (normal.dot(ray.ray.direction) > 0) normal.negate();
    const flat = lying || normal.z > 0.9;
    if (lying) normal.set(0, 0, 1);
    const up = flat ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
    up.addScaledVector(normal, -up.dot(normal));
    if (up.lengthSq() < 1e-6) up.set(0, 1, 0);
    up.normalize();
    const spot = hit.point.clone();
    if (lying) {
      // Small things lie flat on the highest surface under them, so a watch sits on a ring instead of falling into it.
      const heights: number[] = [], reach = thingReach[kind];
      for (const part of [0, 0.5, 1]) for (let turn = 0; turn < (part ? 12 : 1); turn++) {
        const angle = turn * Math.PI / 6;
        ray.set(new Vector3(spot.x + Math.cos(angle) * reach * part, spot.y + Math.sin(angle) * reach * part, hit.point.z + 45), new Vector3(0, 0, -1));
        const under = ray.intersectObjects([...models.values()].map(({ mesh }) => mesh), false)[0];
        if (under) heights.push(under.point.z);
      }
      spot.z = Math.max(spot.z, ...heights);
    }
    if (!flat && kind === "phone") {
      const from = spot.clone().addScaledVector(normal, 4);
      const rests = [-30, -15, 0, 15, 30].flatMap(side => {
        ray.set(from.clone().addScaledVector(new Vector3().crossVectors(up, normal), side), up.clone().negate());
        const under = ray.intersectObjects([...models.values()].map(({ mesh }) => mesh), false).find(item => item.distance > 0.5);
        return under ? [under.distance] : [];
      });
      spot.addScaledVector(up, phoneHeight / 2 - Math.min(...rests, from.z / Math.max(up.z, 0.05)));
    }
    take(kind);
    const thing = makeThing[kind]();
    const world = new Matrix4().makeBasis(new Vector3().crossVectors(up, normal), up, normal).setPosition(spot.addScaledVector(normal, 0.2));
    turned.updateMatrixWorld(true);
    turned.add(thing);
    thing.applyMatrix4(turned.matrixWorld.clone().invert().multiply(world));
    placed.set(kind, thing);
    moved();
    return true;
  }
  function take(kind: ShowThing) {
    const thing = placed.get(kind);
    if (!thing) return;
    turned.remove(thing); clear(thing); placed.delete(kind);
    moved();
  }

  return {
    show, put, take,
    /** Frames the pieces that can be seen now. */
    fit() {
      const seen = new Box3();
      for (const { mesh } of models.values()) if (mesh.visible && mesh.material.opacity > 0.2) seen.expandByObject(mesh, true);
      if (seen.isEmpty()) return;
      if (state?.mode === "pieces") { currentRadius = seen.getSize(new Vector3()).length() / 2; seen.getCenter(currentMiddle); }
      look(); later();
    },
    async picture(): Promise<Uint8Array> {
      const { width, height } = savedPicture;
      try {
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        aim(width, height);
        renderer.render(scene, camera);
        const blob = await new Promise<Blob>((resolve, reject) => renderer.domElement.toBlob(value =>
          value ? resolve(value) : reject(new Error("The picture could not be made.")), "image/png"));
        return new Uint8Array(await blob.arrayBuffer());
      } finally { resize(); }
    },
    dispose() {
      if (frame) cancelAnimationFrame(frame);
      watcher.disconnect(); controls.dispose();
      clear(room); clear(things); clear(turned);
      photoTexture?.dispose(); environment?.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
}
export type Showcase = ReturnType<typeof createShowcase>;
