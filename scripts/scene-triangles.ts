/**
 * Checks what a scene costs and that its detail levels can't be seen changing, in a real browser:
 *
 * - sweep: triangles in one frame at every viewpoint and hotspot, over the whole drag and zoom range;
 * - flight: the same for every frame of the camera flying from each view to the next;
 * - switches: at every viewpoint, the picture with the detail each plant, boulder or starfish has now against
 *   the picture with the level it has just left.
 *
 *   npm run triangles -- --scene seagrass-meadow --device desktop
 *   npm run triangles -- --scene seagrass-meadow --device phone --base http://localhost:5199
 *
 * Needs the dev server (`npm run dev:mock`) on --base. Takes under a minute.
 */
import { parseArgs } from 'node:util';
import { chromium, type Browser, type Page } from '@playwright/test';
import type {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';

const { values } = parseArgs({
  options: {
    scene: { type: 'string' },
    device: { type: 'string', default: 'desktop' },
    base: { type: 'string', default: 'http://localhost:5173' },
  },
});
const { scene, device, base } = values;
if (!scene || (device !== 'desktop' && device !== 'phone')) {
  console.error(
    'Usage: npm run triangles -- --scene <slug> [--device desktop|phone] [--base <url>]',
  );
  process.exit(2);
}
const phone = device === 'phone';
/** Triangles in one frame, the whole scene (see "Model budget" in docs/contracts.md). */
const LIMIT = phone ? 100_000 : 120_000;
const CHANNEL_TOLERANCE = 8;
/** Most of the picture that may change when plants switch detail level. */
const MAX_SWITCH_SHARE = 0.0005;

/** The scenes with plants that change detail level, and the one whose blades do too. */
const simplifies = scene === 'seagrass-meadow' || scene === 'munitions';
const hasBlades = scene === 'seagrass-meadow';

/** The parts of the engine this script drives, private ones included. */
interface Engine {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  framePacer: { wake(): void };
  rig: Record<
    'orbit' | 'orbitGoal',
    { yaw: number; pitch: number; zoom: number }
  > & {
    pitchLimits: { rise: number; dip: number };
  };
  frame(time: number): void;
  nearestViewpoint(hotspot: string, viewpoints: string[]): string | null;
  setView(viewpoint: string, hotspot: string | null, panelOpen: boolean): void;
}

async function open(browser: Browser, query: string) {
  const context = await browser.newContext({
    viewport: phone
      ? { width: 390, height: 844 }
      : { width: 1600, height: 800 },
    deviceScaleFactor: phone ? 3 : 1,
    isMobile: phone,
    hasTouch: phone,
    // Without it the camera drifts, and flights ease as they do for most visitors.
    reducedMotion: query ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  await page.goto(`${base}/en/scenes/${scene}${query}`);
  await page.waitForFunction(() => window.__sceneAnchors !== undefined, null, {
    timeout: 120_000,
  });
  await page.waitForLoadState('networkidle');
  // Simplified plants arrive a moment after the scene shows. Without them, or the blades, there is less to
  // measure and every check would pass.
  if (simplifies)
    await page.waitForFunction(
      (hasBlades) => {
        let simplified = false;
        let blades = !hasBlades;
        (window.__sceneEngine as unknown as Engine).scene.traverse((object) => {
          if (object.userData.simplified) simplified = true;
          if (object.name.startsWith('BLADES:')) blades = true;
        });
        return simplified && blades;
      },
      hasBlades,
      { timeout: 20_000 },
    );
  // From here on the script draws every frame itself.
  await page.evaluate(() =>
    (window.__sceneEngine as unknown as Engine).renderer.setAnimationLoop(null),
  );
  return page;
}

/** Every place the camera goes: viewpoints, and hotspots the model has a view for or the tour names. */
const stops = (page: Page) =>
  page.evaluate(() => {
    const engine = window.__sceneEngine as unknown as Engine;
    const anchors = window.__sceneAnchors!;
    const viewpoints = anchors.filter(
      (name) => /^vp_/.test(name) && !/_target$/.test(name),
    );
    const hotspots = anchors.filter(
      (name) => /^hs_/.test(name) && !/_view$/.test(name),
    );
    return [
      ...viewpoints.map((name) => ({
        name,
        viewpoint: name,
        hotspot: null as string | null,
      })),
      ...hotspots.map((name) => ({
        name,
        viewpoint: engine.nearestViewpoint(name, viewpoints)!,
        hotspot: name as string | null,
      })),
    ];
  });
type Stop = Awaited<ReturnType<typeof stops>>[number];

const sweep = (page: Page, all: Stop[]) =>
  page.evaluate((all) => {
    const engine = window.__sceneEngine as unknown as Engine;
    const { rig, renderer } = engine;
    const radians = Math.PI / 180;
    const samples: { triangles: number; at: string }[] = [];
    for (const { name, viewpoint, hotspot } of all) {
      // The first frame at another chapter also draws the shadows, once. That one isn't counted.
      engine.setView(viewpoint, hotspot, false);
      engine.framePacer.wake();
      engine.frame(performance.now());
      for (const yaw of [-50, -25, 0, 25, 50])
        for (const pitch of [-30, -12, 0, 8])
          for (const zoom of [0.55, 1, 1.4]) {
            engine.setView(viewpoint, hotspot, false);
            for (const orbit of [rig.orbit, rig.orbitGoal]) {
              orbit.yaw = yaw * radians;
              orbit.pitch = Math.max(
                -rig.pitchLimits.rise,
                Math.min(rig.pitchLimits.dip, pitch * radians),
              );
              orbit.zoom = zoom;
            }
            engine.framePacer.wake();
            engine.frame(performance.now());
            samples.push({
              triangles: renderer.info.render.triangles,
              at: `${name}, yaw ${yaw}, pitch ${pitch}, zoom ${zoom}`,
            });
          }
    }
    return samples.sort((a, b) => b.triangles - a.triangles);
  }, all);

const flight = (page: Page, all: Stop[]) =>
  page.evaluate((all) => {
    const engine = window.__sceneEngine as unknown as Engine;
    let time = performance.now();
    let worst = { triangles: 0, at: '' };
    let frames = 0;
    for (const { name, viewpoint, hotspot } of all) {
      engine.setView(viewpoint, hotspot, false);
      for (let i = 0; i < 90; i++) {
        time += 1000 / 30;
        engine.framePacer.wake();
        engine.frame(time);
        frames++;
        const { triangles } = engine.renderer.info.render;
        if (triangles > worst.triangles)
          worst = { triangles, at: `frame ${i} on the way to ${name}` };
      }
    }
    return { ...worst, frames };
  }, all);

const switches = (page: Page, all: Stop[]) =>
  page.evaluate(
    ([all, tolerance]) => {
      const engine = window.__sceneEngine as unknown as Engine;
      const { renderer, camera } = engine;
      const gl = renderer.getContext();
      const picture = () => {
        renderer.render(engine.scene, camera);
        const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
        const data = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      const changed = (a: Uint8Array, b: Uint8Array) => {
        let count = 0;
        for (let i = 0; i < a.length; i += 4)
          if (
            Math.max(
              Math.abs(a[i]! - b[i]!),
              Math.abs(a[i + 1]! - b[i + 1]!),
              Math.abs(a[i + 2]! - b[i + 2]!),
            ) > tolerance
          )
            count++;
        return count / (a.length / 4);
      };
      const results: {
        at: string;
        what: string;
        plants: number;
        share: number;
      }[] = [];
      for (const { name, viewpoint, hotspot } of all) {
        engine.setView(viewpoint, hotspot, false);
        const settle = () => {
          engine.framePacer.wake();
          engine.frame(performance.now());
        };
        settle();
        const now = picture();

        // Blades: every clump past its switch, but not yet turning into the next level, on the level before.
        // Drawn with either it should look the same, or it popped when it changed over.
        const blades: Mesh<InstancedBufferGeometry>[] = [];
        const simplified: InstancedMesh[] = [];
        engine.scene.traverse((object) => {
          if (/^(BLADES|PLANTED):/.test(object.name))
            blades.push(object as Mesh<InstancedBufferGeometry>);
          if (object.userData.simplified && object.visible)
            simplified.push(object as InstancedMesh);
        });
        let moved = 0;
        for (const mesh of blades) {
          const [set, level] = mesh.name.split(':') as [string, string];
          const before = blades.find(
            (other) => other.name === `${set}:${Number(level) - 1}`,
          );
          if (!before) continue;
          const { next, scale } = mesh.userData as Record<string, number>;
          const from = mesh.geometry.getAttribute(
            'clump',
          ) as InstancedBufferAttribute;
          const to = before.geometry.getAttribute(
            'clump',
          ) as InstancedBufferAttribute;
          let kept = 0;
          for (let i = 0; i < mesh.geometry.instanceCount; i++) {
            const distance = Math.hypot(
              from.getX(i) - camera.position.x,
              from.getZ(i) - camera.position.z,
            );
            if (distance / scale! <= next! * 0.65) {
              to.copyAt(before.geometry.instanceCount++, from, i);
              moved++;
            } else from.copyAt(kept++, from, i);
          }
          mesh.geometry.instanceCount = kept;
          for (const attribute of [from, to]) {
            attribute.clearUpdateRanges();
            attribute.needsUpdate = true;
          }
        }
        if (moved)
          results.push({
            at: name,
            what: 'blades',
            plants: moved,
            share: changed(now, picture()),
          });
        settle();

        // Simplified plants change over one at a time: the nearest at each level, on the level before. Those
        // already turning into the level after it are left out, as with the blades.
        let worst = { plants: 1, share: 0, what: '' };
        for (const mesh of simplified) {
          const { cell, level } = mesh.userData.simplified as {
            cell: string;
            level: number;
          };
          if (level === 0 || mesh.count === 0) continue;
          const before = simplified.find(
            ({ userData }) =>
              userData.simplified.cell === cell &&
              userData.simplified.level === level - 1,
          )!;
          const { x, y, z } = camera.position;
          const { array } = mesh.instanceMatrix;
          const distance = (i: number) =>
            Math.hypot(
              array[i * 16 + 12]! - x,
              array[i * 16 + 13]! - y,
              array[i * 16 + 14]! - z,
            );
          let nearest = 0;
          for (let i = 1; i < mesh.count; i++)
            if (distance(i) < distance(nearest)) nearest = i;
          const { turnsFrom = Infinity } = mesh.geometry.userData as {
            turnsFrom?: number;
          };
          if (distance(nearest) > turnsFrom) continue;
          const last = mesh.count - 1;
          const swap = (a: number, b: number) => {
            const kept = array.slice(a * 16, a * 16 + 16);
            array.copyWithin(a * 16, b * 16, b * 16 + 16);
            array.set(kept, b * 16);
          };
          swap(nearest, last);
          before.instanceMatrix.copyAt(before.count, mesh.instanceMatrix, last);
          mesh.count--;
          before.count++;
          mesh.instanceMatrix.needsUpdate = true;
          before.instanceMatrix.needsUpdate = true;
          const share = changed(now, picture());
          mesh.count++;
          before.count--;
          if (share > worst.share)
            worst = { plants: 1, share, what: mesh.name };
        }
        // Boulders and starfish: the nearest of a mesh at each level, on the level before.
        engine.scene.traverseVisible((object) => {
          const detail = (object as Mesh).geometry?.userData.detail as
            | {
                parts: { centre: Vector3; level: number; levels: unknown[] }[];
                list(): void;
              }
            | undefined;
          if (!detail) return;
          const near = (part: { centre: Vector3 }) =>
            camera.position.distanceTo(part.centre);
          const sorted = [...detail.parts].sort((a, b) => near(a) - near(b));
          for (const level of [1, 2, 3]) {
            const part = sorted.find((one) => one.level === level);
            if (!part) continue;
            part.level--;
            detail.list();
            const share = changed(now, picture());
            part.level++;
            detail.list();
            if (share > worst.share)
              worst = { plants: 1, share, what: `${object.name} ${level}` };
          }
        });
        if (worst.what) results.push({ at: name, ...worst });
      }
      return results;
    },
    [all, CHANNEL_TOLERANCE] as const,
  );

const count = (triangles: number) => triangles.toLocaleString('en-GB');
const percent = (share: number) => `${(share * 100).toFixed(3)}%`;
let failed = false;
const report = (pass: boolean, text: string) => {
  if (!pass) failed = true;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${text}`);
};

const launch = () =>
  chromium.launch({
    channel: 'chromium',
    args: [
      ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
      '--ignore-gpu-blocklist',
      '--enable-gpu',
    ],
  });
const browser = await launch();
// Its own browser: after the sweep, the first one can take minutes to open another page.
const flying = await launch();
try {
  const still = await open(browser, '?clock=12.5');
  const all = await stops(still);
  const samples = await sweep(still, all);
  const over = samples.filter(({ triangles }) => triangles > LIMIT).length;
  report(
    over === 0,
    `sweep: at most ${count(samples[0]!.triangles)} triangles of ${count(LIMIT)} on ${device}, ` +
      `${over} of ${samples.length} views over`,
  );
  for (const { triangles, at } of samples.slice(0, 5))
    console.log(`       ${count(triangles)}  ${at}`);

  const moving = await open(flying, '');
  const { triangles, at, frames } = await flight(moving, all);
  report(
    triangles <= LIMIT,
    `flight: at most ${count(triangles)} triangles in ${frames} frames (${at})`,
  );

  for (const { at, what, plants, share } of await switches(still, all))
    report(
      share <= MAX_SWITCH_SHARE,
      `switch: ${at}, ${what} (${plants}): ${percent(share)} of the picture changes`,
    );
} finally {
  await Promise.all([browser.close(), flying.close()]);
}
if (failed) process.exitCode = 1;
