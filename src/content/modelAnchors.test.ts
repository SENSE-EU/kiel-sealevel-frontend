import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { readGlbNodeNames } from './modelAnchors';

const glb = new Uint8Array(
  readFileSync('public/local/scenes/munitions/seabed_scene.glb'),
);

afterEach(() => vi.unstubAllGlobals());

/** A server that answers ranges (206) or ignores them (200), sending the bytes in small pieces. */
function serve(bytes: Uint8Array, honourRange: boolean) {
  const requested: string[] = [];
  const sent = { bytes: 0 };
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    const range = new Headers(init?.headers).get('Range') ?? '';
    requested.push(range);
    const end = Number(/bytes=0-(\d+)/.exec(range)?.[1] ?? bytes.length - 1);
    const body = honourRange ? bytes.subarray(0, end + 1) : bytes;
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= body.length) return controller.close();
        controller.enqueue(body.slice(offset, offset + 4096));
        offset += 4096;
        sent.bytes = Math.min(offset, body.length);
      },
    });
    return new Response(stream, { status: honourRange ? 206 : 200 });
  });
  return { requested, sent };
}

it('reads the node names from the start of a GLB', async () => {
  serve(glb, true);
  const names = await readGlbNodeNames('/model.glb');
  expect(names?.has('hs_survey')).toBe(true);
  expect(names?.has('hs_does_not_exist')).toBe(false);
});

it("doesn't download the whole model when the server ignores the range", async () => {
  const { requested, sent } = serve(glb, false);
  const names = await readGlbNodeNames('/model.glb');
  expect(names?.has('hs_pile')).toBe(true);
  // Reading stopped soon after the JSON, not at the end of the 3.6 MB file.
  expect(requested).toHaveLength(1);
  expect(sent.bytes).toBeLessThan(64 * 1024);
});

it('gives up on a file that is not a GLB', async () => {
  serve(new TextEncoder().encode('<!doctype html><html></html>'), true);
  expect(await readGlbNodeNames('/model.glb')).toBeNull();
});
