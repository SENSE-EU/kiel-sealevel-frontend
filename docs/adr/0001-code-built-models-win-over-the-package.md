# Models built in code win over the ones in the scene package

The 3D team's reference viewer says how a scene should look, but some of its models are too plain up close. Where a
scene module builds its own version of an object, that version is what visitors see: the package only supplies where
the object is, how large it is and which way it faces. We chose this over asking for new models because code-built
objects need no texture downloads, can get simpler with distance without visible jumps, and can be tuned here.

## Consequences

- A new delivery can move these objects but doesn't bring their old look back.
- Comparing a scene with the reference viewer will show differences on these objects. They are intended.
- `docs/contracts.md` lists which objects each scene builds itself.
