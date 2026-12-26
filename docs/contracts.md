# Contracts

What the frontend expects from the 3D pipeline and from Strapi. If either changes, change this file with it.

## Anchors (artist, 3D engineer, CMS)

Hotspots and viewpoints refer to **named nodes in the GLB**. The name is the only link between them, so a
replacement model keeps working as long as it keeps the names.

- Names use only letters, digits, `_` and `-`, and are unique. Three.js strips other characters such as `.` and
  spaces when loading, so `vp.start` would not match a CMS value of `vp.start`.
- Prefix `vp_` for viewpoints and `hs_` for hotspots.
- **Viewpoint node:** an empty or a camera. The visitor's camera takes its position and rotation, looking along the
  node's local -Z (the same way a Blender camera looks).
- **Hotspot node:** a mesh or group, which glows when selected and is framed by the camera, or an empty, which is
  just a point to look at, with no highlight.
- A CMS anchor that isn't in the GLB hides that hotspot or viewpoint and logs a console warning.
- **Look-at partners (optional):** a viewpoint `vp_<name>` with a `vp_<name>_target` node looks at that node
  instead of using its own rotation. A hotspot `hs_<name>` with a `hs_<name>_view` node is framed from that node.
  This is how the 3D team's S1 scene is built.

## Local scene packages

Some deliveries are several files rather than one GLB: the S1 munitions scene (version of 25 Nov 2026) has a base
pack with the sea floor and anchors, a chapter pack for the mine 20 m away, instanced vegetation and fish, close-up
textures for the mine fetched when the camera gets near it, and baked algal-turf textures for
the sea floor (`tex/`).

A scene's package files are listed in `src/scenes/registry.ts`, keyed by the exact scene slug. How the scene looks and
which optional behaviour it has is its **scene definition**, `src/scenes/<slug>/index.ts`:

- the **look** (fog, light, grading, caustics), with the keys of the 3D team's `WATER` presets, so a preset from
  their viewer is pasted in;
- the **stage** (caustic window, light shafts, marine snow, shadow area, lit subjects, camera framing, which meshes
  are sea floor);
- the **scene modules** it switches on, such as the sea-floor shader, the plume, the survey AUV, fish and mussels. A
  module adds GLSL at the named hook points of the shared water shader (`ShaderHooks` in
  `src/engine/underwater/definition.ts`) and contributes vegetation recipes and lifecycle code, and a scene's shaders
  only contain the modules it uses. A module that keeps anything between its hooks is listed as a function, called once
  per visit, because a visit left early goes on loading into the next one.

The shared runtime in `src/engine/underwater/` (`water.ts`, `vegetation.ts`, `scenePackage.ts`) holds what every
scene has: fog, caustics, light shafts, marine snow, chapters, instanced vegetation and close-up packs.

The munitions scene's modules (in `src/scenes/munitions/`) are the two "made visible" layers tied to hotspots,
plus the S1 sea floor and fauna:

- **Hotspot 2** (`hs_corrosion`): the explosive fill dissolving out of the open casing, an amber trail carried
  down-current, with the mussels in its path glowing.
- **Hotspot 3** (`hs_survey`): a placeholder mapping AUV (built in code, no third-party asset) flying survey lanes
  over the mine, its multibeam sonar drawn as a fan and a scan map on the floor. Timed to cross the view when the
  camera lands. To be swapped for GEOMAR's model.

The labels are written in the page language (set from React with `SceneEngine.setLocale`).

The munitions scene builds these objects itself (see [ADR 0001](adr/0001-code-built-models-win-over-the-package.md)).
The package says where they are, how large and which way they face; everything else about its versions doesn't show:

- the **burst casing** (`PROP_Shell_155mm_01`, and its two copies in the pile): `casing`. Mussels placed on it move onto the new steel; the one
  visitors go up to keeps two in three of them, drawn smaller;
- **mussels** (`VEG_Mussel_*`): `singleMussels`, one shell per placement, in the meadow's shape and colours;
- **sugar kelp** (`VEG_SugarKelp_*`): `kelp`;
- the **bushes** (`VEG_MunBush_*`, `VEG_RedBush_*`, `VEG_RedAlgae_*`, `VEG_Bladderwrack_*`): `bushes`;
- the **stones** (`ENV_Stones`, `ENV_Stones_Ch2`): the meadow's `boulders`, one draw call per chapter. Plants on a stone
  move with its surface (`ModuleInstance.settle`);
- the **starfish** (`VEG_Starfish_Draped_*`): `starfish`. Their arms are laid over whatever is below them when the scene
  loads.

They get simpler with distance. Plants turn into their next level in the vertex shader before it takes over
(`modules/patches.ts`, `modules/morph.ts`); casings, boulders and starfish change where it can't be seen.

