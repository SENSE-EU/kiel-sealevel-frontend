# SEALEVEL Kiel frontend

The visitor-facing app for the SENSE underwater scenes: visitors move between fixed viewpoints in a 3D scene and open
hotspots that explain what they see.

## Language

### Scenes

**Scene**:
One visitor-facing underwater place, identified by its slug (`munitions`, `seagrass-meadow`), with its editorial
content in Strapi.
_Avoid_: level, page, world

**Scene package**:
The set of 3D files the 3D team delivers for one scene: a base GLB with the anchors, and optionally chapter packs,
vegetation, detail packs and textures.
_Avoid_: delivery, drop, build, model (a package can be many files)

**Scene definition**:
The frontend's entry for one scene slug, saying which scene package it uses, how its water looks and which optional
behaviour it switches on.
_Avoid_: config, preset, theme

**Scene module**:
An optional piece of underwater behaviour that a scene definition switches on, such as a seabed ground, the plume,
the survey AUV, fish or the water surface. Scenes without it pay nothing for it.
_Avoid_: feature, plugin, layer, effect

**Look**:
How a scene's water appears: fog, light, colour grading and caustics. Each scene definition has its own.
_Avoid_: theme, water preset, style

**Stage**:
Where a scene's water effects sit, fixed by the model's layout: the caustic window, light shafts, marine snow, the
shadow area, the lit subjects and the camera framing.
_Avoid_: layout, setup

**Theme**:
The colours that stand in for a scene before or without its 3D view: the card tint, the loading backdrop and the
placeholder scene.
_Avoid_: look, palette

**Reference viewer**:
The standalone `index.html` the 3D team ships with each scene package. It is how the scene should look and behave,
not code we track: each delivery is compared against the previous delivery of the same scene.
_Avoid_: upstream, original

### Inside a scene

**Anchor**:
A named node in the scene package's GLB that content in Strapi points at by name.
_Avoid_: marker, node id

**Viewpoint**:
An anchor (`vp_*`) the visitor's camera can stand at.
_Avoid_: camera position, stop

**Hotspot**:
An anchor (`hs_*`) with a panel of content that the visitor can open; the camera frames it.
_Avoid_: point of interest, POI, pin (the pin is only its on-screen button)

**Chapter**:
A separate area of one scene, far enough from the others that only one is drawn at a time (the munitions scene's
mine, 20 m from the dump site).
_Avoid_: section, zone

**Detail pack**:
A part of a scene package with close-up textures for a few objects, fetched only when the camera gets near them.
_Avoid_: LOD, hi-res pack

### In the munitions scene

**Casing**:
The metal body of a dumped artillery round, intact or burst. The burst one is what hotspot 2 is about.
_Avoid_: shell (it also means a mussel's), mine, bomb

**Mine**:
The round, horned sea mine in its own chapter, 20 m from the casings.
_Avoid_: using it for any dumped munition

**Mussel**:
One blue mussel growing on a casing, the mine or the sea floor.
_Avoid_: shell, seashell

**Sugar kelp**:
The tall, single-bladed brown seaweed, the tallest plant in the scene.
_Avoid_: grass, leafy grass, seagrass (that is the meadow scene's plant)
