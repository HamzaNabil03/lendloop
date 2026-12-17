import * as THREE from "three";
import { createModels, DRILL_HOME, FLIGHT } from "./models";

/*
 * One loan, told by scrolling. Progress runs from 0 to 4:
 *   0 the drill hangs on the shared wall    1 it is listed
 *   2 someone asks for dates                3 it is at the neighbor's
 *   4 it is back on the wall
 * The whole picture is a function of progress, so scrolling up rewinds it.
 */

type Key = readonly [at: number, ...values: number[]];

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** 0 before `from`, 1 after `to`, eased in between. */
const between = (p: number, from: number, to: number) => smooth(clamp01((p - from) / (to - from)));

function sample(keys: readonly Key[], p: number, out: number[]) {
  let i = 0;
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1;
  const [a, b] = [keys[i], keys[i + 1]];
  const t = between(p, a[0], b[0]);
  for (let n = 1; n < a.length; n += 1) out[n - 1] = a[n] + (b[n] - a[n]) * t;
  return out;
}

const CALENDAR = [10, -5, 0] as const;
const STREET = [0, -13, 0] as const;
const TURN = Math.PI * 2;
const FLY_OUT = [2.62, 3.05] as const;
const FLY_BACK = [3.15, 3.5] as const;

const { y: homeY, z: homeZ, scale: homeScale } = DRILL_HOME;
// The camera sees the wall from the left. The drill hangs in front of its
// outline, so it sits a little to the left to look centered in it.
const homeX = DRILL_HOME.x - 0.1;
const overRoofs = STREET[1] + FLIGHT.y;

//                  at    x                  y                   z    turn x  turn y        turn z  scale
const DRILL: Key[] = [
  [0, homeX, homeY, homeZ, 0, 0, 0, homeScale],
  [0.1, homeX, homeY, homeZ, 0, 0, 0, homeScale],
  [0.5, 0, 0, 2.1, 0.1, -0.25, 0.05, homeScale],
  [1, 0.05, 0.35, 3.2, 0.12, -0.5, 0.1, homeScale],
  [1.2, 0.05, 0.35, 3.2, 0.12, -0.2, 0.1, homeScale],
  [1.85, CALENDAR[0] - 1.5, CALENDAR[1] - 0.75, 1.3, 0.1, TURN - 0.45, 0.2, 0.85],
  [2.2, CALENDAR[0] - 1.5, CALENDAR[1] - 0.75, 1.3, 0.1, TURN - 0.25, 0.2, 0.85],
  [FLY_OUT[0], FLIGHT.from, overRoofs, 0.4, 0, TURN, 0, 0.62],
  [FLY_OUT[1], FLIGHT.to, overRoofs, 0.4, 0, TURN, 0, 0.62],
  [FLY_BACK[0], FLIGHT.to, overRoofs, 0.4, 0, TURN * 1.5, 0, 0.62],
  [FLY_BACK[1], FLIGHT.from, overRoofs, 0.4, 0, TURN * 1.5, 0, 0.62],
  [3.74, homeX, homeY, 2, 0, TURN * 2, 0, homeScale],
  [3.94, homeX, homeY, homeZ, 0, TURN * 2, 0, homeScale],
];

// The camera looks at a point and fits a half width and half height around it,
// so the same shots work on a wide desktop stage and on a phone.
//                  at    x            y                 z    half w  half h  around  above
const CAMERA: Key[] = [
  [0, 0, 0, 0, 3.7, 2.9, -0.24, 0.05],
  [0.1, 0, 0, 0, 3.7, 2.9, -0.24, 0.05],
  [0.55, -0.3, -0.05, 1, 3.5, 2.8, 0.02, 0.05],
  [1, 0.25, -0.35, 3, 2.05, 1.85, 0.3, 0.04],
  [1.2, 0.25, -0.35, 3, 2.05, 1.85, 0.38, 0.04],
  [1.85, CALENDAR[0] - 0.15, CALENDAR[1] - 0.1, 0, 2.75, 2.5, -0.34, 0.1],
  [2.2, CALENDAR[0] - 0.15, CALENDAR[1] - 0.1, 0, 2.75, 2.5, -0.2, 0.1],
  [FLY_OUT[0], 0, STREET[1] + 1.6, 0, 4.6, 2.7, 0.2, 0.22],
  [FLY_BACK[1], 0, STREET[1] + 1.6, 0, 4.6, 2.7, -0.2, 0.22],
  [3.74, 0, 0, 0, 3.7, 2.9, -0.3, 0.05],
  [4, 0, 0, 0, 3.7, 2.9, -0.24, 0.05],
];

const FIELD_OF_VIEW = 32;
const INTRO_SECONDS = 1.2;

