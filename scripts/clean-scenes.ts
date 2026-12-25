/**
 * Takes out of a delivery's GLBs what the app never shows, so visitors don't download it. Run it after copying a
 * new delivery to `public/local/scenes/` (package.test.ts fails until then). Running it again changes nothing.
 *
 *   npm run clean:scenes
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

interface Rules {
  /**
   * Meshes that code replaces, of which only the name, the box and which attributes they have is read. Each becomes
   * one triangle with the same box.
   */
  standIns: RegExp;
  /** Materials that code replaces: they lose their textures. */
  plain: RegExp;
  /** The most pixels along the longer side, for textures finer than anyone can see. */
  textures: Record<string, number>;
}

export const RULES: Record<string, Partial<Rules>> = {
  'munitions/seabed_scene.glb': {
    standIns: /^PROP_Shell_155mm_01$/,
    plain: /^MAT_(Stones|Shell_155mm_01)_/,
    textures: { T_Seabed_Normal: 1024 },
  },
  'munitions/vegetation.glb': {
    standIns: /^VEG_(Mussel|SugarKelp|MunBush|RedBush|RedAlgae|Bladderwrack)_/,
  },
};

interface View {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
  target?: number;
  extensions?: Record<string, View>;
}
interface Accessor {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  min?: number[];
  max?: number[];
}
interface TextureSlot {
  index: number;
}
interface Material {
  name?: string;
  pbrMetallicRoughness?: Record<string, unknown>;
  [slot: string]: unknown;
}
interface Gltf {
  accessors: Accessor[];
  bufferViews: View[];
  buffers: { byteLength: number }[];
  images?: { name?: string; bufferView: number }[];
  textures?: {
    source?: number;
    extensions?: Record<string, { source: number }>;
  }[];
  materials?: Material[];
  meshes: {
    name?: string;
    primitives: {
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
    }[];
  }[];
  nodes: { name?: string; mesh?: number }[];
  animations?: unknown[];
  skins?: unknown[];
}

const MESHOPT = 'EXT_meshopt_compression';
const NUMBERS: Record<
  number,
  [size: number, write: 'writeInt8' | 'writeInt16LE' | 'writeFloatLE']
> = {
  5120: [1, 'writeInt8'],
  5122: [2, 'writeInt16LE'],
  5126: [4, 'writeFloatLE'],
};
const BYTES: Record<number, number> = {
  5120: 1,
  5121: 1,
  5122: 2,
  5123: 2,
  5125: 4,
  5126: 4,
};
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const padded = (bytes: number) => Math.ceil(bytes / 4) * 4;

/** Leaves out a KTX2 texture's largest sizes until its longer side has at most `most` pixels. */
function shrink(ktx: Buffer, most: number): Buffer {
  const HEADER = 80;
  const LEVEL = 24;
  let [width, height] = [ktx.readUInt32LE(20), ktx.readUInt32LE(24)];
  const levels = ktx.readUInt32LE(40);
  let drop = 0;
  while (Math.max(width, height) > most && drop < levels - 1) {
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
    drop++;
  }
  if (!drop) return ktx;
  // ETC1S keeps a table per size outside the sizes themselves.
  if (ktx.readUInt32LE(44) === 1)
    throw new Error('Only UASTC textures can be made smaller');
  const levelAt = (i: number) => HEADER + LEVEL * i;
  const start = (i: number) => Number(ktx.readBigUInt64LE(levelAt(i)));
  const length = (i: number) => Number(ktx.readBigUInt64LE(levelAt(i) + 8));
  const out: Buffer[] = [];
  const header = Buffer.from(ktx.subarray(0, HEADER));
  const index = Buffer.from(ktx.subarray(levelAt(drop), levelAt(levels)));
  // The descriptions follow the list of sizes, and move up by what it gets shorter.
  const described = ktx.subarray(levelAt(levels), start(levels - 1));
  header.writeUInt32LE(width, 20);
  header.writeUInt32LE(height, 24);
  header.writeUInt32LE(levels - drop, 40);
  for (const at of [48, 56])
    if (header.readUInt32LE(at))
      header.writeUInt32LE(header.readUInt32LE(at) - drop * LEVEL, at);
  out.push(header, index, described);
  let at = header.length + index.length + described.length;
  // Smallest first, as the format asks.
  for (let i = levels - 1; i >= drop; i--) {
    // Uncompressed sizes start on whole blocks of 16 bytes.
    const gap = ktx.readUInt32LE(44) ? 0 : (16 - (at % 16)) % 16;
    out.push(Buffer.alloc(gap), ktx.subarray(start(i), start(i) + length(i)));
    at += gap;
    index.writeBigUInt64LE(BigInt(at), (i - drop) * LEVEL);
    at += length(i);
  }
  return Buffer.concat(out);
}

