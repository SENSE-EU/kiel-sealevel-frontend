# Scene definitions, then the seagrass meadow: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the S1-only underwater port into a shared runtime driven by per-scene **scene definitions**, with no visible change to `munitions`, then add S2 as the `seagrass-meadow` scene on top of it.

**Architecture:** `src/engine/underwater/` becomes the shared runtime (water, light, caustics, shafts, snow, vegetation instancing, chapters, detail packs). Each scene has a typed definition (`src/scenes/<slug>/`) giving its **look** (keys copied from the reference viewers' `WATER` presets), its **stage** (layout positions) and the **scene modules** it switches on. Modules add GLSL at named hook points in `waterize`, contribute vegetation recipes, and get lifecycle hooks (setup, update, focus, camera shots, dispose). The reference viewer is compared against, never merged.

**Tech Stack:** React 19, TypeScript 6, Vite 8, three 0.187 (the reference viewers use r169), Vitest 5 (node environment), Playwright (new dev dependency, local script only).

**Spec:** `CONTEXT.md` (glossary) and `docs/adr/0001-shared-underwater-runtime-with-scene-modules.md` (the decision). The design was agreed in conversation on 2026-12-11; the decisions are summarised below so this plan stands alone.

### Decisions this plan implements

1. Target: S2 Seagrass Meadow delivery of 2026-12-04 (`../other/S2_3D_20261204/`), slug **`seagrass-meadow`**. S1 v2 (25 Nov) is already in and counts as done.
2. The reference viewer is a reference, not upstream: S2's `index.html` is a fork of S1's (about 80% identical; fish and turf deleted, plume and AUV dead code, seabed shader rewritten).
3. Per-scene settings are TypeScript (not Strapi, not a JSON manifest). One registry keyed by the **exact** slug.
4. The package `root` URL is a seam (files may later come from the CMS or blob storage); no CMS hosting work now.
5. The look differs per scene and is still to be tuned: start from the reference viewer's own preset (S1 `baltic`, S2 `fjord`) and tune by editing the definition with hot reload. No tuning panel.
6. **Theme** (card tint, loading backdrop, placeholder scene, `src/engine/themes.ts`) stays separate from the **look** and is untouched; `seagrass-meadow` already gets the green theme through its `seagrass` substring.
7. Opt-in pieces are **scene modules**; they patch the shared shader at **named hook points**, compiled in only for scenes that use them.
8. Refactor first (PR A, no visible change to `munitions`), then S2 (PR B), then the CMS seed (PR C, CMS repo).
9. The vegetation runtime supports per-chapter batching (S1, unchanged) and 4 m cells with distance LOD (S2), chosen per scene.
10. Parity is proven by an automated snapshot script with a frozen clock.
11. Not ported: the reference viewer's own UI (jump buttons, hide-UI eye, `?debug=1` panel, `?tier=`), S2's `runtime-textures/*.png` (snapshots of textures the code draws), S2's unused anchors `hs_heat_eelgrass`, `hs_heat_mussel`, `hs_heat_wrack`. S2's panel extras: the temperature chart becomes a CMS image later (no chart component); the production reference line ("HS-07 · CT-07 …") is not shown.

## Global Constraints

- No new runtime dependencies. `@playwright/test` is the only new dev dependency.
- Dev-only code (frozen clock, `window.__sceneEngine`) is behind `import.meta.env.DEV` so production builds drop it.
- Package files live in `public/local/scenes/<slug>/`; the frontend matches slugs exactly. `themeForSlug` is not changed.
- Effect labels support exactly `en` and `de` (`LabelText` in `effects.ts`).
- Look keys use the reference viewers' `WATER` preset names verbatim (`fogLow, fogHigh, density, silt, sun, sunI, sky, ground, hemiI, exposure, tm, caustics, shaft, floc, sat`), so a preset is pasted, not translated.
- Every task ends green on `npm run lint && npm run typecheck && npm test`.
- PR A must not change `munitions` pixels beyond the snapshot tolerance (Task A1). Any task in PR A that fails parity is not done.
- The three.js in the app is 0.187 and the viewers are r169: before using a shader chunk name from a viewer, check it exists in `node_modules/three/src/renderers/shaders/ShaderChunk/`.
- Keep `docs/contracts.md`, `README.md` and `CONTEXT.md` true in the same PR that changes what they describe.

## Review Focus

1. **Switching scenes in one visit** (`munitions` → `seagrass-meadow` → `munitions`): every module instance is disposed, tone mapping and shadows are reset, and the second scene's shaders don't contain the first scene's module code. Test owned by Task A4 (`disposes every module instance`) and Task B1 (`program cache keys differ between scenes`).
2. **A slug with a definition whose files aren't deployed** (the HEAD request returns the SPA's `index.html`): the scene falls back to the CMS model and then to the placeholder, as today. Test owned by Task A2.
3. **A CMS anchor that isn't in the GLB** (likely while S2 content is being entered): the hotspot is hidden with a console warning, not a crash. Test owned by Task B1 (`every mock anchor exists in the package's base GLB`), which guards every scene with files in `public/`.
4. **Eelgrass cards on a device without MSAA** (phones, where alpha-to-coverage does nothing): cards must still cut out, not render as opaque quads. Test owned by Task B3 (`eelgrass recipe alpha-tests as well as alpha-to-coverage`).
5. **`/de/scenes/seagrass-meadow` with English-only copy**: the page opens, with English text through the existing locale fallback, rather than returning a 404. Test owned by Task B1 (mock) and Task C1 (seed both locales).

---

## File structure

```
src/engine/underwater/
  scenePackage.ts        loader + lifecycle; takes a SceneDefinition; runs modules        (modify)
  water.ts               core water shader + createUniforms(look, stage) + waterize hooks  (modify)
  vegetation.ts          instancing core: recipes, chapter or cell batching, LOD            (modify)
  definition.ts          SceneDefinition, Look, Stage, SceneModule, ModuleContext types     (create)
  modules/mussels.ts     mussel textures + recipe, used by both scenes                      (create)
  localPackages.ts       → replaced by src/scenes/registry.ts                               (delete)
  effects.ts             labels stay here (shared); plume/survey move out                   (modify)
