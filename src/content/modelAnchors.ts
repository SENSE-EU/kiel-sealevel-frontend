import { useEffect, useState } from 'react';
import { findScenePackage } from '@/scenes/registry';

const GLB_MAGIC = 0x46546c67; // "glTF"
const JSON_CHUNK = 0x4e4f534a; // "JSON"
/** No real scene's JSON chunk comes near this; it keeps a wrong file from being read whole. */
const MAX_JSON_BYTES = 8 * 1024 * 1024;

/**
 * The node names in a GLB, read from its JSON chunk at the start of the file: the 12-byte header, the
 * chunk's own 8 bytes, then the JSON. Reading stops there, whether or not the server honours the range
 * asked for, so a page that needs the names doesn't download the model. Null if it isn't a GLB.
 */
export async function readGlbNodeNames(
  url: string,
  signal?: AbortSignal,
): Promise<Set<string> | null> {
  const response = await fetch(url, {
    headers: { Range: 'bytes=0-65535' },
    signal,
  });
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let needed = 20;
  try {
    while (received < needed) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (needed === 20 && received >= 20) {
        const view = new DataView(join(chunks, 20).buffer);
        if (
          view.getUint32(0, true) !== GLB_MAGIC ||
          view.getUint32(16, true) !== JSON_CHUNK
        )
          return null;
        const length = view.getUint32(12, true);
        if (length > MAX_JSON_BYTES) return null;
        needed = 20 + length;
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  // The range asked for fell short of the JSON: ask for exactly the rest.
  if (received < needed) {
    return needed > 20 ? readRange(url, needed, signal) : null;
  }
  return namesFrom(join(chunks, needed));
}

async function readRange(url: string, needed: number, signal?: AbortSignal) {
  const response = await fetch(url, {
    headers: { Range: `bytes=0-${needed - 1}` },
    signal,
  });
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.byteLength >= needed
    ? namesFrom(bytes.subarray(0, needed))
    : null;
}

function join(chunks: Uint8Array[], length: number) {
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= length) break;
    const part = chunk.subarray(0, length - offset);
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function namesFrom(bytes: Uint8Array) {
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20))) as {
    nodes?: { name?: string }[];
  };
  return new Set((json.nodes ?? []).map((node) => node.name ?? ''));
}

/** The GLBs the 3D view would load for a scene: the local package (base and chapters), else the CMS model. */
async function modelFiles(slug: string, modelUrl: string | null) {
  const local = await findScenePackage(slug);
  if (local) {
    const { root, base, chapters } = local.package;
    return [
      root + base,
      ...chapters.flatMap((chapter) =>
        chapter.pack ? [root + chapter.pack] : [],
      ),
    ];
  }
  return modelUrl ? [modelUrl] : [];
}

/**
 * The anchors (node names) of the model the 3D view would show for a scene, so a page without the 3D view
 * can list the same stations. Undefined while reading; null when they can't be known (no model, a network
 * error), in which case everything stays listed, as the 3D view does without WebGL.
 */
export function useModelAnchors(
  slug: string,
  modelUrl: string | null,
): ReadonlySet<string> | null | undefined {
  const [result, setResult] = useState<{
    key: string;
    anchors: ReadonlySet<string> | null;
  }>();
  const key = `${slug} ${modelUrl ?? ''}`;

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      let anchors: Set<string> | null = null;
      try {
        const files = await modelFiles(slug, modelUrl);
        const names = await Promise.all(
          files.map((file) => readGlbNodeNames(file, controller.signal)),
        );
        // Only the base file is required; a chapter that can't be read just adds nothing.
        if (names[0]) {
          anchors = new Set(names.flatMap((set) => (set ? [...set] : [])));
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn('[content] Could not read the model anchors', error);
      }
      if (!controller.signal.aborted) setResult({ key, anchors });
    })();
    return () => controller.abort();
  }, [slug, modelUrl, key]);

  return result?.key === key ? result.anchors : undefined;
}
