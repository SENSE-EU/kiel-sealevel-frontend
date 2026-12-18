import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type {
  ModuleContext,
  SceneModule,
} from '@/engine/underwater/definition';
import { createLabel, type LabelText } from '@/engine/underwater/effects';
import { createSurveyShot } from './surveyShot';

/**
 * The S1 hotspot 3 effect, ported from the 3D team's viewer (25 Nov 2026): a survey AUV flying lanes over
 * the mine field, its multibeam sonar mapping the bottom. A "made visible" layer with a label.
 */

export interface SurveyConfig {
  /** Hotspot that times the pass so the AUV crosses its view. */
  hotspot: string;
  /** Model node the camera settles on after the pass. */
  subject: string;
  /** Lanes along x at these z, relative to the chapter centre. */
  lanes: number[];
  from: number;
  to: number;
  height: number;
  /** Metres a second. */
  speed: number;
  /** Swath half-width on the floor (m). */
  halfWidth: number;
  label: LabelText;
}

/** The sonar swath's own uniforms, added to the shared ones while the scene is loaded. */
function createSurveyUniforms() {
  return {
    // The survey AUV's multibeam swath: xyz = AUV position, w = shown 0..1. uScanDir: xy = heading (xz),
    // z = swath half-width on the floor, w = trail fade length (m).
    uScan: { value: new Vector4() },
    uScanDir: { value: new Vector4(1, 0, 1.8, 4.0) },
  };
}
type SurveyUniforms = ReturnType<typeof createSurveyUniforms>;

/** Per-material weight, read from `material.userData` when the shader compiles. */
interface SurveyMaterialData {
  /** Whether the sonar maps it (default 1). */
  scanK?: number;
}

// The multibeam swath: a cyan scan line sweeping the bottom, leaving a fading depth-coloured map.
const SCAN_TINT_GLSL = /* glsl */ `
  if (uScan.w > 0.0 && uScanK > 0.0 && vWPos.y < uScan.y - 0.35) {
    vec2 sq = vWPos.xz - uScan.xz, sdr = uScanDir.xy;
    float al = dot(sq, sdr), ac = sq.x * sdr.y - sq.y * sdr.x;
    float inside = 1.0 - smoothstep(uScanDir.z * 0.85, uScanDir.z, abs(ac));
    if (inside > 0.0 && al < 0.3 && al > -uScanDir.w) {
      float scanLine = exp(-al * al / 0.0012);
      float trail = (1.0 - smoothstep(-0.08, 0.02, al)) * exp(al / (0.45 * uScanDir.w)) * smoothstep(-uScanDir.w, -0.8 * uScanDir.w, al);
      float hb = vWPos.y;
      vec3 bathy = mix(vec3(0.10, 0.30, 0.85), vec3(0.15, 0.80, 0.55), smoothstep(-0.3, 0.15, hb));
      bathy = mix(bathy, vec3(0.95, 0.85, 0.25), smoothstep(0.15, 0.9, hb));
      float cz = abs(fract(hb * 12.0) - 0.5) * 2.0;
      float contour = 1.0 - smoothstep(0.0, 0.12 + fwidth(hb * 12.0) * 2.0, 1.0 - cz);
      float k = inside * uScan.w * uScanK;
      outgoingLight = mix(outgoingLight, outgoingLight * 0.5 + bathy * (0.16 + 0.14 * contour), trail * k * 0.85);
      outgoingLight += vec3(0.45, 0.85, 1.0) * scanLine * k * 0.55;
    }
  }`;