The S2 seagrass meadow (`seagrass-meadow`, version of 4 Dec 2026) is one site, 3-4 m deep, with a single chapter. Its
package is the base pack (`seabed_scene.glb`: seabed, stones, pier, monitoring station, planting frames, anchors) and
the vegetation (`vegetation.glb`, `vegetation_instances.json`), with no close-up packs. Its definition
(`src/scenes/seagrass-meadow/`) uses the `fjord` look and batches vegetation per 4 m cell. Mussels and bladderwrack
change to simpler copies with distance, made in the browser after the scene shows, and stay in view until the water
hides them; loose leaves and shells shrink away between 4.2 and 6 m. It switches on these modules:

- `rippleGround`: wave ripples on clean sand, grain, detritus, and the packed-shell floor of the mussel bed (its
  position and the ripple direction are options, not literals);
- `meadow`: the seagrass, drawn blade by blade. It takes the position and height of every `VEG_Eelgrass*` clump in the
  package and grows its own blades there, at 90% of the height, with a darker sea floor under them; young shoots in the
  planting frames (`VEG_EelgrassShoot*`) get fewer, narrower blades. This departs from the reference viewer on purpose:
  its cards repeated one painted texture and broke up with distance. The package's own eelgrass meshes are only read for
  their height, so a new delivery can move, add or resize clumps, but changes to those meshes' shape don't show;
- `boulders`: the stones, with the module's defaults. The package holds plain balls in one mesh (`ENV_Stones`); each is replaced by a boulder of
  about its size on the same spot, with broken faces, a film of algae and a soft shadow on the sand. Its top stays
  where it was, because bladderwrack is placed there. A new delivery can move, add or resize stones;
- `musselBed`: the mussels shared with munitions, but each `VEG_Mussel*` placement gets a clump of separate shells in
  place of the package's mesh, so dense placements join into a bed. Not every placement is drawn: from about half the
  bed's radius outwards more and more are left out, down to a quarter of those beyond it (all on the pier's piles stay).
  The clumps share one soft shadow on the sand;
- `waterSurface`: the surface at 3.6 m with Snell's window, seen from below.

Anchors in the S2 model: viewpoints `vp_meadow` (start), `vp_restoration`, `vp_monitor`, `vp_mussel`; hotspots
`hs_seagrass`, `hs_warming`, `hs_heat`, `hs_arrivals`, `hs_planting`, `hs_actionplan`. The model also has
`hs_heat_eelgrass`, `hs_heat_mussel` and `hs_heat_wrack`, unused by the reference viewer's tour. `anchors.test.ts` checks
that every mock anchor exists in the base GLB of each scene whose files are in the repository.

The package files live in `public/local/scenes/<slug>/` and ship with the build; when they are there, the app
uses them for that scene instead of the CMS model, and falls back to the CMS model when they are not. The S1 files
(`seabed_scene.glb`, `chapter_mine.glb`, `vegetation.glb`, `vegetation_instances.json`, `detail_mine.glb`
and `tex/T_Turf_*.webp`) are committed in `public/local/scenes/munitions/` for the demo, as an
exception to the no-GLB rule in `.gitignore`. Two of them differ from the delivery: the mine's darkness in
`chapter_mine.glb` and `seabed_scene.glb` came as a `_SUN_OCCLUSION` mask and is now vertex colours (see below), so ask
for those in the next delivery. The files are also smaller than delivered: `npm run clean:scenes`
(`scripts/clean-scenes.ts`) takes out the models and textures that code replaces, keeping the name, place and box of
each, and halves the sand's normal texture, which is finer than anyone can see. To take a new delivery, copy those files
over the old ones, run it again (`package.test.ts` fails until then) and compare
against the viewer in the delivery (`python -m http.server` in its folder) before shipping, with
`npm run snapshots` (it captures every viewpoint and hotspot with a frozen clock and compares two captures pixel by
pixel; see `scripts/scene-snapshots.ts`). Run it before merging any change to the shared runtime.

On a pull request GitHub does that for every scene in `src/scenes/registry.ts`, against the branch it merges into
(`.github/workflows/pictures.yml`). A scene that looks different fails, unless the pull request changes that scene's own
files (`src/scenes/<slug>/` or `public/local/scenes/<slug>/`): then the pictures are only shown. They are in the run's
artifacts, before and after side by side in `pr/index.html`.

### Taking a new scene

1. Copy the delivery's files to `public/local/scenes/<slug>/` (base GLB, vegetation GLB and JSON, any close-up packs).
   Add an entry to `src/scenes/registry.ts`. Once code replaces some of its models, list them in
   `scripts/clean-scenes.ts` and run `npm run clean:scenes`.
2. Paste the reference viewer's `WATER` preset (and its `LOOK` extras) into a new `src/scenes/<slug>/index.ts`, with
   the stage values from the viewer.
3. Diff the reference viewer against the closest existing scene's viewer to find what is new, and write each
   difference as a scene module.
