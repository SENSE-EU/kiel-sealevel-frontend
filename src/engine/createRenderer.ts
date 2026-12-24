import { WebGLRenderer } from 'three';

/**
 * The one place a renderer is made, always on an opaque canvas.
 *
 * Three.js asks for a canvas with an alpha channel whatever its `alpha` option says. Alpha-to-coverage and
 * other soft edges then leave pixels partly see-through, and the browser blends the page behind them into the
 * scene: distant grass turned light green. A context made here has no alpha channel to leak through.
 *
 * Throws if WebGL2 isn't available; the UI then falls back to the plain list.
 */
export function createRenderer(): WebGLRenderer {
  const canvas = document.createElement('canvas');
  const antialias = true;
  const powerPreference = 'high-performance';
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias,
    powerPreference,
  });
  if (!context) throw new Error('WebGL2 is unavailable');
  return new WebGLRenderer({ canvas, context, antialias, powerPreference });
}
