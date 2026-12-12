import { createPrimitive, type ObjectNode, type Primitive, type Project, type Quaternion, type Vec3 } from "./design";

type Member = { primitive: Primitive; size: Vec3; at: Vec3; rotation?: Quaternion; hole?: true; text?: string };
const object = (primitive: Primitive, size: Vec3, at: Vec3, options: Omit<Member, "primitive" | "size" | "at"> = {}): Member =>
  ({ primitive, size, at, ...options });
const cutter = (primitive: Primitive, size: Vec3, at: Vec3) => object(primitive, size, at, { hole: true });
const aboutX: Quaternion = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];

const diePips: Vec3[] = [
  [0, 0, 20], [-5, -10, 5], [5, -10, 15], [-5, 10, 5], [0, 10, 10], [5, 10, 15],
  [10, -5, 5], [10, 5, 5], [10, -5, 15], [10, 5, 15],
  [-10, -5, 5], [-10, 5, 5], [-10, 0, 10], [-10, -5, 15], [-10, 5, 15],
  [-5, -5, 0], [-5, 0, 0], [-5, 5, 0], [5, -5, 0], [5, 0, 0], [5, 5, 0],
];
export const starterPresets: { id: string; name: string; members: Member[] }[] = [
  { id: "bolt", name: "Bolt Starter", members: [
    object("hexagonalPrism", [18, 16, 6], [0, 0, 3]), object("cylinder", [9, 9, 21], [0, 0, 15]),
  ] },
  { id: "dice", name: "Die", members: [
    object("roundedBox", [20, 20, 20], [0, 0, 10]), ...diePips.map(at => cutter("sphere", [3.6, 3.6, 3.6], at)),
  ] },
  { id: "mug", name: "Mug", members: [
    object("cylinder", [28, 28, 25], [0, 0, 12.5]), object("torus", [19, 19, 4.5], [19, 0, 13], { rotation: aboutX }),
    cutter("cylinder", [23, 23, 25], [0, 0, 15]),
  ] },
  { id: "name-tag", name: "Name Tag", members: [
    object("roundedSlot", [45, 16, 3], [0, 0, 1.5]), cutter("cylinder", [4, 4, 7], [-16, 0, 1.5]),
    object("text", [23, 6, 1.5], [4, 0, 3.4], { text: "NAME" }),
  ] },
  { id: "house", name: "House", members: [
    object("box", [28, 20, 16], [0, 0, 8]), object("roof", [32, 24, 11], [0, 0, 21]),
    cutter("box", [6, 5, 12], [0, -9.5, 5]),
  ] },
  { id: "table", name: "Table", members: [
    object("roundedBox", [36, 28, 3], [0, 0, 19]),
    ...([[-13, -9], [-13, 9], [13, -9], [13, 9]] as const).map(([x, y]) => object("box", [4, 4, 18], [x, y, 9])),
  ] },
  { id: "rocket", name: "Rocket", members: [
    object("cylinder", [12, 12, 23], [0, 0, 11.5]), object("paraboloid", [12, 12, 10], [0, 0, 27.8]),
    ...Array.from({ length: 3 }, (_, index) => {
      const angle = index * 2 * Math.PI / 3;
      return object("wedge", [8, 2.6, 10], [-6 * Math.cos(angle), -6 * Math.sin(angle), 5],
        { rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)] });
    }),
  ] },
  { id: "key-tag", name: "Key Tag", members: [
    object("roundedSlot", [33, 18, 4], [0, 0, 2]), cutter("cylinder", [5, 5, 8], [-10, 0, 2]),
  ] },
  { id: "snowman", name: "Snowman", members: [
    object("sphere", [21, 21, 20], [0, 0, 10]), object("sphere", [15, 15, 15], [0.71, 0.28, 21.9]),
    object("sphere", [11, 11, 11], [0.58, -0.11, 30.7]), object("cylinder", [13, 13, 2], [0.59, -0.12, 34.95]),
    object("cylinder", [8, 8, 5], [0.59, -0.12, 37.2]), object("cone", [3, 3, 7], [0.57, -6, 30.75], { rotation: aboutX }),
  ] },
];

export function instantiateStarter(preset: typeof starterPresets[number], project: Project, makeId: () => string): ObjectNode[] {
  return preset.members.map(member => {
    const instance = createPrimitive(member.primitive, project, makeId());
    if (instance.source.kind !== "primitive") throw new Error("Expected a starter primitive.");
    const [widthMm, depthMm, heightMm] = member.size;
    const [x, y, z] = member.at;
    return {
      ...instance,
      transform: { ...instance.transform, rotation: member.rotation ?? [0, 0, 0, 1],
        translationMm: [project.plate.sizeMm[0] / 2 + x, project.plate.sizeMm[1] / 2 + y, z] },
      source: { ...instance.source, parameters: { ...instance.source.parameters, widthMm, depthMm, heightMm,
        ...(member.text ? { text: member.text } : {}) } },
      ...(member.hole ? { role: "hole" as const } : {}),
    };
  });
}
