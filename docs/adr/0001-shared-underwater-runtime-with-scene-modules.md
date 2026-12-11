# Shared underwater runtime with scene modules; the reference viewer is not upstream

The 3D team ships each scene with its own standalone viewer, made by copying the previous one and editing its
constants and shaders: S2's viewer is a fork of S1's, about 80% identical, with fish and the turf ground deleted, the
plume and AUV left in but never run, and a rewritten seabed shader. There is no single upstream to track, so we do not
mirror their file or merge their diffs. We own one underwater runtime (water, light, caustics, shafts, snow,
vegetation instancing, chapters, detail packs) driven by a typed **scene definition** per slug: its **look** (shaped
like their `WATER` presets, so a preset can be pasted in), its **stage** (positions tied to the model's layout) and
the **scene modules** it switches on. Modules add GLSL at a few named hook points, so a scene's shaders only contain
the features it uses, unlike their viewer, which carries every feature behind zeroed uniforms.

## Considered options

- **Mirror their viewer and merge each delivery's diff.** Rejected: they fork per scene, so there is no one file to
  follow, and each new scene would drag the previous scene's dead code along.
- **One shader with every feature behind zeroed uniforms** (their approach and our first S1 port). Rejected: the
  shader grows with every scene and phones pay for branches the scene never uses.
- **Scene settings in Strapi or a manifest beside the GLBs.** Rejected: the settings only mean something to the
  shader code that reads them, and a new feature always needs code anyway; TypeScript catches a missing value at build.

## Consequences

- Taking a delivery means diffing its reference viewer against that scene's previous delivery, then changing the scene
  definition or the scene's modules, not the runtime, unless the change applies to every scene.
- A module starts in its scene's folder and moves to the shared `modules/` folder when a second scene uses it.
- Shader refactors can shift pixels in scenes that are already right, so the scene snapshot script is the check before
  merging any change to the runtime.