type Options = {
  canvas: HTMLCanvasElement;
  /** Where the reader is, from 0 to 4. Called once per frame. */
  getProgress: () => number;
  onFirstFrame: () => void;
  /** The device cannot keep up, or the browser took the context away. */
  onGiveUp: () => void;
};

export type Scene = { setVisible: (visible: boolean) => void; dispose: () => void };

/** Lets the page handle clicks and scrolling between two pieces of setup. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

/** Throws when the browser has no hardware-accelerated WebGL. */
export async function createScene({
  canvas,
  getProgress,
  onFirstFrame,
  onGiveUp,
}: Options): Promise<Scene> {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: true,
  });
  const touch = matchMedia("(pointer: coarse)").matches;
  // Reading errors back waits for the GPU. Turn this on when editing materials.
  renderer.debug.checkShaderErrors = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  await breathe();
  // Plain lights only: building an environment map froze the page for up to a
  // second. The steel brings its own reflections (see models.ts). Together the
  // two lights add up to about 1, so lit faces show the exact brand colors.
  scene.add(new THREE.HemisphereLight("#ffffff", "#dfe8e3", 2));
  const sun = new THREE.DirectionalLight("#fffaf0", 1.45);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(touch ? 512 : 1024);
  sun.shadow.radius = 4;
  sun.shadow.normalBias = 0.03;
  const reach = 4.6;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 22 });
  scene.add(sun, sun.target);

  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, 60);
  const { drill, wall, calendar, street } = createModels();
  calendar.group.position.set(...CALENDAR);
  street.group.position.set(...STREET);
  scene.add(drill.group, wall.group, calendar.group, street.group);

  const steel = new THREE.Color("#cfd9d5");
  const amber = new THREE.Color("#f2b84b");
  const drillAt: number[] = [];
  const cameraAt: number[] = [];
  const pointer = { x: 0, y: 0, easedX: 0, easedY: 0 };

  function pose(p: number, seconds: number, intro: number) {
    // Drill: its path, two hops over the street, and a slow hover in the air.
    const [x, y, z, turnX, turnY, turnZ, scale] = sample(DRILL, p, drillAt);
    const out = clamp01((p - FLY_OUT[0]) / (FLY_OUT[1] - FLY_OUT[0]));
    const back = clamp01((p - FLY_BACK[0]) / (FLY_BACK[1] - FLY_BACK[0]));
    const hop = (Math.sin(Math.PI * smooth(out)) + Math.sin(Math.PI * smooth(back))) * FLIGHT.rise;
    const airborne = between(p, 0.1, 0.5) * (1 - between(p, 3.7, 3.94));
    drill.group.position.set(x, y + hop + Math.sin(seconds * 1.4) * 0.05 * airborne, z + (1 - intro) * 1.6);
    drill.group.rotation.set(
      turnX + Math.sin(seconds * 0.9) * 0.03 * airborne,
      turnY + Math.sin(seconds * 0.7) * 0.05 * airborne - (1 - intro) * 0.5,
      turnZ,
    );
    drill.group.scale.setScalar(scale);

    const listed = between(p, 0.62, 0.95) * (1 - between(p, 1.25, 1.5));
    drill.tag.visible = listed > 0.01;
    drill.tag.scale.setScalar(Math.max(listed, 0.01) * 0.85);
    drill.tag.rotation.z = -0.1 + (1 - listed) * 1.2 + Math.sin(seconds * 1.1) * 0.03;

    const away = between(p, 1.15, 1.35) * (1 - between(p, 3.74, 3.88));
    wall.tag.visible = away > 0.01;
    wall.tag.scale.setScalar(Math.max(away, 0.01) * 1.05);

    // Only the sets in or near the shot are drawn.
    wall.group.visible = p < 1.8 || p > 3.5;
    calendar.group.visible = p > 1.15 && p < 2.65;
    street.group.visible = p > 2.1 && p < 3.95;

    calendar.group.rotation.y = (1 - between(p, 1.25, 1.85)) * 0.9;
    calendar.chosen.forEach((tile, i) => {
      const picked = between(p, 1.68 + i * 0.05, 1.82 + i * 0.05);
      tile.position.z = 0.14 + picked * 0.1;
      (tile.material as THREE.MeshStandardMaterial).color.lerpColors(steel, amber, picked);
    });
    const approved = between(p, 1.97, 2.08);
    calendar.approval.visible = approved > 0.01;
    calendar.approval.scale.setScalar(Math.max(approved, 0.01));
    calendar.approval.rotation.z = (1 - approved) * -1.2;

    const travelled = smooth(out) * 1.02;
    street.route.forEach((dot, i) => {
      dot.scale.setScalar(Math.max(between(travelled, i / 16, (i + 1.5) / 16), 0.001));
    });

    // Camera: far enough for the shot to fit whatever the stage's shape.
    const [tx, ty, tz, halfWidth, halfHeight, around, above] = sample(CAMERA, p, cameraAt);
    const slope = Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2));
    const distance =
      Math.max(halfHeight / slope, halfWidth / (slope * camera.aspect)) * (1 + (1 - intro) * 0.18);
    const azimuth = around + pointer.easedX * 0.07 - (1 - intro) * 0.25;
    const elevation = above - pointer.easedY * 0.04;
    camera.position.set(
      tx + Math.sin(azimuth) * Math.cos(elevation) * distance,
      ty + Math.sin(elevation) * distance,
      tz + Math.cos(azimuth) * Math.cos(elevation) * distance,
    );
    camera.lookAt(tx, ty, tz);
    sun.target.position.set(tx, ty, tz * 0.5);
    sun.position.set(tx - 3.2, ty + 5.2, tz * 0.5 + 8.5);
  }

  // Sharp where the device can afford it, less so where it cannot.
  const maxRatio = Math.min(devicePixelRatio, touch ? 1.5 : 1.75);
  let ratio = maxRatio;
  let shown = false;
  function resize() {
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    // Resizing clears the canvas. Redraw now, or it blinks.
    if (shown) renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  let frame = 0;
  let visible = false;
  let previous = 0;
  let seconds = 0;
  let progress = getProgress();
  let timing = { time: 0, frames: 0 };

  /** Lowers the resolution when frames are late, and gives up as a last resort. */
  function keepUp(delta: number) {
    if (seconds < 1 || delta > 0.25) return; // Still compiling, or the tab was away.
    timing.time += delta;
    timing.frames += 1;
    if (timing.frames < 45) return;
    const average = timing.time / timing.frames;
    timing = { time: 0, frames: 0 };
    if (average < 1 / 40) return;
    if (ratio > 0.8) {
      ratio = Math.max(0.75, ratio * 0.75);
      resize();
    } else if (average > 1 / 18) {
      onGiveUp();
    }
  }

  /** Draws one set into a single pixel, which uploads its shapes to the GPU. */
  function warmUp(set: THREE.Object3D) {
    const sets = [drill.group, wall.group, calendar.group, street.group];
    for (const other of sets) other.visible = other === set;
    const setCulling = (culled: boolean) =>
      set.traverse((object) => {
        object.frustumCulled = culled;
      });
    setCulling(false);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    setCulling(true);
    for (const other of sets) other.visible = true;
  }

  function render(now: number) {
    frame = requestAnimationFrame(render);
    const delta = previous ? (now - previous) / 1000 : 0;
    previous = now;
    const step = Math.min(delta, 0.05);
    seconds += step;

    // Follow the scroll position with a little weight; never move the page.
    const before = progress;
    progress += (getProgress() - progress) * (1 - Math.exp(-step * 6.5));
    pointer.easedX += (pointer.x - pointer.easedX) * (1 - Math.exp(-step * 4));
    pointer.easedY += (pointer.y - pointer.easedY) * (1 - Math.exp(-step * 4));
    // The chuck turns as the story moves, forwards and backwards.
    drill.spin.rotation.x += (progress - before) * 22;

    pose(progress, seconds, 1 - (1 - clamp01(seconds / INTRO_SECONDS)) ** 3);
    renderer.render(scene, camera);
    if (!shown) {
      shown = true;
      onFirstFrame();
    }
    keepUp(delta);
  }

  function setVisible(next: boolean) {
    if (next === visible) return;
    visible = next;
    cancelAnimationFrame(frame);
    previous = 0;
    if (visible) frame = requestAnimationFrame(render);
  }

  const onPointer = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    pointer.x = (event.clientX / innerWidth) * 2 - 1;
    pointer.y = (event.clientY / innerHeight) * 2 - 1;
  };
  // Prepare every set now, in the background, so none stutters on first sight.
  await breathe();
  await renderer.compileAsync(scene, camera);
  for (const object of [drill.group, wall.group, calendar.group, street.group]) {
    await breathe();
    warmUp(object);
  }
  await breathe();

  addEventListener("pointermove", onPointer, { passive: true });
  canvas.addEventListener("webglcontextlost", onGiveUp);

  return {
    setVisible,
    dispose() {
      setVisible(false);
      observer.disconnect();
      removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onGiveUp);
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const material = object.material as THREE.MeshStandardMaterial | THREE.MeshMatcapMaterial;
        material.map?.dispose();
        if ("matcap" in material) material.matcap?.dispose();
        material.dispose();
      });
      renderer.dispose();
    },
  };
}
