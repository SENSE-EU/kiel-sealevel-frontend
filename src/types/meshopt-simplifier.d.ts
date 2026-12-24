/** The part of the simplifier we use. `@types/three` covers only the decoder. */
declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    supported: boolean;
    ready: Promise<void>;
    simplify(
      indices: Uint32Array,
      positions: Float32Array,
      positionStride: number,
      targetIndexCount: number,
      targetError: number,
      flags?: 'Permissive'[],
    ): [indices: Uint32Array, error: number];
  };
}