src/scenes/
  registry.ts            slug → { package, definition() }; findScenePackage(slug)           (create)
  types.ts               ScenePackage (three-free, so preloading needs no three.js)         (create)
  munitions/index.ts     S1 definition: baltic look, S1 stage, module list                  (create)
  munitions/turfGround.ts, plume.ts, survey.ts, surveyShot.ts, fish.ts, shellFuzz.ts, pileShells.ts
  seagrass-meadow/index.ts, rippleGround.ts, eelgrass.ts, waterSurface.ts
scripts/scene-snapshots.ts   Playwright parity / reference capture
public/local/scenes/seagrass-meadow/   seabed_scene.glb, vegetation.glb, vegetation_instances.json
```

`surveyShot.ts` and the moved tests (`pileShells.test.ts`, `surveyShot.test.ts`, `vegetation.test.ts`) move with their code.

---

# PR A: shared runtime, `munitions` as the first scene definition (no visible change)

### Task A1: Frozen clock and snapshot script, with a baseline from `main`

**Files:**
- Modify: `src/engine/SceneEngine.ts` (the `frame(time)` method, around line 486)
- Modify: `src/engine/useSceneEngine.ts` (expose the engine in dev)
- Create: `scripts/scene-snapshots.ts`
- Modify: `package.json` (dev dependency `@playwright/test`, script `"snapshots": "node scripts/scene-snapshots.ts"`, using Node 24 type stripping)
- Modify: `.gitignore` (`/snapshots/`)
- Test: `src/engine/SceneEngine.test.ts`

**Interfaces:**
- Produces: `?clock=<seconds>` (dev only). When set, every frame passes that fixed `seconds` to `look.update`, `look.updateCameraShot` and the sway, and `delta` is `0`. `window.__sceneEngine: SceneEngine` and `window.__sceneAnchors: string[]` (dev only), set when `load` resolves.
- Produces: `npm run snapshots -- --scene munitions --out snapshots/<name> [--compare snapshots/<other>] [--reference http://localhost:8000/]`

- [ ] **Step 1: Write the failing test** in `SceneEngine.test.ts`: `it('holds the clock when a frozen time is set')`. Construct the engine with `frozenSeconds: 12.5` (new optional constructor option `{ frozenSeconds?: number }`), mock look `update = vi.fn()`, then drive `frame(1000)` and `frame(5000)` through the captured `setAnimationLoop` callback. Assert `update` was called with `(12.5, 0)` both times.
- [ ] **Step 2:** Run `npx vitest run src/engine/SceneEngine.test.ts`. Expected: FAIL (option ignored).
- [ ] **Step 3: Implement.** In `frame(time)`, `const seconds = this.frozenSeconds ?? time / 1000` and both deltas `0` when frozen. `useSceneEngine` reads `new URLSearchParams(location.search).get('clock')` only `if (import.meta.env.DEV)`, passes it in, and assigns `window.__sceneEngine` / `window.__sceneAnchors` after `load`.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5: Write `scripts/scene-snapshots.ts`.**
  - It launches Chromium with `reducedMotion: 'reduce'`, so the rig jumps instead of flying, `viewport 1280×800`, `deviceScaleFactor 1`, and the GPU flags `--use-angle=swiftshader --enable-unsafe-swiftshader`.
  - It opens `http://localhost:5173/en/scenes/<scene>?clock=12.5` and waits for `window.__sceneAnchors`.
  - For every `vp_*` anchor it calls `__sceneEngine.setView(vp, null, false)`. For every `hs_*` anchor with a `_view` partner it calls `setView(nearestViewpoint, hs, false)`.
  - After each call it waits for network idle plus 3 animation frames, then screenshots the canvas element to `<out>/<anchor>.png`.
  - With `--compare` it diffs pixel by pixel. It fails when more than 0.5% of pixels differ by more than 8/255 in any channel, and writes `<out>/<anchor>.diff.png`.
  - With `--reference` it screenshots the reference viewer at `<url>?tier=desktop`. It does this by calling `window.__viewer` and the viewer's own `goTo` for each id, and writes `<out>/<anchor>.reference.png`, with no diffing. The S2 viewer's `window.__viewer` exposes scene, camera and controls (see its README).
- [ ] **Step 6: Run on `main` to make the baseline.** Run `npm run dev -- --port 5173` (CMS running) and `npm run snapshots -- --scene munitions --out snapshots/main`. Then run it a second time with `--compare snapshots/main`. Expected: PASS against itself. This proves the frozen clock makes frames repeatable, so caustics, snow, sway and the AUV must all stand still. If it fails, find what still reads wall time and freeze it before continuing.
- [ ] **Step 7: Commit** `feat: frozen clock and scene snapshot script for parity checks`.

### Task A2: Scene registry replaces `LOCAL_PACKAGES`

**Files:**
- Create: `src/scenes/types.ts`, `src/scenes/registry.ts`, `src/scenes/registry.test.ts`
- Delete: `src/engine/underwater/localPackages.ts`
- Modify: `src/engine/preloadScene.ts`, `src/engine/SceneEngine.ts:133-202`, `src/engine/SceneEngine.test.ts` (mock path)

**Interfaces:**
- Produces (in `src/scenes/types.ts`, no three.js imports):
  ```ts
  export interface ScenePackage {
    root: string;   // ends in '/'
    base: string;
    chapters: { id: string; centre: [number, number, number]; pack?: string }[];
    vegetation?: { meshes: string; instances: string };
    detail: { file: string; objects: string[]; radius: number }[];
  }
  export interface SceneEntry {
    package: ScenePackage;
    definition: () => Promise<import('@/engine/underwater/definition').SceneDefinition>;
  }
  ```
- Produces (in `registry.ts`): `findScenePackage(slug: string): Promise<SceneEntry | null>`. It keeps today's `findLocalPackage` behaviour: memoised per slug, a HEAD request for `root + base`, a `text/html` response means "not here", and a network error is forgotten so the next call tries again.
- In this task `definition` for `munitions` points at a stub that returns today's values; Task A3 fills it. `focus`, `plume` and `survey` leave `ScenePackage` (they move to the stage and modules in A3 and A5). Until then `scenePackage.ts` reads them from the stub definition.

- [ ] **Step 1: Write the failing tests** in `registry.test.ts`, with `fetch` stubbed:
  - `returns null for a slug with no entry`: for `'unknown'`, assert `null` and that `fetch` was not called.
  - `returns null when the server answers with the app page`: for `'munitions'`, HEAD answers `200` with `content-type: text/html`. Assert `null`. (Review Focus 2.)
  - `returns the entry when the base GLB is there`: `model/gltf-binary`. Assert `entry.package.base === 'seabed_scene.glb'`.
  - `matches the slug exactly`: assert `'munitions-old'` gives `null`.
  - `asks again after a network error`: the first `fetch` rejects and the second resolves OK. Assert the second call returns the entry.
- [ ] **Step 2:** Run `npx vitest run src/scenes/registry.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Move the S1 entry's files (`root`, `base`, `chapters`, `vegetation`, `detail`) from `localPackages.ts` verbatim. Point `SceneEngine.load` and `preloadScene` at `findScenePackage`. `preloadScene` also calls `entry.definition()` (it is a lazy import), so the definition chunk downloads in parallel with the 3D code.
- [ ] **Step 4:** Run `npm test`. Expected: PASS, including `SceneEngine.test.ts` with its mock re-pointed to `@/scenes/registry`.
- [ ] **Step 5:** Run `npm run snapshots -- --scene munitions --out snapshots/a2 --compare snapshots/main`. Expected: PASS.
- [ ] **Step 6: Commit** `refactor: scene registry keyed by exact slug replaces LOCAL_PACKAGES`.

### Task A3: Look and Stage replace the `LOOK` constant and S1 literals

**Files:**
- Create: `src/engine/underwater/definition.ts`, `src/engine/underwater/water.test.ts`
- Create: `src/scenes/munitions/index.ts`
- Modify: `src/engine/underwater/water.ts:50-131` (`LOOK`, `createUniforms`), `water.ts:568+` (`createWater`: hemisphere `0x8a9a52/0x2a2a16`, shaft `#5fb3a3`, shaft positions, `5.5`, snow box, shadow frustum, environment intensity)
- Modify: `src/engine/underwater/scenePackage.ts` (tone mapping, `CHAPTER_DRAW_DISTANCE`, `pinRange`, `camera`, `swayScale`, warm-up offset, `focus`)

**Interfaces:**
- Produces (in `definition.ts`):
  ```ts
  type Rgb = string;  // '#rrggbb', sRGB as the reference viewer writes it
  export interface Look {
    // Verbatim keys of the reference viewer's WATER presets:
    fogLow: Rgb; fogHigh: Rgb; density: [number, number, number]; silt: Rgb;
    sun: Rgb; sunI: number; sky: Rgb; ground: Rgb; hemiI: number; exposure: number;
    tm?: 'agx' | 'neutral'; caustics: number; shaft: Rgb; floc: Rgb; sat: number;
    // From the reference viewer's LOOK:
    bottomFog: [density: number, height: number]; causticScale: number;
    shadowIntensity: number; contrast: number;
    visibility: number;  // full fog by this distance (m)
  }
  export interface Stage {
    sunDirection: [number, number, number];          // normalised by the runtime
    caustics: { centre: [x: number, z: number]; size: number };
    shafts: { height: number; spots: [x: number, rTop: number, z: number, rBottom: number][] };
    snow: { count: number; size: [number, number, number] };
    shadow: { halfSize: number; far: number };
    camera: { near: number; horizontalFov: number; maxVerticalFov: number };
    swayScale: number;
    focus: [anchor: string, radius: number][];        // max 4; more is a type error via a tuple, or a thrown error at load
    /** Meshes that get the sand shader and the ground module's hooks. */
    ground: RegExp;
    vegetation?: { cellSize?: number; lod?: [pattern: RegExp, metres: number][] };
  }
  export interface SceneDefinition { look: Look; stage: Stage; modules: SceneModule[] }
  ```
  (`SceneModule` is defined in Task A4. In this task `modules: []`.)
- Produces: `createUniforms(look: Look, stage: Stage)` (the turf textures leave here in A5). `createWater(renderer, scene, camera, uniforms, phone, look, stage)`.
- S1 values (`src/scenes/munitions/index.ts`):
  - The look is the `baltic` preset (S1 `index.html:137-140`) plus `bottomFog: [0.22, 0.6]`, `causticScale: 2.4`, `shadowIntensity: 0.85`, `contrast: 1.3`, `visibility: 12.5`, `tm: 'agx'`.
  - The stage is today's literals: caustic centre `[0.4, 0.3]` size `12`, the four shaft spots at height `5.5`, snow `3000` in `[12, 3, 12]`, shadow ±5 far 25, camera `0.05 / 61.9 / 74`, `swayScale 0.25`, `ground: /^ENV_(Seabed(_c\d)?|PileMound)$/`, and focus `hs_pile 1.7`. Today the sand rule also matches the material name `MAT_Seabed_Web`: check every S1 mesh with that material matches the node rule, or keep both tests, `hs_corrosion 0.8`, `hs_lifting 1.45`.

- [ ] **Step 1: Write the failing tests** in `water.test.ts`:
  - `uniforms take the look's colours`: with `createUniforms(look, stage)`, assert that `uFogLow.value.getHexString()` is `'2e573c'` for the S1 look (the colour is converted from sRGB the way `THREE.Color('#2e573c')` does), that `uFogDensity.value` equals `(0.22, 0.115, 0.24)`, and that `uFar.value.y === 12.5`.
  - `uniforms take the stage's caustic window`: assert `uCausticCenter` is `(0.4, 0.3)` and `uCausticSize` is `12`.
  - `two scenes don't share uniform objects`: two `createUniforms` calls give different `uFogLow.value` instances. This guards against the old shared singleton.
- [ ] **Step 2:** Run `npx vitest run src/engine/underwater/water.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Delete `LOOK`. Thread `look` and `stage` through `createUniforms`, `createWater` and `loadScenePackage(entry.package, definition, …)`.
  - Tone mapping is `tm === 'neutral' ? NeutralToneMapping : AgXToneMapping`, and `CHAPTER_DRAW_DISTANCE` becomes `look.visibility + 4`.
  - Focus slots: throw `Error('[scene] at most 4 focus subjects')` when there are more than 4. Today the extras are silently dropped.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Run the parity check (`--compare snapshots/main`). Expected: PASS. The S1 values are the same numbers, just moved.
- [ ] **Step 6: Commit** `refactor: per-scene look and stage replace the shared LOOK constant`.

### Task A4: Scene module contract and shader hook points

**Files:**
- Modify: `src/engine/underwater/definition.ts` (module types)
- Modify: `src/engine/underwater/water.ts` (`waterize` hook points, `WATER_GLSL` keeps only core declarations)
- Modify: `src/engine/underwater/scenePackage.ts` (module lifecycle, `ModuleContext`; replaces `EffectContext`)
- Test: `src/engine/underwater/water.test.ts`, `src/engine/underwater/scenePackage.test.ts` (create)

**Interfaces:**
- Produces:
  ```ts
  export interface ShaderHooks {
    uniforms?: Record<string, IUniform>;     // merged into every water material
    declarations?: string;                   // fragment, after WATER_GLSL
    vertexDeclarations?: string;
    vertex?: string;                         // after the core sway in begin_vertex
    albedo?: string;                         // every material, after <color_fragment>
    ground?: { declarations?: string; albedo?: string; normal?: string };  // sand materials only: after <color_fragment> / <normal_fragment_maps>
    tint?: string;                           // on outgoingLight, before grade(applyWater(...))
    /** Per-material float uniforms, read from material.userData at compile time. */
    perMaterial?: Record<string, (options: WaterizeOptions, data: Record<string, number | undefined>) => number>;
  }
  export interface VegetationRecipe {
    match: RegExp;
    /** null → the generic path (clone the GLB material, DoubleSide, waterize with JSON sway). */
    material?: (prototype: Mesh, sway: number, waterize: (m: MeshStandardMaterial, o?: WaterizeOptions) => void) => MeshStandardMaterial;
    castShadow?: boolean;                    // default true
    oneBatch?: boolean;                      // never split by chapter or cell (the herring school)
    instanceColour?: (index: number) => [number, number, number];  // per-instance tint (S2 eelgrass)
  }
  export interface ModuleContext {
    root: Group; scene: Scene; renderer: WebGLRenderer; camera: PerspectiveCamera;
    uniforms: WaterUniforms; waterGlsl: string; phone: boolean; overlay: Overlay;
    look: Look; stage: Stage; packageRoot: string;
    chapters: readonly { id: string; centre: Vector3 }[];
    findObject(name: string): Object3D | null;
    assignChapter(object: Object3D, at: Vector3): void;
    waterize(material: MeshStandardMaterial, options?: WaterizeOptions): void;
  }
  export interface ModuleInstance {
    update?(seconds: number, delta: number): void;
    setStage?(centre: Vector3): void;
    /** Runs for every freshly loaded pack (base, chapter), before chapters are assigned. */
    prepare?(pack: Object3D): void;
    focus?(anchor: string | null): void;
    startCameraShot?(anchor: string, reducedMotion: boolean): boolean;
    updateCameraShot?(seconds: number, delta: number): boolean;
    cancelCameraShot?(): void;
    dispose(): void;
  }
  export interface SceneModule {
    name: string;                            // also part of the shader program cache key
    shader?: ShaderHooks;
    vegetation?: VegetationRecipe[];
    /** Create the instance before any pack loads, so `prepare` sees every pack. */
    setup?(context: ModuleContext): ModuleInstance;
  }
  ```
- `waterize(material, uniforms, options, modules)` becomes `context.waterize`. The program cache key is `${programKey}|${modules.map(m => m.name).join(',')}`.
- Lifecycle in `loadScenePackage`:
  - `setup` runs in definition order.
  - `prepare` runs per pack after the core `prepare`.
  - `update` runs in order each frame, before `water.renderCaustics()`.
  - `focus` goes to all modules.
  - `startCameraShot` stops at the first module that returns `true`. `updateCameraShot` and `cancelCameraShot` go to that module only.
  - `dispose` runs in reverse order, before `water.dispose()`.

- [ ] **Step 1: Write the failing tests.**
  - In `water.test.ts`, use a fake shader object holding three's real `ShaderLib.standard` sources and call `material.onBeforeCompile(shader)`:
    - `a module's tint is compiled in only when the module is on`: with module `{ name: 'probe', shader: { tint: '/*probe*/' } }`, the fragment contains `/*probe*/`. Without the module it does not.
    - `ground hooks apply to sand only`: `ground.albedo: '/*ground*/'` appears for `{ sand: true }` and not for `{}`.
    - `program cache key names the modules`: `customProgramCacheKey()` differs between `[]` and `[probe]`.
    - `per-material weights default from options`: `perMaterial: { uProbeK: (o, d) => d.probeK ?? (o.sand ? 1 : 0) }` gives `shader.uniforms.uProbeK.value === 1` for sand and `0` otherwise.
  - In `scenePackage.test.ts`, extract the lifecycle as `runModules(instances: ModuleInstance[])` and return `{ update, setStage, focus, startCameraShot, updateCameraShot, cancelCameraShot, dispose }` so it is testable without WebGL:
    - `updates every module in order`
    - `the first module that takes a camera shot owns it`: A returns false and B returns true. `updateCameraShot` reaches B only.
    - `disposes every module instance in reverse order` (Review Focus 1)
- [ ] **Step 2:** Run `npx vitest run src/engine/underwater`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Add the hook points in `waterize`. Check that `<color_fragment>` and `<normal_fragment_maps>` exist in three 0.187.
  - Leave the S1 GLSL where it is for now. Task A5 moves it into modules, so this task is pure plumbing and `munitions` still passes `modules: []`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Run the parity check. Expected: PASS.
- [ ] **Step 6: Commit** `feat: scene module contract with shader hook points and lifecycle`.

### Task A5: S1 features move into `munitions` modules

**Files:**
- Create in `src/scenes/munitions/`:
  - `turfGround.ts`: `SAND_PARS/MAP/NORMAL_GLSL` (`water.ts:277-379`), the turf textures (`water.ts:74-81,113-118`), `TURF_HALO` and `addTurfHalos` (`scenePackage.ts:78,248-274`). The core picks sand meshes with `stage.ground`, replacing `scenePackage.ts:310-312`
  - `plume.ts`: `createPlume`, `plumeConc` (`water.ts:191-214`), `ALBEDO_FLOOR_GLSL` and the plume half of `OUTGOING_GLSL`, the `plumeK` and `albedoFloor` weights, and `uPlume*` uniforms
  - `survey.ts`: `createSurvey`, the sonar half of `OUTGOING_GLSL`, the `scanK` weight, `uScan*`, the camera shot
  - `fish.ts`: `uWiggle`/`uFishLen` vertex hook, the `FAUNA_*` recipes, `closeHerringTail`, `SCHOOL`, the school and goby animation, `setStage`
  - `shellFuzz.ts`: `makeShellFuzz` and the `FX_Fuzz_` proxies (`scenePackage.ts:172-245,288-291`)
  - `pileShells.ts`: moved; a module whose `prepare` batches per chapter
- Move: `surveyShot.ts` and the tests `pileShells.test.ts`, `surveyShot.test.ts`, `vegetation.test.ts` (the herring tail), each next to its code
- Create: `src/engine/underwater/modules/mussels.ts` (`makeMusselTextures`; `mussels(options?: { plumeK?: number }): SceneModule` carrying one `/^VEG_Mussel/` recipe for prototypes with UVs)
- Modify: `vegetation.ts`
  - It drops every name special-case except the generic path.
  - Its new signature is `createVegetation(prototypes, data, context: ModuleContext, recipes: VegetationRecipe[], options: Stage['vegetation'])`.
  - The first matching recipe wins.
  - `fauna` data is read only by the fish module, through `data.fauna`.
- Modify: `effects.ts` keeps the label code only (`createLabel`, `LabelText`, `Overlay`)
- Modify: `src/scenes/munitions/index.ts` `modules`, in order: `turfGround`, `shellFuzz`, `pileShells`, `plume(config)`, `survey(config)`, `fish`, `mussels({ plumeK: 2.4 })`, `fuzzTurfVegetation`. The last one carries the `VEG_Fuzz`/`VEG_Turf` card recipes. It can live in `turfGround.ts`.
- Modify: `docs/contracts.md` ("Local scene packages"), `README.md` (the look line), `CONTEXT.md` (nothing new expected)

**Interfaces:**
- Consumes: everything from A3 and A4.
- Produces: the factories `plume(config: PlumeConfig): SceneModule` and `survey(config: SurveyConfig & { chapter: string }): SceneModule`, each with the config fields unchanged from today's `localPackages.ts`. `turfGround`, `shellFuzz`, `pileShells` and `fish` are `SceneModule` constants.

- [ ] **Step 1: Write the failing test** in `vegetation.test.ts`: `the first matching recipe wins and unmatched prototypes use the GLB material`. Build two prototype meshes, `VEG_Mussel_A` and `VEG_Other`, with recipes `[{match: /^VEG_Mussel/, material: () => marker}]`. Assert the mussel `InstancedMesh` uses `marker` and the other uses a clone of its own material.
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3: Implement the moves.**
  - Grep `src/engine/underwater/` afterwards for `PROP_`, `hs_`, `FX_Fuzz`, `VEG_Mussel`, `FAUNA`, `Turf`, `Plume`, `Scan`. Expected: no matches outside comments.
  - `water.ts` keeps only the core: fog, caustics, grade, sway, sun occlusion, focus.
- [ ] **Step 4:** Run `npm run lint && npm run typecheck && npm test`. Expected: PASS. The moved survey-shot, pile-shell and herring tests pass unchanged apart from their import paths.
- [ ] **Step 5:** Run the parity check. Expected: PASS, the important one.
  - If the turf ground drifts, the likely cause is the `ground.albedo` hook running after `<color_fragment>` instead of replacing `<map_fragment>`. Move the hook (or add `ground.map`) rather than accept the drift.
  - Also check `/en/scenes/munitions` in the browser at hotspots 2 and 3: plume on, AUV flyover plays, labels in EN and DE.
- [ ] **Step 6: Commit** `refactor: munitions features become scene modules`. Open PR A with the snapshot comparison summary in the description.

---

# PR B: `seagrass-meadow`

Before B2–B4, read the reference lines named in each task in `../other/S2_3D_20261204/index.html` (2332 lines). Port that GLSL and those algorithms as they are, adapted only to the hook points. Run the viewer with `python3 -m http.server 8000` in that folder.

### Task B1: Package files, definition with the `fjord` look, mock content, anchor guard

**Files:**
- Create: `public/local/scenes/seagrass-meadow/` with `seabed_scene.glb`, `vegetation.glb` and `vegetation_instances.json`, copied from `../other/S2_3D_20261204/`. Not `runtime-textures/`, `asset-inspector.html` or `index.html`.
- Modify: `.gitignore`, so the new folder's GLBs are let through like the munitions exception
- Create: `src/scenes/seagrass-meadow/index.ts`
- Modify: `src/scenes/registry.ts`
- Modify: `src/content/mock/mockSource.ts`: rename the `marine-biodiversity` mock scene to `seagrass-meadow`, with the S2 anchors
- Create: `src/scenes/anchors.test.ts`
- Modify: `docs/contracts.md` (the S2 package and its anchors)

**Interfaces:**
- Package: `chapters: [{ id: 'meadow', centre: [0, 0, 0] }]`, `vegetation: { meshes: 'vegetation.glb', instances: 'vegetation_instances.json' }`, `detail: []`.
- Look: the `fjord` preset verbatim (S2 `index.html:167-172`), plus `bottomFog: [0.08, 0.5]`, `causticScale: 2.4`, `shadowIntensity: 0.85`, `contrast: 1.3`, `visibility: 12.5`, `tm: 'agx'`.
- Stage:
  - `sunDirection [-0.42, 1.0, 0.2]`
  - caustics centre `[0.4, 0.3]`, size `12`
  - shaft spots `[[1.6,0.4,-1.2,0.2],[0.6,0.8,-2.2,0.35],[2.4,0.5,-0.4,0.25],[-1.2,0.6,-2.8,0.3]]` at height `5.5` (S2 line 757, inherited). These sit above S2's water surface at 3.6; flag them for the tuning session rather than guessing.
  - snow `3000` in `[12, 3, 12]`
  - shadow ±5, far 25
  - camera `near 0.05`, `horizontalFov 61.9`, `maxVerticalFov 74`
  - `swayScale 0.25`
  - `ground: /^ENV_Seabed$/` (B2)
  - `focus: []`
  - `vegetation: { cellSize: 4, lod: [[/^VEG_(Shell|EelgrassLitter)/, 6], [/^VEG_(Eelgrass_|EelgrassShoot)/, 8], [/^VEG_Mussel/, 9], [/^VEG_Bladderwrack/, 10.5]] }`
- Modules: `modules: []` in this task. B2–B4 add them.
- Mock scene:
  - viewpoints `vp_meadow` (start), `vp_restoration`, `vp_monitor`, `vp_mussel`
  - hotspots in order: `hs_seagrass`, `hs_warming`, `hs_heat`, `hs_arrivals`, `hs_planting`, `hs_actionplan`
  - EN titles from S2 `index.html:2039-2056`, for example "Seagrass: a super plant". Drop the number prefix ("1 · "), since the app numbers hotspots itself.
  - EN body from the same lines. DE copies EN until translations exist (Review Focus 5).

- [ ] **Step 1: Write the failing test** in `anchors.test.ts`, `every mock anchor exists in the package's base GLB`.
  - For each registry slug whose `public/local/scenes/<slug>/<base>` exists, read the GLB with `fs`.
  - Parse the JSON chunk: bytes 20 to `20 + chunkLength`, where the chunk length is a uint32 LE at byte 12.
  - Collect `nodes[].name`, and assert every mock viewpoint and hotspot anchor for that slug is among them (Review Focus 3).
  - Also assert `program cache keys differ between scenes`: `definition.modules.map(m => m.name).join(',')` is not equal for `munitions` and `seagrass-meadow` (Review Focus 1). Add this assertion in B2, once S2 has a module.
- [ ] **Step 2:** Run `npx vitest run src/scenes/anchors.test.ts`. Expected: FAIL (no `seagrass-meadow` entry).
- [ ] **Step 3: Implement** the files, the registry entry, the definition and the mock.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Run `npm run dev:mock` and open `/en/scenes/seagrass-meadow` and `/de/scenes/seagrass-meadow`. Expected:
  - the meadow loads, with the green theme backdrop while it loads
  - 6 hotspots open
  - the camera reaches all 4 viewpoints
  - the eelgrass cards render as opaque quads and the seabed is flat vertex colour. Both are expected until B2 and B3.
- [ ] **Step 6: Commit** `feat: seagrass-meadow scene package, definition and mock content`.

### Task B2: `rippleGround` module

**Files:**
- Create: `src/scenes/seagrass-meadow/rippleGround.ts` and `rippleGround.test.ts`
- Modify: `src/scenes/seagrass-meadow/index.ts`

**Interfaces:**
- Produces: `rippleGround(options: { direction: [number, number]; musselBed: { centre: [x: number, z: number]; radius: number } }): SceneModule`. Uses `shader.ground` only. S2 values: `direction [0.906, -0.423]`, mussel bed centre `[4.5, 4.5]`, radius `1.9`. These are inlined in S2 GLSL lines 553–600 and become uniforms here.
- S2 stage sets `ground: /^ENV_Seabed$/`. S2's material is `MAT_S2_Seabed`, so only the node rule applies.

- [ ] **Step 1: Write the failing test** `ripple ground puts the mussel bed where the stage says`. Build the module with centre `[4.5, 4.5]`, run its `shader.uniforms`, and assert the `uMusselBed` value is `(4.5, 4.5, 1.9)`. Also assert the GLSL contains no `4.5` literal, so the position is not inlined.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** Port S2 `index.html:551-607`: the zone colours from vertex colour, ripples only where the luminance is 0.09–0.17, mottling, grit, the packed-shell disc, and ripple and grain normals. The literals become uniforms.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Run `npm run snapshots -- --scene seagrass-meadow --out snapshots/s2 --reference http://localhost:8000/` and compare `hs_heat` against `hs_heat.reference.png` by eye: ripples on open sand, the shell floor under the mussel clumps.
- [ ] **Step 6: Commit** `feat: rippled sand and mussel-bed ground for the seagrass meadow`.

### Task B3: Eelgrass cards, cell batching and distance LOD

**Files:**
- Create: `src/scenes/seagrass-meadow/eelgrass.ts` and `eelgrass.test.ts`
- Modify: `src/engine/underwater/vegetation.ts` (cell batching, LOD, `instanceColour`)
- Modify: `src/engine/underwater/vegetation.test.ts`
- Modify: `src/scenes/seagrass-meadow/index.ts`: modules `[rippleGround(...), eelgrass, mussels()]`. S2 mussels get the shared mussel textures with no plume weight, matching S2's own `makeMusselTextures` use.

**Interfaces:**
- Produces: `eelgrass: SceneModule` with `vegetation: [{ match: /^VEG_EelgrassCard/, material, castShadow: false, instanceColour }, { match: /^VEG_Eelgrass/, castShadow: false, instanceColour }]`. The card material is `makeEelgrassTexture()` (S2 lines 1877–1916) with `alphaTest: 0.4, alphaToCoverage: true, vertexColors: true, side: DoubleSide`. `instanceColour` is S2 lines 1980–1983, using `_hash` (line 1934).
- The vegetation core, when `stage.vegetation.cellSize` is set, groups instances by `` `${floor(x/cell)}_${floor(z/cell)}` `` instead of by chapter. Each mesh still goes into its chapter's object list, so chapter visibility keeps working. When a prototype matches an `lod` pattern, the mesh's `userData.lod` is set. `update()` then hides a mesh when `camera distance to boundingSphere.center − radius ≥ lod`.

- [ ] **Step 1: Write the failing tests.**
  - `eelgrass recipe alpha-tests as well as alpha-to-coverage` (Review Focus 4): assert `material.alphaTest === 0.4 && material.alphaToCoverage === true`.
  - `cells split instances 4 m apart` (in `vegetation.test.ts`): use 3 instances at x = 0.5, 1.5 and 4.5 with `cellSize 4`. Assert 2 meshes, named `…:0_0` and `…:1_0`.
  - `LOD hides far cells`: a shell mesh 7 m away with LOD 6 has `visible === false` after `update`. At 5 m it is `visible === true`.
  - `per-instance colours are set for eelgrass`: `mesh.instanceColor` is not null.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npm test` and the munitions parity check. Expected: PASS. Munitions sets no `cellSize`, so its batches are unchanged.
- [ ] **Step 5: Check by eye and on a phone.**
  - In the snapshot run plus the reference, check `vp_meadow` against the reference: blade cards cut out, with the yellow-green to dark tint spread.
  - Open `/en/scenes/seagrass-meadow` on a phone (or Chrome device mode with `pointer: coarse`): cards cut out, not opaque.
  - Run `__sceneEngine.renderer.info.render.triangles` at each hotspot in the console. Expected: under 100k (the README measured 26k–89k).
- [ ] **Step 6: Commit** `feat: eelgrass cards, cell batching and distance LOD for vegetation`.

### Task B4: Water surface with Snell's window

**Files:**
- Create: `src/scenes/seagrass-meadow/waterSurface.ts`
- Modify: `src/scenes/seagrass-meadow/index.ts` (add `waterSurface({ height: 3.6, size: 90 })`)

**Interfaces:**
- Produces: `waterSurface(options: { height: number; size: number }): SceneModule`, using `setup` only. It adds a `ShaderMaterial` plane built from `context.waterGlsl` and `context.uniforms`, porting S2 `index.html:2002-2028`, and disposes its geometry and material.

- [ ] **Step 1: Write the failing test** `the surface sits at the given height and is removed on dispose`. Build it with a fake `ModuleContext` (a real `Group` root and real uniforms from `createUniforms`). Assert a mesh with `position.y === 3.6` is under `root`, and that after `dispose()` it is gone.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Compare `vp_monitor` against the reference by eye. Expected: the bright rippled window overhead, water colour outside it, and the pier deck above the surface hidden.
- [ ] **Step 6: Commit** `feat: water surface with Snell's window for shallow scenes`.

### Task B5: Look review against the reference viewer, docs, PR

**Files:**
- Modify: `src/scenes/seagrass-meadow/index.ts` (only if a value was wrong when ported, not for tuning)
- Modify: `docs/contracts.md`, `README.md`

- [ ] **Step 1:** Run `npm run snapshots -- --scene seagrass-meadow --out snapshots/s2-final --reference http://localhost:8000/` and put each pair side by side.
  - Anything that differs because of a porting mistake gets fixed.
  - Anything that only differs because the app frames the camera differently is noted in the PR.
  - Look tuning is not part of this task: the values are still to be decided with the 3D team (decision 5).
- [ ] **Step 2:** Run the munitions parity check one last time against `snapshots/main`. Expected: PASS.
- [ ] **Step 3: Update the docs.**
  - `docs/contracts.md`: "Local scene packages" covers both scenes. Add a short "Taking a new scene" checklist:
    1. Copy the files to `public/local/scenes/<slug>/`.
    2. Paste the reference viewer's `WATER` preset into a new `src/scenes/<slug>/index.ts`.
    3. Diff the reference viewer against the closest existing scene's viewer to find new modules.
    4. Add mock content.
    5. Run the anchor test and the snapshots.
  - `README.md`: the look comes from the scene definition, not `themes.ts`.
- [ ] **Step 4:** Run `npm run lint && npm run typecheck && npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `docs: seagrass meadow and the new-scene checklist`. Open PR B.

---

# PR C (kiel-sealevel-cms): `seagrass-meadow` demo seed

### Task C1: Seed the second scene

**Files (in `../kiel-sealevel-cms`, after `git pull` on `main`, which is 5 commits behind):**
- Modify: `src/bootstrap/demo.ts` and `src/bootstrap/data/demo.json`, or add `src/bootstrap/data/seagrass-meadow.json`. Follow whichever generalises `demo.ts` with less change: today it seeds one `scene` with `SEED_VERSION = "demo-v1"` and uploads `seabed_scene.glb` as the required `model`.
- Test: the CMS repo's existing test setup for bootstrap, if any; otherwise a seeded local run is the check.

**Content:**
- Slug `seagrass-meadow`. Title: EN "Seagrass meadow", DE "Seegraswiese". Confirm the titles with the content owner in the PR.
- Viewpoints and hotspots as in B1, with `sourceId` (`HS-07` to `HS-12`) and `textRef` (`CT-07` to `CT-12`) taken from the reference lines. They are kept in the seed for traceability, not shown to visitors.
- DE fields copy EN, marked as awaiting translation in the PR.
- `model`: upload S2's `seabed_scene.glb` the same way `munitions` uploads its file. The frontend uses the local package anyway, and the CMS field is required.
- A separate seed version key, so existing databases get the new scene without re-seeding `munitions`.

- [ ] **Step 1:** Start the CMS on an empty database and run the frontend with `npm run dev`. Expected: the landing page lists both scenes. `/de/scenes/seagrass-meadow` and `/en/scenes/seagrass-meadow` open with all 6 hotspots visible and no "anchor missing" warning in the console.
- [ ] **Step 2:** Restart the CMS on the existing database. Expected: no duplicate scenes, and `munitions` is untouched.
- [ ] **Step 3: Commit** in the CMS repo `feat: seed the seagrass meadow demo scene` and open PR C.

---

## Follow-ups, not in this plan

- A dev-only look tuning panel, if the tuning session with the 3D team needs live sliders (decision 5).
- Moving `munitions` to cell batching and LOD for performance, checked with the snapshot script.
- Hosting multi-file scene packages in the CMS (decision 4). Only the `root` URL changes.
- The temperature chart for `hs_warming`, once the City of Kiel figures (DATA-01) arrive, as a CMS image.