4. Add mock content for the slug in `src/content/mock/mockSource.ts`, using the model's anchor names.
5. Run `npm test` (the anchor test), then `npm run snapshots -- --scene <slug> --out snapshots/<name> --reference
http://localhost:8000/` with the reference viewer served there, and compare the pairs by eye. Then run the
   munitions parity check against a baseline from `main`.

The CMS uses the model's node names directly; the frontend does not translate aliases. For the current local
munitions package, example model nodes include `vp_pile`, `vp_casing`, `vp_survey`, `hs_pile`, `hs_corrosion`,
`hs_survey` and `hs_lifting`. Other named nodes can be referenced directly. Existing generic CMS anchor values must
be updated to matching model names before deployment. The bubble curtain and MUNIMAR CMS values must be confirmed
with the 3D/content owners before those hotspots can appear. Before this goes to production, the CMS needs a way to
hold a multi-file scene.

The built-in scenes (`src/engine/placeholderScene.ts`) use `vp_1` to `vp_4` for viewpoints and `hs_1` to `hs_6` for
hotspots. The landing page shows a still (`public/hero/`), not a live scene.

Where geometry keeps the sunlight out, as under the mine and on the seabed below it, bake it into the ordinary vertex
colours (`COLOR_0`, white where the surface is open) of the base or chapter mesh. three.js applies them itself, with or
without live shadows, and close-up packs keep them. They dim the indirect light too, so stop at about 0.3, not at black.

## Model budget (reference phone)

GLB under 10 MB, under 100k triangles, textures up to 2K and compressed. Draco, meshopt and KTX2 are all supported.
Going over logs a console warning but still loads. Bought assets never go in this repo; `.gitignore` blocks the usual
3D formats.

That limit is per file. What is drawn in one frame, the whole scene together, stays under 120k triangles on desktop and
100k on phones. The seagrass meadow keeps to it by itself: its grass gets what the rest of the scene leaves. Check it
with `npm run triangles -- --scene <slug> --device desktop` (and `phone`), which goes over every viewpoint and hotspot
with the full drag and zoom range, and checks that nothing can be seen changing its detail level. Run it after
changing the scene's package, plants or detail levels.

On desktop the first frame at each chapter also draws the shadows, once. That single frame can go over, and the sweep leaves
it out.
The check doesn't cover it.

A scene can also list cheaper settings for phones that can't keep up (`phoneQuality` in its stage). The engine steps down
when frames stay slower than 25 a second, and never back up during a visit.

The canvas is opaque in every scene (`src/engine/createRenderer.ts`), so soft edges never let the page show through.

## Strapi

The app uses the CMS's read-only public API (see `docs/public-api.md` in kiel-sealevel-cms), on its own origin:

| Request                                      | Used for                       |
| -------------------------------------------- | ------------------------------ |
| `GET /cms/api/public/scenes?locale=de`       | Scene list (`SceneSummaryDto`) |
| `GET /cms/api/public/scenes/:slug?locale=en` | One scene (`SceneDetailDto`)   |

It asks for both locales (`de`, `en`) and merges them by `id`, so anything missing in the requested language falls back
to the other one. A 404 means the scene doesn't exist in that language. Every response is checked against the shared
Zod schemas. In the scene list, a scene that doesn't match (for example a malformed slug) is left out with a console
error and the rest still show; any other response that doesn't match is treated like the CMS being down.

The schemas live in `src/api-contracts`, generated from `kiel-sealevel-cms/packages/api-contracts/src`. Don't edit that
directory. With both repos side by side in the same folder, refresh it with `npm run contracts:sync` and commit the
result, so the frontend still builds without the CMS repo.

Notes:

- **Image alt text** comes from the media file's `alternativeText` in the Media Library.
- **Card media** is a gallery (swipe on touch, arrows with a mouse): the hotspot's `video` first, if it has one,
  then its `images` in the order set in the CMS. `image` (the first of `images`) is only read when `images` is
  empty (`src/content/media.ts`).
- **Image sizes:** when the CMS sends an image's `width` and `variants` (the smaller copies Strapi makes on
  upload), cards and the landing page give them to the browser as a `srcset`, so it loads a copy about as wide
  as it is shown. Without them the original is used.
- **`body`** is a Blocks field. A plain text string also renders, but Markdown would show as raw text.
- **`model`** empty means the built-in fallback scene is used.
- **`credits`** shows at the bottom of the scene's points-of-interest menu (top right), when it isn't empty.
- **Scene order** on the landing page is the order the API returns, currently by slug.
- **`teaser`** is the short line under a scene's title, such as "Kolberger Heide · Kiel outer fjord".
- **`slug`** also picks the scene's look: slugs containing `seagrass` or `biodiversity` get the green theme, `reef` or
  `stone` the reef theme, and anything else the munitions theme.
- **`/uploads`** URLs are root-relative, so the reverse proxy (and the dev server) must forward `/uploads` to the CMS.