/** A generic REMUS-type mapping AUV (2 m): yellow hull, dark tail cone, cruciform fins, mast and a 3-blade prop. */
function auvGeometry() {
  const L = 2.0;
  const R = 0.11;
  const profile = [
    [0.0, 0.0],
    [0.025, 0.02],
    [0.045, 0.1],
    [0.075, 0.24],
    [0.1, 0.4],
    [R, 0.52],
    [R, 1.7],
    [0.104, 1.8],
    [0.088, 1.88],
    [0.062, 1.95],
    [0.03, 1.99],
    [0.0, L],
  ] as const;
  const hull = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    20,
  );
  const position = hull.attributes.position!;
  const colours = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    let c = [0.62, 0.42, 0.03];
    if (y < 0.52) c = [0.035, 0.035, 0.04];
    else if (y > 1.05 && y < 1.12) c = [0.22, 0.22, 0.22];
    else if (y > 1.93) c = [0.05, 0.05, 0.055];
    colours.set(c, i * 3);
  }
  hull.setAttribute('color', new BufferAttribute(colours, 3));
  hull.rotateZ(-Math.PI / 2);
  hull.translate(-L / 2, 0, 0);
  const body: BufferGeometry[] = [hull];
  const tint = (geometry: BufferGeometry, rgb = [0.04, 0.04, 0.045]) => {
    const n = geometry.attributes.position!.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(rgb, i * 3);
    geometry.setAttribute('color', new BufferAttribute(c, 3));
    return geometry;
  };
  for (let k = 0; k < 4; k++) {
    const shape = new Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0.13, 0);
    shape.lineTo(0.1, 0.1);
    shape.lineTo(0.03, 0.1);
    shape.lineTo(0, 0);
    const fin = new ExtrudeGeometry(shape, {
      depth: 0.008,
      bevelEnabled: false,
    });
    fin.translate(-L / 2 + 0.16, 0.04, -0.004);
    fin.rotateX((k * Math.PI) / 2);
    body.push(tint(fin));
  }
  const blades: BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const blade = new BoxGeometry(0.006, 0.075, 0.022);
    blade.translate(0, 0.04, 0);
    blade.rotateY(0.5);
    blade.rotateX((k * 2 * Math.PI) / 3);
    blades.push(tint(blade, [0.1, 0.09, 0.08]));
  }
  const mast = new CylinderGeometry(0.008, 0.012, 0.12, 6);
  mast.translate(-0.55, 0.104 - 0.008 + 0.06, 0);
  body.push(tint(mast));
  const dome = new SphereGeometry(0.045, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1.6, 0.5, 1.0);
  dome.rotateX(Math.PI);
  dome.translate(0.15, -R + 0.01, 0);
  body.push(tint(dome, [0.12, 0.12, 0.12]));
  return { body: merge(body), blades: merge(blades) };
}

