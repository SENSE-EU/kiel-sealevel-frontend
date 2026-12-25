import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  RedFormat,
} from 'three';

/** A map of how shaded the sea floor is, 0-255, from what stands on it. */
export function shadeMap(data: Uint8Array, width: number, height = width) {
  const map = new DataTexture(
    data as Uint8Array<ArrayBuffer>,
    width,
    height,
    RedFormat,
  );
  map.minFilter = map.magFilter = LinearFilter;
  map.wrapS = map.wrapT = ClampToEdgeWrapping;
  map.needsUpdate = true;
  return map;
}
