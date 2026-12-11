import {
  AgXToneMapping,
  Box3,
  Color,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  NoToneMapping,
  Vector3,
  Vector4,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import { disposeObject } from '../disposeObject';
import { createLoader } from '../loadModel';
import type { SceneLook } from '../SceneLook';
import {
  createPlume,
  createSurvey,
  type EffectContext,
  type Overlay,
} from './effects';
import { batchPileShells } from './pileShells';
import type { ScenePackage } from '@/scenes/types';
import type {
  ModuleContext,
  ModuleInstance,
  SceneDefinition,
} from './definition';
import { createVegetation, type VegetationData } from './vegetation';
import { createUniforms, createWater, WATER_GLSL, waterize } from './water';

export interface LoadedPackage {
  root: Group;
  look: SceneLook;
}

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
] as const;
type TextureKey = (typeof TEXTURE_KEYS)[number];
/** A chapter is drawn while the camera is this close to its centre (past full fog), so a flight between two shows both. */
const CHAPTER_DRAW_MARGIN = 4;
/** Every casing, the mine and the crate grow a thicker turf halo. */
const TURF_HALO = /^PROP_(Shell|Pile_Shell|Mine|Crate)/;

/** Phones get no live shadows, smaller caustics, fewer fuzz shells and a lower pixel ratio. */
export function isPhoneTier() {
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    Math.min(window.innerWidth, window.innerHeight) < 500
  );
}

function standardMaterials(root: Object3D) {
  const out: MeshStandardMaterial[] = [];
  root.traverse((object) => {
    const material = (object as Mesh).material;
    if ((material as MeshStandardMaterial | undefined)?.isMeshStandardMaterial)
      out.push(material as MeshStandardMaterial);
  });
  return out;
}

function texturesOf(root: Object3D) {
  const out = new Set<Texture>();
  for (const material of standardMaterials(root))
    for (const key of TEXTURE_KEYS) if (material[key]) out.add(material[key]);
  return [...out];
}

/**
 * Runs the scene's module instances in definition order, and in reverse for `dispose`. A camera shot belongs
 * to the first module that takes it, and its updates and cancellation go to that module only.
 */
export function runModules(instances: readonly ModuleInstance[]) {
  let shot: ModuleInstance | null = null;
  return {
    update(seconds: number, delta: number) {
      for (const instance of instances) instance.update?.(seconds, delta);
    },
    setStage(centre: Vector3) {
      for (const instance of instances) instance.setStage?.(centre);
    },
    prepare(pack: Object3D, kind: 'pack' | 'detail' = 'pack') {
      for (const instance of instances) instance.prepare?.(pack, kind);
    },
    ready() {
      for (const instance of instances) instance.ready?.();
    },
    focus(anchor: string | null) {
      for (const instance of instances) instance.focus?.(anchor);
    },
    startCameraShot(anchor: string, reducedMotion: boolean) {
      shot = null;
      for (const instance of instances)
        if (instance.startCameraShot?.(anchor, reducedMotion)) {
          shot = instance;
          return true;
        }
      return false;
    },
    updateCameraShot(seconds: number, delta: number) {
      return shot?.updateCameraShot?.(seconds, delta) ?? false;
    },
    cancelCameraShot() {
      shot?.cancelCameraShot?.();
    },
    dispose() {
      for (const instance of [...instances].reverse()) instance.dispose();
    },
  };
}

