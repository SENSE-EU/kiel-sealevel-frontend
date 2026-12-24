import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRenderer } from './createRenderer';

const made: { options: object | null } = { options: null };
vi.mock('three', () => ({
  WebGLRenderer: class {
    constructor(options: object) {
      made.options = options;
    }
  },
}));

const context = {};
const getContext = vi.fn();
const canvas = { getContext };

beforeEach(() => {
  made.options = null;
  getContext.mockReset().mockReturnValue(context);
  vi.stubGlobal('document', { createElement: () => canvas });
});
afterEach(() => vi.unstubAllGlobals());

it('asks for an opaque, antialiased WebGL2 context', () => {
  createRenderer();
  expect(getContext).toHaveBeenCalledWith('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  });
  expect(made.options).toMatchObject({ canvas, context, antialias: true });
});

it('throws when WebGL2 is unavailable, so the page falls back to the list', () => {
  getContext.mockReturnValue(null);
  expect(() => createRenderer()).toThrow('WebGL2 is unavailable');
  expect(made.options).toBeNull();
});
