# Goal: "Pueblo" — a small open-world driving game set in a typical Argentine town

## One-line goal
A blocky, low-poly, Minecraft-style 3D town you can **walk around** on foot, **get into a car**, and **drive** through. It runs in the browser, so there's nothing to install.

## What this is NOT (scope guard)
GTA 4/5 took studios with 1,000+ people several years to make. This project is **not** that. To start, it has:
- no missions, combat, police, wanted levels or story
- no NPC pedestrians or traffic AI (a later phase at most)
- no realistic graphics, damage or physics
- ~~no multiplayer~~ **changed by the owner:** a lobby (avatar, clothes, car color) and rooms for a few friends through a public relay; traffic stays local to each player. Cars hitting people send them flying; they land, get up and carry on (no injuries). Any traffic vehicle can be taken (its driver jumps out and runs off) and driven, motorcycles and bicycles included; traffic also has colectivos, taxis, an ambulance and trucks

If a feature isn't needed to **walk, enter the car, and drive around the town**, it waits.

## The town (setting)
The town follows the Spanish colonial **damero** (grid) layout used in most Argentine towns:

- **Grid:** square blocks (*manzanas*) about 100 m per side, with straight streets crossing at right angles.
- **Center:** the **Plaza principal** (e.g. *Plaza San Martín* / *Plaza 25 de Mayo*) takes up one full block. It has:
  - diagonal paths meeting at a central monument (a *pirámide* or a statue on a pedestal)
  - trees (jacarandá, palo borracho, plátanos), benches, lamp posts and a flagpole
- **Facing the plaza:**
  - **North:** *Iglesia* / Catedral (bell tower, steps, a small atrium)
  - **Opposite:** *Municipalidad* (columns, clock, flag)
  - **Sides:** *Banco Nación*, *Correo*, *Comisaría*, a café/confitería, *Escuela*
- **Surrounding blocks:** one- and two-story *casas chorizo*, *almacén*, *kiosco*, *panadería*, a gas station (YPF-style but unbranded), a *club* with a sports court
- **Streets:** cobblestones (*empedrado*) near the plaza and asphalt farther out, with sidewalks, curbs and corner chamfers (*ochavas*). Street names follow the usual pattern: San Martín, Belgrano, Rivadavia, Mitre, Sarmiento, 9 de Julio.
- **Edge:** one *bulevar* or *avenida* with a center median, then open land (*campo*) at the town limit
- **Size (v1):** about 7×7 blocks with the plaza in the center. That's small enough to build and big enough to drive around.

## Core features (v1 = "done")
1. **City:** the layout above, procedurally generated from a grid plus hand-placed landmark buildings.
2. **Walking:** third-person character with WASD movement, mouse look, and collision with buildings.
3. **Car:** press **E** near the car to get in and **E** again to get out. Arcade driving: accelerate, brake/reverse, steer, follow camera, building collision.
4. **Runs at 60 fps** in a desktop browser on a normal laptop.

## Platform & controls
- **The deliverable is one HTML file** that opens on a desktop browser or a phone (iPhone Safari / Android Chrome).
- **Desktop:** WASD/arrows to move/drive, mouse to look, E to enter/exit, Space to brake.
- **Phone:** a virtual joystick on the left thumb (move/steer), a drag area on the right (camera), and on-screen buttons (enter/exit, gas/brake when driving). Landscape orientation.
- Performance target: 60 fps on desktop and 30+ fps on a recent phone. The phone is the binding constraint.

## Town source
- **Chosen town: Luján (Buenos Aires province).** It's a ~100k-person city, not a small pueblo, so we copy only a ~1 km slice of the center.
  - **Plaza Belgrano** is the religious/historic center: the giant neo-Gothic **Basílica** (106 m), the colonial **Cabildo** (the old town hall, now a museum) and arcaded *recovas*. The most recognizable option, but the plaza is a long esplanade, not a classic square.
  - **Plaza Colón** is the civic/commercial microcentro on Calle San Martín, closer to the "typical town plaza" in this file.
  - **Decided: Plaza Belgrano** plus about 5×5 surrounding blocks (Basílica, Cabildo/Complejo Udaondo, recovas). The Basílica starts simplified and gets more detail later.
  - Data box (about 1.2 km): lat -34.5705 to -34.5595, lon -59.1290 to -59.1160, around the Basílica (-34.5644, -59.1211, per Wikipedia). The first box used wrong coordinates from a tourism site and landed in fields 4 km east.
- Approach: copy a real Argentine town from **OpenStreetMap** (free, ODbL; attribution required). Use the real street grid, plaza shape and landmark positions (church, municipalidad). Generate buildings procedurally where OSM has no footprints.
- **Fallback:** a generic 7×7 damero if the chosen town's OSM data is too thin.
- Use Google Street View only as a visual reference by eye. Do not scrape or trace Google imagery (against their terms).

## Tech choice
- **Three.js** in a single HTML/JS project: no install, and it's shareable as a link.
- **Low-poly, flat-shaded** art built in code: flat colors, no textures, no external 3D models in v1. See `style.md`.
- Hosted on **GitHub Pages**, so it opens from a link on a phone or a computer. See `CLAUDE.md`.
- Simple custom collision (AABB boxes) at first. Add a physics library (Rapier/cannon-es) only if driving feels bad.

## Phases
| Phase | Deliverable | Exit test |
|---|---|---|
| 1 | Plaza + the 4 landmark buildings + surrounding streets, free-fly camera | Can fly around and recognize the plaza, church and municipalidad |
| 2 | Full 7×7 grid with generic houses and shops | The town reads as "Argentine pueblo," not generic city |
| 3 | Walking character + collision | Can walk the whole town without clipping through walls |
| 4 | Drivable car, enter/exit | Can walk to the car, get in, drive a lap around the plaza, get out |
| 5 (optional) | Day/night, parked cars, simple NPC traffic, sounds. **Done:** day/night, sounds. **Started:** NPC traffic (cars, pickups, motorcycles, bicycles) and pedestrians, added at the owner's request. Also at the owner's request: a drive-through paint shop (taller de pintura, behind the Basílica on Bartolomé Mitre) and a lookout on top of a Basílica tower (enter at the main door); emotes and high fives; coins (personal, saved on the device) with a paint-booth shop for special paints and hats | Traffic flows without jams or overlaps; people walk sidewalks and cross at corners; ≥30 fps on a phone |

## Risks and weak assumptions
- **"Feels like Argentina" is subjective.** Without reference photos of a specific town, the result will be a generic Spanish-colonial grid. **Decision needed:** pick a real reference town (e.g. a Buenos Aires province town) or accept a generic version.
- **Car handling is where hobby projects die.** Arcade driving that feels good takes many tuning passes. Budget for it.
- **Performance:** many individual box meshes will be slow. The town must use instanced or merged geometry from day one, or a later rewrite will be needed.
- **Scope creep toward "GTA":** every new feature (NPCs, traffic, interiors) multiplies the work. Hold the v1 line.
- **Browser limits:** it won't feel like a native game. That's acceptable for this goal. If the target becomes a "real" game, Unity/Godot is the right tool and this becomes a prototype.

## Open decisions
1. ~~Which town?~~ **Luján.** Still open: which plaza area (see Town source). Check OSM coverage once the data is exported.
2. ~~Voxel or low-poly?~~ **Decided:** low-poly, flat-shaded.
3. ~~Desktop or mobile?~~ **Decided:** both, in one HTML file. Touch adds a joystick and buttons, and roughly doubles the input and testing work.
