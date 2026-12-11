import {
  DoubleSide,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type IUniform,
} from 'three';
import type { SceneModule } from '@/engine/underwater/definition';

export interface WaterSurfaceOptions {
  /** Height of the surface (m). */
  height: number;
  /** Side of the square plane (m). */
  size: number;
}

const VERTEX_GLSL = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Seen from below: Snell's window (looking steeply up, about 48.6 degrees from vertical: bright, rippled sky
// light) and total internal reflection outside it (water-coloured). Opaque, so anything above it is hidden.
const FRAGMENT_GLSL = /* glsl */ `
varying vec3 vW;
void main() {
  vec3 v = normalize(vW - cameraPosition);
  vec2 p = vW.xz * 0.9;
  float w = sin(p.x * 3.1 + uTime * 1.3 + sin(p.y * 2.3 + uTime)) * sin(p.y * 2.7 - uTime * 1.1 + sin(p.x * 1.7));
  float win = smoothstep(0.6, 0.76, v.y + 0.04 * w);
  vec3 back = grade(desat(waterColor(v), uSat));          // what the backdrop shows in this direction
  vec3 tir = back * (0.95 + 0.1 * w);
  vec3 sky = back * 1.7 + 0.12;
  vec3 c = mix(tir, sky * (1.0 + 0.2 * w), win);
  c = mix(c, back, smoothstep(4.0, 11.5, length(vW - cameraPosition)));   // fully the backdrop before the far plane
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The water surface for scenes shallow enough to see it, with Snell's window. Ported from the S2 viewer. */
export function waterSurface({
  height,
  size,
}: WaterSurfaceOptions): SceneModule {
  return {
    name: 'water-surface',
    setup(context) {
      const geometry = new PlaneGeometry(size, size).rotateX(Math.PI / 2);
      const material = new ShaderMaterial({
        side: DoubleSide,
        // The same uniform objects as every water material, so it follows the look and the clock.
        uniforms: { ...(context.uniforms as Record<string, IUniform>) },
        vertexShader: VERTEX_GLSL,
        fragmentShader: context.waterGlsl + FRAGMENT_GLSL,
      });
      const surface = new Mesh(geometry, material);
      surface.position.y = height;
      surface.name = 'FX_WaterSurface';
      context.root.add(surface);
      return {
        dispose() {
          surface.removeFromParent();
          geometry.dispose();
          material.dispose();
        },
      };
    },
  };
}
