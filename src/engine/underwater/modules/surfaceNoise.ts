/**
 * Smooth noise in space for procedural surfaces: x is the value (0-1), yzw how fast it changes along each axis,
 * so a bump map costs no extra samples.
 */
export const SURFACE_NOISE_GLSL = /* glsl */ `
float surfaceHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
vec4 surfaceNoise(vec3 x) {
  vec3 i = floor(x), w = x - i;
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  vec3 du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  float a = surfaceHash(i), b = surfaceHash(i + vec3(1, 0, 0)), c = surfaceHash(i + vec3(0, 1, 0)), d = surfaceHash(i + vec3(1, 1, 0));
  float e = surfaceHash(i + vec3(0, 0, 1)), f = surfaceHash(i + vec3(1, 0, 1)), g = surfaceHash(i + vec3(0, 1, 1)), h = surfaceHash(i + vec3(1, 1, 1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
/** Tilts a view-space normal away from a world-space slope. */
vec3 tiltNormal(vec3 n, vec3 slope) {
  vec3 s = (viewMatrix * vec4(slope, 0.0)).xyz;
  return normalize(n - (s - n * dot(n, s)));
}`;