export async function loadScenePackage(
  pkg: ScenePackage,
  definition: SceneDefinition,
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  /** Where the effect labels go, and the language to write them in. */
  overlay: Overlay,
  onProgress: (fraction: number) => void,
): Promise<LoadedPackage> {
  const phone = isPhoneTier();
  const { look: waterLook, stage } = definition;
  const uniforms = createUniforms(waterLook, stage, pkg.root);
  const {
    loadAsync,
    parseAsync,
    dispose: disposeLoader,
  } = createLoader(renderer);
  const load = (file: string, progress?: (fraction: number) => void) =>
    loadAsync(pkg.root + file, (event) => {
      if (progress && event.lengthComputable)
        progress(event.loaded / event.total);
    });
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  // AgX unless the look says otherwise, matched to the artist's Cycles renders.
  renderer.toneMapping =
    waterLook.tm === 'neutral' ? NeutralToneMapping : AgXToneMapping;
  renderer.toneMappingExposure = waterLook.exposure;
  renderer.shadowMap.enabled = !phone;
  scene.background = null;
  scene.fog = null;

  const root = new Group();
  root.name = 'scene-package';
  scene.add(root);

  // Chapters: every mesh belongs to the chapter whose centre is nearest.
  const chapters = pkg.chapters.map((chapter) => ({
    ...chapter,
    centre: new Vector3(...chapter.centre),
    objects: [] as Object3D[],
    visible: true,
  }));
  const chapterOf = (point: Vector3) => {
    let best = chapters[0]!;
    let bestDistance = Infinity;
    for (const chapter of chapters) {
      const distance =
        (point.x - chapter.centre.x) ** 2 + (point.z - chapter.centre.z) ** 2;
      if (distance < bestDistance) {
        best = chapter;
        bestDistance = distance;
      }
    }
    return best;
  };
  const box = new Box3();
  const centre = new Vector3();
  const assignChapter = (object: Object3D, at?: Vector3) => {
    const chapter = chapterOf(
      at ?? box.setFromObject(object).getCenter(centre),
    );
    object.visible = chapter.visible;
    chapter.objects.push(object);
  };

  const findObject = (name: string) => root.getObjectByName(name) ?? null;
  const context: ModuleContext = {
    root,
    scene,
    renderer,
    camera,
    uniforms,
    waterGlsl: WATER_GLSL,
    phone,
    overlay,
    look: waterLook,
    stage,
    packageRoot: pkg.root,
    chapters,
    findObject,
    assignChapter,
    waterize: (material, options) =>
      waterize(material, uniforms, options, definition.modules),
  };
  const modules = runModules(
    definition.modules.flatMap((module) => module.setup?.(context) ?? []),
  );

  // The chapter-2 sea floor shares chapter 1's materials: patch each material once.
  const waterized = new WeakSet<MeshStandardMaterial>();
  const occludedMaterials = new WeakMap<
    MeshStandardMaterial,
    MeshStandardMaterial
  >();
  // The turf facing the camera is baked into the mine's maps; the shells only fringe the silhouette.
  const fuzzShells = phone ? 2 : 4;

  /**
   * The mine's fouling fringe: a decimated copy of the prop carrying `_fuzz`, drawn as stacked shells in
   * one instanced draw. Each shell alpha-tests a strand lattice taken at the base surface position.
   */
  function makeShellFuzz(proxy: Mesh) {
    const geometry = proxy.geometry;
    const parent = proxy.parent;
    proxy.removeFromParent();
    if (!geometry.attributes._fuzz || !parent) return;
    const material = new MeshStandardMaterial({
      color: new Color(0.085, 0.072, 0.044),
      roughness: 1,
      metalness: 0,
    });
    waterize(material, uniforms);
    const base = material.onBeforeCompile;
    const fuzzUniforms = {
      uFuzzLen: { value: 0.03 },
      uFuzzDen: { value: 170.0 },
      // The outermost layer would be fully discarded, so it isn't drawn.
      uShells: { value: fuzzShells + 1 },
    };
    material.onBeforeCompile = (
      shader: WebGLProgramParametersWithUniforms,
      r: WebGLRenderer,
    ) => {
      base.call(material, shader, r);
      Object.assign(shader.uniforms, fuzzUniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float _fuzz;\nuniform float uFuzzLen, uShells;\nvarying vec3 vFBase; varying float vFz, vFh;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vFh = (float(gl_InstanceID) + 1.0) / uShells;
          vFz = _fuzz; vFBase = position;
          float fLen = uFuzzLen * smoothstep(0.12, 0.7, _fuzz);
          transformed += objectNormal * vFh * fLen;
          transformed += vec3(0.7, 0.0, 0.35) * fLen * 0.55 * vFh * vFh * sin(uTime * 0.9 + position.x * 9.0 + position.z * 6.0);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uFuzzDen;
          varying vec3 vFBase; varying float vFz, vFh;
          float fzh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`,
        )
        .replace(
          '#include <alphatest_fragment>',
          `{
            vec3 q = vFBase * uFuzzDen, cell = floor(q), fq = fract(q) - 0.5;
            float keep = smoothstep(0.12, 0.75, vFz);
            if (fzh(cell) > keep * 0.95) discard;
            vec3 jit = vec3(fzh(cell + 1.3), fzh(cell + 2.7), fzh(cell + 4.1)) - 0.5;
            float tall = 0.45 + 0.55 * fzh(cell + 7.7);
            if (vFh > tall) discard;
            float ndv = abs(dot(normalize(vNormal), normalize(vViewPosition)));
            if (fzh(cell + 5.5) < smoothstep(0.2, 0.65, ndv)) discard;
            float rad = 0.46 * pow(1.0 - vFh / tall, 0.5) * (0.7 + 0.5 * fzh(cell + 9.1));
            if (length(fq - jit * 0.45) > rad) discard;
            diffuseColor.rgb *= mix(0.72, 1.05, vFh / tall) * (0.8 + 0.4 * fzh(cell + 3.3));
          }
          #include <alphatest_fragment>`,
        );
    };
    material.customProgramCacheKey = () => 'water-fuzz';
    const shells = new InstancedMesh(geometry, material, fuzzShells);
    shells.name = proxy.name;
    shells.position.copy(proxy.position);
    shells.quaternion.copy(proxy.quaternion);
    shells.scale.copy(proxy.scale);
    shells.receiveShadow = true;
    parent.add(shells);
  }

  // Turf halos: footprint centre and half the largest horizontal extent + 0.2 m.
  const turfHalos = new Map<string, Vector4>();
  const haloSize = new Vector3();
  function addTurfHalos(pack: Object3D) {
    pack.updateMatrixWorld(true);
    pack.traverse((object) => {
      if (!(object as Mesh).isMesh || !TURF_HALO.test(object.name)) return;
      box.setFromObject(object).getCenter(centre);
      box.getSize(haloSize);
      turfHalos.set(
        object.name,
        new Vector4(
          centre.x,
          centre.y,
          centre.z,
          Math.max(haloSize.x, haloSize.z) * 0.5 + 0.2,
        ),
      );
    });
    const slots = uniforms.uTurfPts.value;
    [...turfHalos.values()]
      .slice(0, slots.length)
      .forEach((halo, i) => slots[i]!.copy(halo));
  }

  /** Water, shadows and chapters for a freshly loaded pack. */
  function prepare(pack: Object3D) {
    addTurfHalos(pack);
    const fuzzProxies: Mesh[] = [];
    pack.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      if (mesh.name.startsWith('FX_Fuzz_')) {
        fuzzProxies.push(mesh);
        return;
      }
      mesh.receiveShadow = true;
      mesh.castShadow = !mesh.name.startsWith('ENV_');
      let material = mesh.material as MeshStandardMaterial;
      const sunOcclusion =
        mesh.geometry.getAttribute('_sun_occlusion')?.itemSize === 1;
      if (sunOcclusion) {
        // A glTF material can be shared by primitives with and without the mask.
        let variant = occludedMaterials.get(material);
        if (!variant) {
          variant = material.clone();
          occludedMaterials.set(material, variant);
        }
        material = variant;
        mesh.material = material;
      }
      for (const key of TEXTURE_KEYS)
        if (material[key]) material[key].anisotropy = maxAnisotropy;
      // The sea floor: the seabed chunks and the pile's sand mound, sharing one material.
      const sand = stage.ground.test(mesh.name);
      if (!waterized.has(material)) {
        waterized.add(material);
        waterize(material, uniforms, { sand, sunOcclusion });
      }
    });
    for (const proxy of fuzzProxies) makeShellFuzz(proxy);
    modules.prepare(pack);
    pack.updateMatrixWorld(true);
    pack.traverse((object) => {
      // The skirt runs under every chapter, so it is always drawn.
      if ((object as Mesh).isMesh && object.name !== 'ENV_Seabed_Skirt')
        assignChapter(object);
    });
  }

  const base = await load(pkg.base, onProgress).catch((error: unknown) => {
    disposeLoader();
    throw error;
  });
  root.add(base.scene);
  prepare(base.scene);
  // The turf sampler needs the original per-shell footprints queued by prepare().
  for (const chapter of chapters)
    chapter.objects = batchPileShells(base.scene, chapter.objects);

  const [, vegetation] = await Promise.all([
    Promise.all(
      chapters.map(async (chapter) => {
        if (!chapter.pack) return;
        try {
          const gltf = await load(chapter.pack);
          root.add(gltf.scene);
          prepare(gltf.scene);
        } catch (error) {
          console.error(`[scene] Chapter pack ${chapter.pack} failed`, error);
        }
      }),
    ),
    pkg.vegetation
      ? Promise.all([
          load(pkg.vegetation.meshes),
          fetch(pkg.root + pkg.vegetation.instances).then(
            (response) => response.json() as Promise<VegetationData>,
          ),
        ]).catch((error: unknown) => {
          console.error('[scene] Vegetation failed to load', error);
          return null;
        })
      : null,
  ]);

  const plants = vegetation
    ? createVegetation(vegetation[0].scene, vegetation[1], uniforms, chapterOf)
    : null;
  if (plants) root.add(plants.group);

  const water = createWater(
    renderer,
    scene,
    camera,
    uniforms,
    phone,
    waterLook,
    stage,
  );
  let disposed = false;

  const effects: EffectContext = {
    root,
    uniforms,
    waterGlsl: WATER_GLSL,
    renderer,
    camera,
    overlay,
    assignChapter,
  };
  const plume = definition.plume
    ? createPlume(definition.plume, effects)
    : null;
  const surveyChapter = chapters.find(
    (chapter) => chapter.id === definition.survey?.chapter,
  );
  const survey =
    definition.survey && surveyChapter
      ? createSurvey(definition.survey, surveyChapter.centre, effects)
      : null;
  modules.ready();
  stage.focus.forEach(([name, radius], i) => {
    const node = findObject(name);
    const slot = uniforms.uFocus.value[i];
    if (node && slot) {
      const p = node.getWorldPosition(new Vector3());
      slot.set(p.x, p.y, p.z, radius);
    }
  });

  // Submit at most one detail texture upload per rendered frame. A single upload can exceed a time budget.
  const uploadQueue: { texture: Texture; file: string; done: () => void }[] =
    [];
  const uploaded = new WeakSet<Texture>();
  const detailRequests = new AbortController();
  const profile =
    new URLSearchParams(window.location.search).get('perf') === '1';
  const measure = (file: string, phase: string, start: number) => {
    if (profile) performance.measure(`S1 ${file} ${phase}`, { start });
  };
  const queueUploads = (textures: Set<Texture>, file: string) =>
    Promise.all(
      [...textures]
        .filter((texture) => !uploaded.has(texture))
        .map(
          (texture) =>
            new Promise<void>((done) =>
              uploadQueue.push({ texture, file, done }),
            ),
        ),
    );
  const pumpUploads = () => {
    const item = uploadQueue.shift();
    if (!item) return;
    if (!uploaded.has(item.texture)) {
      const start = performance.now();
      renderer.initTexture(item.texture);
      measure(item.file, 'texture submit (CPU)', start);
      uploaded.add(item.texture);
    }
    item.done();
  };

  let activeChapter: (typeof chapters)[number] | null = null;
  const setStage = (chapter: (typeof chapters)[number]) => {
    if (activeChapter === chapter) return;
    const first = activeChapter === null;
    activeChapter = chapter;
    water.setStage(chapter.centre);
    plants?.setStage(chapter.centre);
    modules.setStage(chapter.centre);
    if (!first) for (const pack of pkg.detail) loadDetailIfIn(pack, chapter);
  };

  const showChapters = (near: Vector3) => {
    for (const chapter of chapters) {
      const dx = near.x - chapter.centre.x;
      const dz = near.z - chapter.centre.z;
      const visible =
        Math.hypot(dx, dz) < waterLook.visibility + CHAPTER_DRAW_MARGIN;
      if (chapter.visible === visible) continue;
      chapter.visible = visible;
      for (const object of chapter.objects) object.visible = visible;
      water.invalidateShadows();
    }
  };

  // Close-up packs: the same meshes with sharp textures, swapped onto the base materials once uploaded.
  const detailState = new Map<string, 'loading' | 'ready'>();
  const detailCentre = (pack: ScenePackage['detail'][number]) => {
    const object = findObject(pack.objects[0]!) as Mesh | null;
    if (!object?.geometry) return null;
    object.geometry.computeBoundingSphere();
    return object.geometry
      .boundingSphere!.center.clone()
      .applyMatrix4(object.matrixWorld);
  };
  function loadDetail(pack: ScenePackage['detail'][number]) {
    if (detailState.has(pack.file)) return;
    detailState.set(pack.file, 'loading');
    const url = new URL(pkg.root + pack.file, document.baseURI);
    const fetchStart = performance.now();
    fetch(url, { signal: detailRequests.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const buffer = await response.arrayBuffer();
        measure(pack.file, 'fetch', fetchStart);
        const parseStart = performance.now();
        const gltf = await parseAsync(buffer, new URL('.', url).href);
        measure(pack.file, 'parse and decode', parseStart);
        return gltf;
      })
      .then(async (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene);
          return;
        }
        const fuzz: Mesh[] = [];
        const drop: Mesh[] = [];
        const swaps: [
          MeshStandardMaterial,
          MeshStandardMaterial,
          TextureKey,
        ][] = [];
        gltf.scene.traverse((object) => {
          const mesh = object as Mesh;
          if (!mesh.isMesh) return;
          if (mesh.name.startsWith('FX_Fuzz_')) {
            fuzz.push(mesh);
            return;
          }
          const target = findObject(mesh.name) as Mesh | null;
          const sharp = mesh.material as MeshStandardMaterial;
          if (target)
            for (const key of TEXTURE_KEYS)
              if (sharp[key]) {
                sharp[key].anisotropy = maxAnisotropy;
                swaps.push([
                  target.material as MeshStandardMaterial,
                  sharp,
                  key,
                ]);
              }
          drop.push(mesh);
        });
        for (const mesh of drop) mesh.removeFromParent();
        for (const proxy of fuzz) makeShellFuzz(proxy);
        const uploadStart = performance.now();
        const compileStart = uploadStart;
        await Promise.all([
          queueUploads(
            new Set([
              ...swaps.map(([, sharp, key]) => sharp[key]!),
              ...texturesOf(gltf.scene),
            ]),
            pack.file,
          ).then(() => measure(pack.file, 'upload queue', uploadStart)),
          renderer
            .compileAsync(gltf.scene, camera, scene)
            .catch(() => {})
            .then(() => measure(pack.file, 'shader warm-up', compileStart)),
        ]);
        if (disposed) {
          for (const mesh of drop) disposeObject(mesh);
          disposeObject(gltf.scene);
          return;
        }
        for (const mesh of drop) mesh.geometry.dispose();
        for (const [material, sharp, key] of swaps) {
          const old = material[key];
          if (old && old !== sharp[key]) old.dispose();
          material[key] = sharp[key];
        }
        root.add(gltf.scene);
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((object) => {
          if ((object as Mesh).isMesh) assignChapter(object);
        });
        water.invalidateShadows();
        detailState.set(pack.file, 'ready');
      })
      .catch((error: unknown) => {
        if (disposed) return;
        console.error(`[scene] Close-up pack ${pack.file} failed`, error);
        detailState.delete(pack.file);
      });
  }
  function loadDetailIfIn(
    pack: ScenePackage['detail'][number],
    chapter: (typeof chapters)[number],
  ) {
    const at = detailCentre(pack);
    if (at && chapterOf(at) === chapter) loadDetail(pack);
  }
  const loadDetailNear = (point: Vector3, slack = 1) => {
    for (const pack of pkg.detail) {
      const at = detailCentre(pack);
      if (at && at.distanceTo(point) < pack.radius * slack) loadDetail(pack);
    }
  };

  // Warm-up behind the loading screen: every shader compiled, including the shadow passes (one frame per
  // chapter), and every texture uploaded, so the first look at the mine doesn't stall.
  for (const chapter of chapters)
    for (const object of chapter.objects) object.visible = true;
  try {
    await renderer.compileAsync(scene, camera);
  } catch (error) {
    console.warn('[scene] Shader warm-up failed', error);
  }
  const keep = {
    position: camera.position.clone(),
    quaternion: camera.quaternion.clone(),
  };
  for (const chapter of chapters) {
    water.setStage(chapter.centre);
    camera.position.copy(chapter.centre).add(new Vector3(0, 1.5, 3));
    camera.lookAt(chapter.centre);
    camera.updateMatrixWorld();
    water.renderCaustics();
    renderer.render(scene, camera);
  }
  for (const texture of texturesOf(scene)) {
    renderer.initTexture(texture);
    uploaded.add(texture);
  }
  camera.position.copy(keep.position);
  camera.quaternion.copy(keep.quaternion);
  activeChapter = null;

  let sinceDetailCheck = 0;
  const look: SceneLook = {
    swayScale: stage.swayScale,
    pinRange: waterLook.visibility,
    // Nothing past full fog needs drawing.
    camera: { ...stage.camera, far: waterLook.visibility },
    maxPixelRatio: phone ? 1.5 : 2,
    pixelBudget: phone ? 1_000_000 : 2_500_000,
    idleFps: phone ? 30 : undefined,
    update(seconds, delta) {
      uniforms.uTime.value = seconds;
      showChapters(camera.position);
      setStage(chapterOf(camera.position));
      sinceDetailCheck += delta;
      if (sinceDetailCheck > 0.5) {
        sinceDetailCheck = 0;
        loadDetailNear(camera.position);
      }
      pumpUploads();
      plants?.update(seconds);
      plume?.update(delta);
      survey?.update(seconds, delta);
      modules.update(seconds, delta);
      water.renderCaustics();
    },
    focus(anchor) {
      plume?.focus(anchor);
      survey?.focus(anchor);
      modules.focus(anchor);
    },
    startCameraShot(anchor, reducedMotion) {
      if (survey?.startShot(anchor, reducedMotion)) {
        if (surveyChapter)
          for (const pack of pkg.detail) loadDetailIfIn(pack, surveyChapter);
        return true;
      }
      if (!modules.startCameraShot(anchor, reducedMotion)) return false;
      // The shot flies somewhere new: have that chapter's close-up packs coming.
      const node = findObject(anchor);
      if (node) {
        const chapter = chapterOf(node.getWorldPosition(new Vector3()));
        for (const pack of pkg.detail) loadDetailIfIn(pack, chapter);
      }
      return true;
    },
    updateCameraShot(seconds, delta) {
      return (
        survey?.updateShot(seconds, delta) ||
        modules.updateCameraShot(seconds, delta)
      );
    },
    cancelCameraShot() {
      survey?.cancelShot();
      modules.cancelCameraShot();
    },
    dispose() {
      disposed = true;
      detailRequests.abort();
      for (const item of uploadQueue.splice(0)) item.done();
      plume?.dispose();
      survey?.dispose();
      modules.dispose();
      plants?.dispose();
      water.dispose();
      disposeLoader();
      renderer.toneMapping = NoToneMapping;
      renderer.shadowMap.enabled = false;
    },
  };
  return { root, look };
}