/** Merges positions, normals and colours of a few small parts into one geometry. */
function merge(parts: BufferGeometry[]) {
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  for (const part of parts) {
    const flat = part.index ? part.toNonIndexed() : part;
    if (!flat.attributes.normal) flat.computeVertexNormals();
    positions.push(...(flat.attributes.position!.array as Float32Array));
    normals.push(...(flat.attributes.normal!.array as Float32Array));
    colours.push(...(flat.attributes.color!.array as Float32Array));
    part.dispose();
    if (flat !== part) flat.dispose();
  }
  const merged = new BufferGeometry();
  merged.setAttribute('position', new Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return merged;
}

/**
 * Hotspot 3: the AUV flies a lawnmower survey over the chapter's mine field, its sonar a translucent cyan
 * fan with pings travelling down, and on the bottom a sweeping scan line leaving a fading depth map (in the
 * water shaders). Always flying in the chapter; brighter, labelled and timed to cross the view at its hotspot.
 */
function createSurvey(
  config: SurveyConfig,
  centre: Vector3,
  context: ModuleContext,
  uniforms: SurveyUniforms,
) {
  const { camera, root } = context;
  const disposables: { dispose(): void }[] = [];
  const waypoints: Vector3[] = [];
  const lanes = config.lanes.map((z) => z + centre.z);
  lanes.forEach((z, i) => {
    const [a, b] = i % 2 ? [config.to, config.from] : [config.from, config.to];
    waypoints.push(
      new Vector3(centre.x + a, config.height, z),
      new Vector3(centre.x + (a + b) / 2, config.height, z),
      new Vector3(centre.x + b, config.height, z),
    );
  });
  waypoints.push(
    new Vector3(
      centre.x + config.from - 1.6,
      config.height + 0.3,
      lanes.at(-1)!,
    ),
    new Vector3(centre.x + config.from - 1.6, config.height + 0.3, lanes[0]!),
  );
  const curve = new CatmullRomCurve3(waypoints, true, 'centripetal', 0.5);
  const length = curve.getLength();
  const subject = root.getObjectByName(config.subject) as Mesh | undefined;
  if (subject?.isMesh && !subject.geometry.boundingSphere)
    subject.geometry.computeBoundingSphere();
  const sphere = subject?.isMesh ? subject.geometry.boundingSphere : null;
  const station = root
    .getObjectByName(config.hotspot)
    ?.getWorldPosition(new Vector3());
  const shot =
    sphere && subject
      ? createSurveyShot(
          camera,
          curve,
          length,
          config.speed,
          subject.localToWorld(sphere.center.clone()),
          centre,
          station,
        )
      : null;

  const { body, blades } = auvGeometry();
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0,
  });
  (material.userData as SurveyMaterialData).scanK = 0;
  context.waterize(material);
  const group = new Group();
  group.name = 'FX_AUV';
  const hull = new Mesh(body, material);
  const prop = new Mesh(blades, material);
  prop.position.set(-1.01, 0, 0);
  group.add(hull, prop);
  for (const mesh of [hull, prop]) {
    mesh.castShadow = false;
    mesh.receiveShadow = true;
  }
  disposables.push(body, blades, material);

  // The multibeam fan: across the track, pointing down, 90 degrees wide. The floor clips it.
  const SEGMENTS = 28;
  const reach = 3.4;
  const fanPositions = [0, -0.11, 0];
  const fanRadius = [0];
  const fanAngle = [0];
  const fanIndex: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = -Math.PI / 4 + (i / SEGMENTS) * (Math.PI / 2);
    for (const t of [0.5, 1.0]) {
      fanPositions.push(
        0,
        -0.11 - Math.cos(a) * reach * t,
        Math.sin(a) * reach * t,
      );
      fanRadius.push(t);
      fanAngle.push(i / SEGMENTS);
    }
  }
  for (let i = 0; i < SEGMENTS; i++) {
    const m0 = 1 + i * 2;
    const m1 = m0 + 2;
    fanIndex.push(0, m0, m1, m0, m0 + 1, m1 + 1, m0, m1 + 1, m1);
  }
  const fanGeometry = new BufferGeometry();
  fanGeometry.setAttribute(
    'position',
    new Float32BufferAttribute(fanPositions, 3),
  );
  fanGeometry.setAttribute('aR', new Float32BufferAttribute(fanRadius, 1));
  fanGeometry.setAttribute('aA', new Float32BufferAttribute(fanAngle, 1));
  fanGeometry.setIndex(fanIndex);
  const fanUniforms = { uTime: context.uniforms.uTime, uOn: { value: 0 } };
  const fanMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: fanUniforms,
    vertexShader: `attribute float aR, aA; varying float vR, vA; varying vec3 vW;
      void main(){ vR = aR; vA = aA; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uOn; varying float vR, vA; varying vec3 vW;
      void main(){
        float edge = smoothstep(0.0, 0.08, vA) * smoothstep(1.0, 0.92, vA);
        float body = 0.11 * (1.0 - vR * 0.5);
        float ping = 0.0;
        for (int k = 0; k < 2; k++) { float f = fract(uTime * 0.9 + float(k) * 0.5); ping += exp(-pow((vR - f) / 0.035, 2.0)) * (1.0 - f); }
        float beams = 0.5 + 0.5 * sin(vA * 120.0);
        float a = (body + ping * 0.45) * edge * (0.6 + 0.4 * beams) * uOn;
        float d = length(vW - cameraPosition); a *= 1.0 - smoothstep(4.0, 11.0, d);
        gl_FragColor = vec4(vec3(0.45, 0.85, 1.0) * a, a);
      }`,
  });
  const fan = new Mesh(fanGeometry, fanMaterial);
  fan.frustumCulled = false;
  fan.renderOrder = 2;
  group.add(fan);
  disposables.push(fanGeometry, fanMaterial);
  root.add(group);
  context.assignChapter(group, centre);

  const label = createLabel(context.overlay, config.label, false);
  let level = 0.85;
  let focusTarget = 0.85;
  let labelled = false;
  let phase = 0;
  let time = 0;
  /** The camera is flying to the hotspot: the pass is timed again on arrival, if the AUV is out of view. */
  let waitingForArrival = false;
  const hotspot = root.getObjectByName(config.hotspot);
  const view = root.getObjectByName(`${config.hotspot}_view`);
  const viewAt = view?.getWorldPosition(new Vector3()) ?? null;
  const onScreen = new Vector3();
  /**
   * Puts the AUV on its lane so it passes the hotspot `lead` seconds from now: it enters the view about a
   * second after the camera lands and crosses the middle of it.
   */
  function timePass(lead: number) {
    if (!hotspot) return;
    const at = hotspot.getWorldPosition(new Vector3());
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i <= 400; i++) {
      curve.getPointAt(i / 400, point);
      const d = (point.x - at.x) ** 2 + (point.z - at.z) ** 2;
      if (d < bestDistance) {
        bestDistance = d;
        best = i / 400;
      }
    }
    const want = (best - (lead * config.speed) / length + 1) % 1;
    phase = want - (time * config.speed) / length;
  }
  /** About how long the camera takes to land at the hotspot's view (it eases in at about 2.2 per second). */
  const flightSeconds = () =>
    viewAt
      ? Math.log(Math.max(1, camera.position.distanceTo(viewAt) / 0.3)) / 2.2
      : 0;
  const CROSSING_LEAD = 2.5;
  const point = new Vector3();
  const tangent = new Vector3();
  const ahead = new Vector3();
  const labelAt = new Vector3();

  return {
    startShot(anchor: string, reducedMotion: boolean) {
      if (anchor !== config.hotspot || !shot) return false;
      waitingForArrival = false;
      shot.start(reducedMotion);
      return true;
    },
    updateShot(seconds: number, delta: number) {
      const u = shot?.update(delta);
      if (u === undefined) return false;
      phase = u - (seconds * config.speed) / length;
      return true;
    },
    cancelShot() {
      shot?.cancel();
    },
    /** Featured at its hotspot: brighter, labelled, and timed to cross the view. */
    focus(anchor: string | null) {
      const on = anchor === config.hotspot;
      focusTarget = on ? 1 : 0.85;
      labelled = on;
      waitingForArrival = on;
      if (on) timePass(flightSeconds() + CROSSING_LEAD);
    },
    update(seconds: number, delta: number) {
      time = seconds;
      // Our flights take longer than the artist's viewer: by arrival the timed pass can be over.
      if (
        waitingForArrival &&
        viewAt &&
        camera.position.distanceTo(viewAt) < 0.5
      ) {
        waitingForArrival = false;
        onScreen.copy(group.position).project(camera);
        if (
          onScreen.z >= 1 ||
          Math.abs(onScreen.x) > 1.1 ||
          Math.abs(onScreen.y) > 1.1
        )
          timePass(CROSSING_LEAD);
      }
      level += (focusTarget - level) * Math.min(1, delta * 1.5);
      const u = ((((seconds * config.speed) / length + phase) % 1) + 1) % 1;
      curve.getPointAt(u, point);
      curve.getTangentAt(u, tangent);
      curve.getTangentAt((u + 0.004) % 1, ahead);
      const turn = Math.atan2(
        tangent.x * ahead.z - tangent.z * ahead.x,
        tangent.x * ahead.x + tangent.z * ahead.z,
      );
      const straight = 1 - Math.min(1, Math.abs(turn) * 18);
      group.position.set(
        point.x,
        point.y + 0.02 * Math.sin(seconds * 0.7),
        point.z,
      );
      group.rotation.set(0, Math.atan2(-tangent.z, tangent.x), 0);
      group.rotateX(-turn * 6.0);
      prop.rotation.x = seconds * 14.0;
      const on = level * straight * (group.visible ? 1 : 0);
      fanUniforms.uOn.value = on;
      uniforms.uScan.value.set(point.x, point.y, point.z, on);
      const flat = Math.hypot(tangent.x, tangent.z) || 1;
      uniforms.uScanDir.value.set(
        tangent.x / flat,
        tangent.z / flat,
        config.halfWidth,
        4.0,
      );
      label.update(
        labelled && on > 0.3 ? labelAt.copy(point).setY(point.y + 0.35) : null,
        camera,
      );
    },
    dispose() {
      uniforms.uScan.value.w = 0;
      label.dispose();
      group.removeFromParent();
      for (const item of disposables) item.dispose();
    },
  };
}

