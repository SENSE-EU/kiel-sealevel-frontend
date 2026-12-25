import { afterEach, expect, it, vi } from 'vitest';
import { createRenderer } from './createRenderer';

afterEach(() => vi.unstubAllGlobals());

it('throws when WebGL2 is unavailable, so the page falls back to the list', () => {
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => null }),
  });
  expect(() => createRenderer()).toThrow('WebGL2 is unavailable');
});