export function clean(glb: Buffer, rules: Partial<Rules>): Buffer {
  const jsonLength = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength)) as Gltf;
  if (gltf.animations?.length || gltf.skins?.length)
    throw new Error('Animations and skins are not supported');
  const bin = glb.subarray(20 + jsonLength + 8);
  const { accessors, bufferViews, meshes, nodes } = gltf;
  const materials = gltf.materials ?? [];
  const textures = gltf.textures ?? [];
  const images = gltf.images ?? [];

  /** The bytes each view of the file's own buffer has now. */
  const bytes = new Map<View, Buffer>();
  const stored = (view: View) => view.extensions?.[MESHOPT] ?? view;
  for (const view of bufferViews) {
    const { byteOffset = 0, byteLength } = stored(view);
    bytes.set(view, bin.subarray(byteOffset, byteOffset + byteLength));
  }
  let changed = false;

  for (const { name, mesh } of nodes) {
    if (mesh === undefined || !name || !rules.standIns?.test(name)) continue;
    for (const primitive of meshes[mesh]!.primitives) {
      const { min, max, count } = accessors[primitive.attributes.POSITION!]!;
      if (count === 3 && primitive.indices === undefined) continue;
      changed = true;
      delete primitive.indices;
      for (const [attribute, index] of Object.entries(primitive.attributes)) {
        const old = accessors[index]!;
        const stride = padded(BYTES[old.componentType]! * WIDTH[old.type]!);
        const data = Buffer.alloc(stride * 3);
        if (attribute === 'POSITION') {
          const [size, write] = NUMBERS[old.componentType]!;
          [min!, max!, min!].forEach((corner, i) =>
            corner.forEach((value, k) =>
              data[write](value, i * stride + k * size),
            ),
          );
        }
        const view: View = {
          buffer: 0,
          byteLength: data.length,
          byteStride: stride,
          target: 34962,
        };
        bytes.set(view, data);
        primitive.attributes[attribute] =
          accessors.push({
            ...old,
            byteOffset: 0,
            count: 3,
            bufferView: bufferViews.push(view) - 1,
          }) - 1;
      }
    }
  }

  for (const material of materials) {
    if (!rules.plain?.test(material.name ?? '')) continue;
    for (const holder of [material, material.pbrMetallicRoughness ?? {}])
      for (const slot of Object.keys(holder))
        if (slot.endsWith('Texture')) {
          delete holder[slot];
          changed = true;
        }
  }

  for (const image of images) {
    const most = rules.textures?.[image.name ?? ''];
    if (!most) continue;
    const view = bufferViews[image.bufferView]!;
    const before = bytes.get(view)!;
    const after = shrink(before, most);
    if (after === before) continue;
    bytes.set(view, after);
    view.byteLength = after.length;
    changed = true;
  }
  if (!changed) return glb;

  /** Keeps the entries in use, and gives the new number of each. */
  const keep = <T>(list: T[], used: Set<number>) => {
    const moved = new Map(
      [...used].sort((a, b) => a - b).map((n, i) => [n, i]),
    );
    const kept = list.filter((_, i) => used.has(i));
    list.splice(0, list.length, ...kept);
    return (n: number) => moved.get(n)!;
  };
  const slots = materials.flatMap((material) =>
    [
      material,
      material.pbrMetallicRoughness ?? {},
      ...Object.values(
        (material.extensions ?? {}) as Record<string, Record<string, unknown>>,
      ),
    ].flatMap((holder) =>
      Object.entries(holder)
        .filter(([slot]) => slot.endsWith('Texture'))
        .map(([, value]) => value as TextureSlot),
    ),
  );
  const texture = keep(textures, new Set(slots.map(({ index }) => index)));
  for (const slot of slots) slot.index = texture(slot.index);
  const sources = textures.flatMap((entry) => [
    ...(entry.source === undefined ? [] : [entry as { source: number }]),
    ...Object.values(entry.extensions ?? {}),
  ]);
  const image = keep(images, new Set(sources.map(({ source }) => source)));
  for (const entry of sources) entry.source = image(entry.source);

  const primitives = meshes.flatMap((mesh) => mesh.primitives);
  const accessor = keep(
    accessors,
    new Set(
      primitives.flatMap(({ attributes, indices }) => [
        ...Object.values(attributes),
        ...(indices === undefined ? [] : [indices]),
      ]),
    ),
  );
  for (const primitive of primitives) {
    for (const [name, index] of Object.entries(primitive.attributes))
      primitive.attributes[name] = accessor(index);
    if (primitive.indices !== undefined)
      primitive.indices = accessor(primitive.indices);
  }
  const holders = [...accessors, ...images];
  const view = keep(
    bufferViews,
    new Set(holders.map(({ bufferView }) => bufferView)),
  );
  for (const holder of holders) holder.bufferView = view(holder.bufferView);

  const parts: Buffer[] = [];
  let length = 0;
  for (const entry of bufferViews) {
    const data = bytes.get(entry)!;
    stored(entry).byteOffset = length;
    parts.push(data, Buffer.alloc(padded(data.length) - data.length));
    length += padded(data.length);
  }
  gltf.buffers[0]!.byteLength = length;
  const json = Buffer.from(JSON.stringify(gltf));
  const text = Buffer.concat([
    json,
    Buffer.alloc(padded(json.length) - json.length, ' '),
  ]);
  const chunk = (size: number, type: string) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(size, 0);
    head.write(type, 4, 'latin1');
    return head;
  };
  const start = Buffer.from(glb.subarray(0, 12));
  start.writeUInt32LE(12 + 8 + text.length + 8 + length, 8);
  return Buffer.concat([
    start,
    chunk(text.length, 'JSON'),
    text,
    chunk(length, 'BIN\0'),
    ...parts,
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  for (const [file, rules] of Object.entries(RULES)) {
    const path = `public/local/scenes/${file}`;
    const before = readFileSync(path);
    const after = clean(before, rules);
    if (after !== before) writeFileSync(path, after);
    console.log(
      after === before
        ? `${file}: nothing to do`
        : `${file}: ${before.length} -> ${after.length} bytes`,
    );
  }