/** A survey AUV flying lanes over one chapter, featured at its hotspot. */
export function survey(
  config: SurveyConfig & { chapter: string },
): SceneModule {
  return {
    name: 'survey',
    shader: {
      declarations: 'uniform vec4 uScan, uScanDir;',
      tint: SCAN_TINT_GLSL,
      perMaterial: { uScanK: (_options, data) => data.scanK ?? 1 },
    },
    setup(context) {
      const uniforms = createSurveyUniforms();
      Object.assign(context.uniforms, uniforms);
      let effect: ReturnType<typeof createSurvey> | null = null;
      return {
        ready() {
          const chapter = context.chapters.find(
            ({ id }) => id === config.chapter,
          );
          if (chapter)
            effect = createSurvey(config, chapter.centre, context, uniforms);
        },
        update(seconds, delta) {
          effect?.update(seconds, delta);
        },
        focus(anchor) {
          effect?.focus(anchor);
        },
        startCameraShot: (anchor, reducedMotion) =>
          effect?.startShot(anchor, reducedMotion) ?? false,
        updateCameraShot: (seconds, delta) =>
          effect?.updateShot(seconds, delta) ?? false,
        cancelCameraShot() {
          effect?.cancelShot();
        },
        dispose() {
          effect?.dispose();
        },
      };
    },
  };
}
