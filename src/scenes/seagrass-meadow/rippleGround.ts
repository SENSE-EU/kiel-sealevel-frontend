import { Vector2, Vector3 } from 'three';
import type { SceneModule } from '@/engine/underwater/definition';
import type { Bed } from './musselBed';

export interface RippleGroundOptions {
  /** Direction the ripple slope points, in the xz plane (crests run across the current). */
  direction: [x: number, z: number];
  /** The packed-shell floor under the mussel clumps. */
  musselBed: Bed;
}

// The seabed's vertex colour carries the zones (clean sand, dark meadow floor, mussel-bed shell floor), baked
// into the mesh. Here: wave ripples (about 9 cm, crests across the current) on clean sand only, mottling,
// grain and shell grit near the camera, detritus flecks on the meadow floor, and the packed shells of the
// mussel bed. Ported from the S2 viewer (4 Dec 2026).
const DECLARATIONS_GLSL = /* glsl */ `
uniform vec3 uMusselBed;
uniform vec2 uRippleDir;`;

const ALBEDO_GLSL = /* glsl */ `
  vec2 sp = vWPos.xz;   // after color_fragment: diffuseColor holds the zone vertex colour
  float sDist = length(vWPos - cameraPosition);
  float sandK = 1.0 - smoothstep(2.5, 10.0, sDist);
  float lumS = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  float openSand = smoothstep(0.09, 0.17, lumS);
  vec2 rdir = uRippleDir;
  float rp = dot(sp, rdir) * 11.0 + vnoise(sp * 0.7) * 5.0 + vnoise(sp * 2.6) * 0.9;
  float rip = sin(rp * 6.2832);
  float ripK = openSand * (1.0 - smoothstep(4.0, 12.0, sDist));
  diffuseColor.rgb *= 1.0 + 0.09 * rip * ripK;                                // crests catch light, troughs hold silt
  diffuseColor.rgb *= 0.9 + 0.2 * vnoise(sp * 1.7) * vnoise(sp * 0.6 + 3.0) + 0.05;
  diffuseColor.rgb *= mix(1.0, 0.86 + 0.28 * vnoise(sp * 55.0) * vnoise(sp * 9.0), sandK);
  {   // shell grit + dark detritus flecks
    vec2 gc = sp * 30.0, gn = floor(gc), gf = fract(gc) - 0.5;      // round grains, not cell squares
    vec2 jo = vec2(h1(gn + 3.0), h1(gn + 9.0)) - 0.5;
    float rr = 0.10 + 0.16 * h1(gn + 5.0);
    float m = step(0.78, h1(gn)) * (1.0 - smoothstep(rr * 0.6, rr, length(gf - jo * 0.55)));
    vec3 speck = mix(vec3(0.45, 0.42, 0.36), vec3(1.5, 1.45, 1.3), step(0.5, h1(gn + 17.0)));
    speck = mix(speck, vec3(0.55, 0.45, 0.3), 1.0 - openSand);                 // meadow floor: brown detritus
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * speck, m * sandK);
  }
  // mussel bed floor: the shells packed between the modelled clumps, dark in the gaps and rounded by their
  // slope below. Further out, where they are smaller than a pixel, their average. It ends, raggedly,
  // before the last clumps do, so that the rim stands on sand.
  vec2 bedSlope = vec2(0.0);
  float bedR = length(sp - uMusselBed.xy) / (uMusselBed.z * (1.0 + 0.22 * (vnoise(sp * 1.1) * 2.0 - 1.0)));
  float bedK = 1.0 - smoothstep(0.4, 0.78, bedR + 0.16 * (vnoise(sp * 9.0) - 0.5));
  if (bedK > 0.0) {
    float near = 1.0 - smoothstep(1.5, 4.4, sDist);
    vec3 bed = vec3(0.021, 0.023, 0.026) * (0.7 + 0.6 * vnoise(sp * 6.0));
    if (near > 0.0) {
      vec2 mc = sp * 34.0, mn = floor(mc), slope = vec2(0.0);
      float best = 9.0, pick = 0.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 c = mn + vec2(float(i), float(j));
        vec2 o = c + vec2(h1(c + 1.3), h1(c + 7.1)) - mc;
        float a = h1(c + 3.7) * 6.2832, along = cos(a) * o.x - sin(a) * o.y, across = sin(a) * o.x + cos(a) * o.y;
        vec2 q = vec2(along / 0.85, across / (0.42 - 0.16 * along));
        float e = dot(q, q);
        if (e < best) { best = e; pick = h1(c + 11.0); slope = -o; }
      }
      float shell = 1.0 - smoothstep(0.35, 1.2, best);
      vec3 valve = mix(vec3(0.02, 0.025, 0.04), vec3(0.042, 0.033, 0.021), step(0.8, pick)) * (0.6 + 0.8 * fract(pick * 7.0));
      bed = mix(bed, mix(vec3(0.006, 0.007, 0.007), valve, shell), near);
      bedSlope = slope * shell * near * bedK * 1.3;
    }
    bed = mix(bed, vec3(0.09, 0.085, 0.06), 0.35 * smoothstep(0.55, 0.8, vnoise(sp * 3.1 + 7.0)));   // silt settles in patches
    diffuseColor.rgb = mix(diffuseColor.rgb, bed, bedK);
  }`;

const NORMAL_GLSL = /* glsl */ `
  if (ripK > 0.0 || sandK > 0.0 || bedK > 0.0) {
    vec2 g = rdir * cos(rp * 6.2832) * 0.16 * ripK;                              // ripple slope
    const float se = 0.006;
    float g0 = vnoise(sp * 70.0), gx = vnoise((sp + vec2(se, 0.0)) * 70.0), gz = vnoise((sp + vec2(0.0, se)) * 70.0);
    g += vec2(gx - g0, gz - g0) / se * 0.004 * sandK;                            // grain
    g = g * (1.0 - bedK) - bedSlope;
    normal = normalize(normal + (viewMatrix * vec4(-g.x, 0.0, -g.y, 0.0)).xyz);
  }`;

/** Rippled sand, grain and detritus on the seabed, and the packed-shell floor of the mussel bed. */
export function rippleGround(options: RippleGroundOptions): SceneModule {
  const [bedX, bedZ] = options.musselBed.centre;
  return {
    name: 'ripple-ground',
    shader: {
      uniforms: {
        uMusselBed: {
          value: new Vector3(bedX, bedZ, options.musselBed.radius),
        },
        uRippleDir: { value: new Vector2(...options.direction) },
      },
      ground: {
        declarations: DECLARATIONS_GLSL,
        albedo: ALBEDO_GLSL,
        normal: NORMAL_GLSL,
      },
    },
  };
}
