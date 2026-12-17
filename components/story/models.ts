import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

// Everything is built from simple geometry: no model files to download and no
// asset licenses. Colors are the ones used by Illustrations.tsx.
const GREEN = "#1f6f54";
const DEEP = "#185a44";
const PALE = "#e1ebe6";
const LIGHT = "#f7f8f6";
const STEEL = "#cfd9d5";
const AMBER = "#f2b84b";
const INK = "#1c2321";

function paint(color: string, roughness = 0.5) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

/** Polished steel, with a workshop's light and dark bands painted on a ball. */
function polishedSteel() {
  const matcap = canvasTexture(256, 256, (c) => {
    const bands = c.createLinearGradient(60, 0, 130, 256);
    bands.addColorStop(0, "#f4f8f6");
    bands.addColorStop(0.3, "#dfe7e3");
    bands.addColorStop(0.47, "#a9b7b1");
    bands.addColorStop(0.56, "#66756f");
    bands.addColorStop(0.68, "#9daba5");
    bands.addColorStop(1, "#c9d4cf");
    c.fillStyle = bands;
    c.fillRect(0, 0, 256, 256);
    const lamp = c.createRadialGradient(92, 72, 4, 92, 72, 62);
    lamp.addColorStop(0, "#ffffff");
    lamp.addColorStop(1, "#ffffff00");
    c.fillStyle = lamp;
    c.fillRect(0, 0, 256, 256);
  });
  return new THREE.MeshMatcapMaterial({ matcap });
}

function createMaterials() {
  return {
    green: paint(GREEN, 0.55),
    deep: paint(DEEP, 0.8),
    pale: paint(PALE, 0.8),
    light: paint(LIGHT, 0.6),
    steel: polishedSteel(),
    amber: paint(AMBER, 0.42),
    ink: paint(INK, 0.6),
  };
}
export type Materials = ReturnType<typeof createMaterials>;

type Vec = [number, number, number];

function add(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Vec = [0, 0, 0],
  rotation: Vec = [0, 0, 0],
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const box = (w: number, h: number, d: number, radius = 0.05) =>
  new RoundedBoxGeometry(w, h, d, 3, radius);

/** A solid of revolution around the x axis, from [radius, x] pairs. */
function turned(profile: [number, number][], segments = 40) {
  const points = profile.map(([radius, x]) => new THREE.Vector2(Math.max(radius, 0.001), x));
  const geometry = new THREE.LatheGeometry(points, segments).rotateZ(-Math.PI / 2);
  return toCreasedNormals(geometry, 0.6);
}

const outline = (points: [number, number][]) =>
  new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));

/** An extruded outline with soft edges, centered on z. */
function slab(shape: THREE.Shape, depth: number, bevel = 0.03) {
  return new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 24,
  }).translate(0, 0, bevel - depth / 2);
}

function canvasTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A paper tag on a string, with its hole at the group's origin. */
function createTag(text: string) {
  const group = new THREE.Group();
  const map = canvasTexture(640, 224, (c) => {
    c.fillStyle = LIGHT;
    c.beginPath();
    c.moveTo(0, 112);
    c.lineTo(70, 0);
    c.lineTo(608, 0);
    c.quadraticCurveTo(640, 0, 640, 32);
    c.lineTo(640, 192);
    c.quadraticCurveTo(640, 224, 608, 224);
    c.lineTo(70, 224);
    c.fill();
    c.fillStyle = GREEN;
    c.beginPath();
    c.arc(84, 112, 20, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = INK;
    c.font = '600 78px system-ui, "Segoe UI", Roboto, sans-serif';
    c.textBaseline = "middle";
    c.fillText(text, 134, 118, 480);
  });
  const material = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.85,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  const width = 1.6;
  add(group, new THREE.PlaneGeometry(width, width * 0.35), material, [width * 0.37, 0, 0]);
  return group;
}

/** The hero of the story. The bit points along +x; about 2.3 units long. */
export function createDrill(m: Materials) {
  const group = new THREE.Group();

  add(group, turned([[0, -0.8], [0.2, -0.8], [0.29, -0.75], [0.34, -0.63], [0.35, -0.3], [0.35, 0.1], [0.32, 0.28], [0, 0.28]]), m.amber);
  add(group, turned([[0, -0.56], [0.356, -0.56], [0.362, -0.54], [0.362, -0.48], [0.356, -0.46], [0, -0.46]]), m.ink);
  add(group, turned([[0, 0.26], [0.325, 0.26], [0.325, 0.3], [0.27, 0.46], [0.25, 0.5], [0, 0.5]]), m.ink);
  add(group, turned([[0, 0.49], [0.235, 0.49], [0.245, 0.51], [0.245, 0.56], [0.235, 0.58], [0, 0.58]]), m.green);
  for (const y of [0.1, 0, -0.1]) {
    add(group, box(0.26, 0.035, 0.71, 0.015), m.ink, [-0.26, y, 0]);
  }
  // The round badge on both sides.
  add(group, new THREE.CylinderGeometry(0.12, 0.12, 0.715, 32).rotateX(Math.PI / 2), m.green, [0.08, 0, 0]);
  add(group, new THREE.TorusGeometry(0.066, 0.016, 8, 28, Math.PI * 1.6), m.light, [0.08, 0, 0.358]);
  add(group, new THREE.TorusGeometry(0.066, 0.016, 8, 28, Math.PI * 1.6), m.light, [0.08, 0, -0.358]);

  const spin = new THREE.Group();
  group.add(spin);
  add(spin, turned([[0, 0.57], [0.19, 0.57], [0.205, 0.6], [0.205, 0.68], [0.17, 0.69], [0.17, 0.71], [0.205, 0.72], [0.205, 0.84], [0.1, 1], [0, 1]]), m.steel);
  // The slots of the three jaws, which also make the turning visible.
  for (let jaw = 0; jaw < 3; jaw += 1) {
    const slot = new THREE.Group();
    slot.rotation.x = (jaw * Math.PI * 2) / 3;
    add(slot, box(0.17, 0.035, 0.035, 0.012), m.ink, [0.92, 0.152, 0], [0, 0, -0.58]);
    add(slot, box(0.1, 0.03, 0.03, 0.01), m.ink, [0.78, 0.2, 0]);
    spin.add(slot);
  }
  add(spin, turned([[0, 0.98], [0.036, 0.98], [0.036, 1.4], [0, 1.48]], 16), m.steel);
  const flute = new THREE.CatmullRomCurve3(
    Array.from({ length: 41 }, (_, i) => {
      const angle = (i / 40) * Math.PI * 7;
      return new THREE.Vector3(1 + i * 0.0105, Math.sin(angle) * 0.034, Math.cos(angle) * 0.034);
    }),
  );
  add(spin, new THREE.TubeGeometry(flute, 90, 0.017, 6), m.steel);

  add(group, slab(outline([[-0.33, -0.15], [0.2, -0.15], [0.13, -0.42], [0.15, -0.7], [0.23, -1.14], [-0.3, -1.14], [-0.34, -0.7]]), 0.4, 0.09), m.amber);
  add(group, slab(outline([[-0.37, -0.4], [-0.1, -0.4], [-0.02, -0.55], [0.02, -1.06], [-0.33, -1.06], [-0.375, -0.7]]), 0.435, 0.06), m.ink);
  add(group, box(0.13, 0.27, 0.17, 0.05), m.green, [0.17, -0.5, 0], [0, 0, 0.12]);
  add(group, box(0.94, 0.15, 0.56, 0.06), m.amber, [-0.02, -1.17, 0]);
  add(group, box(0.97, 0.32, 0.6, 0.08), m.ink, [-0.02, -1.38, 0]);
  for (const x of [0.16, 0.24, 0.32]) {
    add(group, box(0.05, 0.05, 0.62, 0.01), m.amber, [x, -1.36, 0]);
  }

  // Shown while the drill is being listed. The condition is one of the app's.
  const tag = createTag("Like new");
  tag.position.set(0.22, -0.62, 0.26);
  group.add(tag);

  return { group, spin, tag };
}

// The drill seen from the side, as painted on the wall behind it.
const DRILL_SILHOUETTE: [number, number][] = [
  [-0.74, 0.36], [0.28, 0.36], [0.46, 0.28], [0.58, 0.22], [0.84, 0.22], [1, 0.1], [1.48, 0.06],
  [1.48, -0.06], [1, -0.1], [0.84, -0.22], [0.58, -0.22], [0.46, -0.28], [0.22, -0.35], [0.18, -0.7],
  [0.26, -1.08], [0.48, -1.1], [0.48, -1.55], [-0.52, -1.55], [-0.52, -1.1], [-0.34, -1.08],
  [-0.38, -0.36], [-0.74, -0.36], [-0.83, -0.2], [-0.83, 0.2],
];

export const DRILL_HOME = { x: -0.25, y: -0.1, z: 0.6, scale: 1.3 };

function wrenchShape() {
  const shape = new THREE.Shape();
  shape.moveTo(0.15, 1.33);
  shape.lineTo(0.15, 1.05);
  shape.lineTo(0, 0.95);
  shape.lineTo(-0.15, 1.05);
  shape.lineTo(-0.15, 1.33);
  shape.absarc(0, 1, 0.36, Math.PI / 2 + 0.43, Math.PI * 1.5 - 0.4, false);
  shape.absarc(0, -1, 0.25, Math.PI / 2 + 0.6, Math.PI * 2.5 - 0.6, false);
  shape.absarc(0, 1, 0.36, Math.PI * 1.5 + 0.4, Math.PI * 2.5 - 0.43, false);
  const hole = new THREE.Path();
  hole.absarc(0, -1, 0.12, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

function sawHandleShape() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.42);
  shape.lineTo(0.42, 0.42);
  shape.quadraticCurveTo(0.68, 0.42, 0.68, 0.14);
  shape.lineTo(0.62, -0.3);
  shape.quadraticCurveTo(0.58, -0.5, 0.36, -0.5);
  shape.lineTo(0.06, -0.5);
  shape.closePath();
  const grip = new THREE.Path();
  grip.moveTo(0.22, 0.22);
  grip.lineTo(0.25, -0.28);
  grip.quadraticCurveTo(0.42, -0.34, 0.44, -0.2);
  grip.lineTo(0.48, 0.1);
  grip.quadraticCurveTo(0.48, 0.24, 0.36, 0.22);
  grip.closePath();
  shape.holes.push(grip);
  return shape;
}

/** The shared shed wall: each tool hangs over its own painted outline. */
function createWall(m: Materials) {
  const group = new THREE.Group();
  const [width, height, unit] = [6.4, 4.8, 200];

  add(group, box(width, height, 0.2, 0.09), m.green);
  const face = canvasTexture(width * unit, height * unit, (c) => {
    c.fillStyle = GREEN;
    c.fillRect(0, 0, width * unit, height * unit);
    c.translate((width / 2) * unit, (height / 2) * unit);
    c.scale(unit, -unit);
    c.fillStyle = "#124635";
    for (let x = -2.9; x < 3; x += 0.29) {
      for (let y = -2.1; y < 2.2; y += 0.29) {
        c.beginPath();
        c.arc(x, y, 0.035, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.translate(DRILL_HOME.x, DRILL_HOME.y);
    c.scale(DRILL_HOME.scale, DRILL_HOME.scale);
    c.beginPath();
    for (const [x, y] of DRILL_SILHOUETTE) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = DEEP;
    c.fill();
    c.strokeStyle = AMBER;
    c.lineWidth = 0.032;
    c.lineJoin = "round";
    c.lineCap = "round";
    c.setLineDash([0.1, 0.085]);
    c.stroke();
  });
  const faceMesh = add(
    group,
    new THREE.PlaneGeometry(width - 0.2, height - 0.2),
    new THREE.MeshStandardMaterial({ map: face, roughness: 0.7 }),
    [0, 0, 0.102],
  );
  faceMesh.castShadow = false;
  // The plane is a little smaller than the texture's wall: crop, don't squeeze.
  face.repeat.set((width - 0.2) / width, (height - 0.2) / height);
  face.offset.set(0.1 / width, 0.1 / height);

  const hammer = new THREE.Group();
  hammer.position.set(-2.45, 0.15, 0.34);
  add(hammer, new THREE.CapsuleGeometry(0.1, 2.2, 6, 20), m.amber, [0, -0.1, 0]);
  add(hammer, new THREE.CylinderGeometry(0.108, 0.108, 0.7, 20), m.ink, [0, -0.86, 0]);
  add(hammer, turned([[0, -0.46], [0.17, -0.46], [0.19, -0.43], [0.19, -0.3], [0.13, -0.22], [0.14, 0.14], [0, 0.14]]), m.steel, [0, 1.06, 0]);
  const claw = new THREE.Shape();
  claw.moveTo(0.08, 0.14);
  claw.quadraticCurveTo(0.44, 0.16, 0.6, -0.22);
  claw.quadraticCurveTo(0.36, -0.06, 0.08, -0.13);
  add(hammer, slab(claw, 0.22, 0.03), m.steel, [0, 1.06, 0]);
  group.add(hammer);

  const saw = new THREE.Group();
  saw.position.set(0.15, 1.5, 0.24);
  const teeth: [number, number][] = Array.from({ length: 49 }, (_, i) => {
    const t = i / 48;
    return [0.95 - t * 2.45, -0.36 + t * 0.3 - (i % 2 ? 0.07 : 0)];
  });
  add(saw, slab(outline([[-1.5, 0.14], [0.95, 0.34], ...teeth]), 0.04, 0.008), m.steel);
  add(saw, slab(sawHandleShape(), 0.18, 0.04), m.amber, [0.86, 0, 0]);
  group.add(saw);

  const wrench = new THREE.Group();
  wrench.position.set(2.45, -0.35, 0.24);
  wrench.rotation.z = -0.12;
  add(wrench, slab(wrenchShape(), 0.14, 0.035), m.steel);
  group.add(wrench);

  const peg = new THREE.CylinderGeometry(0.035, 0.035, 0.4, 12).rotateX(Math.PI / 2);
  for (const [x, y] of [[-2.62, 0.96], [-2.28, 0.96], [-0.6, 1.76], [0.7, 1.9], [2.33, -1.34]]) {
    add(group, peg, m.steel, [x, y, 0.26]);
  }

  const tag = createTag("Back Friday");
  tag.position.set(0.42, -1.35, 0.2);
  tag.rotation.z = 0.09;
  group.add(tag);

  return { group, tag };
}

const CHOSEN_DAYS = [8, 9, 10, 11];

function createCalendar(m: Materials) {
  const group = new THREE.Group();
  add(group, box(3.7, 3.3, 0.24, 0.11), m.light);
  add(group, box(3.7, 0.74, 0.3, 0.11), m.green, [0, 1.28, 0.01]);
  for (const x of [-1, 1]) {
    add(group, new THREE.CapsuleGeometry(0.07, 0.42, 6, 16), m.ink, [x, 1.68, 0.06]);
  }
  const tile = box(0.37, 0.37, 0.09, 0.04);
  const chosenMaterial = paint(STEEL, 0.5);
  const chosen: THREE.Mesh[] = [];
  for (let day = 0; day < 21; day += 1) {
    const isChosen = CHOSEN_DAYS.includes(day);
    const mesh = add(group, tile, isChosen ? chosenMaterial.clone() : m.pale, [
      (day % 7) * 0.47 - 1.41,
      0.45 - Math.floor(day / 7) * 0.62,
      0.14,
    ]);
    if (isChosen) chosen.push(mesh);
  }
  chosenMaterial.dispose();

  const approval = new THREE.Group();
  approval.position.set(1.55, -1.35, 0.42);
  add(approval, new THREE.CylinderGeometry(0.5, 0.5, 0.16, 48).rotateX(Math.PI / 2), m.green);
  add(approval, slab(outline([[-0.27, 0.02], [-0.17, 0.12], [-0.06, 0], [0.18, 0.24], [0.28, 0.14], [-0.06, -0.2]]), 0.1, 0.02), m.light, [0, 0, 0.1]);
  group.add(approval);

  return { group, chosen, approval };
}

function createHouse(m: Materials, roof: THREE.Material, window: THREE.Material) {
  const house = new THREE.Group();
  add(house, box(1.5, 1.2, 1.3, 0.03), m.light, [0, 0.6, 0]);
  add(house, slab(outline([[-1, 0], [0, 0.88], [1, 0]]), 1.6, 0.04), roof, [0, 1.16, 0]);
  add(house, box(0.22, 0.55, 0.22, 0.02), roof, [0.5, 1.72, -0.2]);
  add(house, box(0.36, 0.68, 0.08, 0.02), roof, [-0.34, 0.34, 0.65]);
  add(house, box(0.4, 0.36, 0.06, 0.02), window, [0.32, 0.66, 0.65]);
  return house;
}

/** Height above the street at which the drill passes over the roofs. */
export const FLIGHT = { from: -2.15, to: 2.15, y: 2.75, rise: 0.75 };

function createStreet(m: Materials) {
  const group = new THREE.Group();
  const window = new THREE.MeshStandardMaterial({ color: AMBER, emissive: AMBER, emissiveIntensity: 0.35, roughness: 0.4 });
  add(group, box(7.4, 0.24, 3.2, 0.11), m.pale, [0, -0.12, 0]);
  add(group, box(4.6, 0.03, 0.34, 0.01), m.steel, [0, 0.01, 1.1]);
  const lender = createHouse(m, m.green, window);
  lender.position.set(FLIGHT.from, 0, -0.1);
  const borrower = createHouse(m, m.ink, window);
  borrower.position.set(FLIGHT.to, 0, -0.1);
  group.add(lender, borrower);

  const crown = new THREE.ConeGeometry(0.34, 0.95, 24);
  const trunk = new THREE.CylinderGeometry(0.05, 0.06, 0.3, 10);
  for (const [x, z, size] of [[-0.45, -0.7, 1.1], [0.35, -0.95, 0.8], [3.3, 0.75, 0.7], [-3.35, 0.7, 0.75]]) {
    const tree = new THREE.Group();
    add(tree, trunk, m.ink, [0, 0.15, 0]);
    add(tree, crown, m.deep, [0, 0.74, 0]);
    tree.position.set(x, 0, z);
    tree.scale.setScalar(size);
    group.add(tree);
  }

  // The route between the two homes fills in as the drill travels.
  const dot = new THREE.SphereGeometry(0.05, 12, 8);
  const route = Array.from({ length: 15 }, (_, i) => {
    const t = (i + 1) / 16;
    const mesh = add(group, dot, m.green, [
      FLIGHT.from + (FLIGHT.to - FLIGHT.from) * t,
      FLIGHT.y - 0.35 + Math.sin(Math.PI * t) * FLIGHT.rise,
      0.4,
    ]);
    mesh.castShadow = false;
    return mesh;
  });
  return { group, route };
}

export function createModels() {
  const materials = createMaterials();
  return {
    drill: createDrill(materials),
    wall: createWall(materials),
    calendar: createCalendar(materials),
    street: createStreet(materials),
  };
}
