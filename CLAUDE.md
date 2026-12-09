# CLAUDE.md — instructions for coding agents

Read `goal.md` (scope and phases), `style.md` (look) and `controls.md` (input, camera, car feel) before changing anything.

## Project
A low-poly 3D copy of central Luján (Plaza Belgrano) that you can walk around and drive through. It runs in the browser on desktop and phone.

## Hard rules
1. **Work only in the current phase** of `goal.md`. Don't add features from later phases or outside the goal. If something seems needed, ask first.
2. **No new dependencies without asking.** The only runtime dependency is Three.js.
3. **No build step.** Plain ES modules plus an import map. The game must run from any static file server.
4. **All tunable numbers live in `src/config.js`** (speeds, camera distances, colors, sizes). Never hard-code them elsewhere.
5. **Never edit `data/raw/`.** It holds the original OpenStreetMap export.
6. **Commit after each working step** with a short message saying what works now.
   When the change is something players can see, bump `CONFIG.version` (new feature: next whole number, e.g. 9.0 → 10.0;
   fix or tweak: +0.1), put the same number in `version.json` (players on an older copy get an "update" button),
   add a line to `CHANGELOG.md`, and tag the commit `vX.Y`.
   Multiplayer state: only ever **append** fields to the end of the state array (main.js `sendState`, remotes.js);
   never reorder or remove, so friends on other versions can still play together.
7. **Performance is a feature.** Check the budget below before adding geometry.

## Stack
- Multiplayer rooms go through a public MQTT broker over secure WebSocket (HiveMQ, EMQX as backup), with a tiny built-in client (`src/net/mqtt.js`, no library). Works on any network; rooms are public to anyone who knows the code, so only nicknames, looks and positions are sent.
- Three.js, pinned version, stored as a file at `vendor/three.module.js` (plus the addons in `vendor/addons/` that are used, e.g. `BufferGeometryUtils.js`). No CDN at runtime.
- Vanilla JavaScript (ES2020). No frameworks, no TypeScript.
- Python 3 for the offline data conversion script only.

## Folder layout
```
index.html            entry; import map; touch/viewport meta tags
src/
  main.js             boot, game loop, state (onFoot | driving)
  config.js           every tunable value
  world/
    city.js           builds the scene from data/city.json
    buildings.js      generic building generator
    landmarks/        hand-built: basilica.js, cabildo.js, recova.js, monument.js
    props.js          trees, lamps, benches (InstancedMesh)
    paintshop.js      drive-through paint shop (stop inside, pick a color)
    firestation.js    fire station, fire truck water cannon, fires around town
    trencito.js       tourist road train round the plaza (timetable from the clock)
    ramps.js          stunt ramps (Car.stunt does the flying); smoke.js tire smoke and dust
    daynight.js       day/night cycle (sky, lights, stars, streetlights, headlights)
    roads.js          streets, sidewalks, curbs, plaza paving
  player/             character, walking, jumping and flips, animation, emotes.js (wave, dance, clap, high five),
                      secrets.js (hidden on purpose: parachute, turbo flames, secret input sequences; CONFIG.tricks)
  vehicle/            car model, arcade driving model (car.js drives any kind: CONFIG.drive), headlights.js, carmods.js
  npc/                traffic and pedestrians: roadnet.js (lanes, sidewalks), vehicles.js,
                      pedestrians.js, models.js (instanced meshes), npcs.js (spawning, wiring), dogs.js
  races/              races.js (time trials), rush.js (coin race in a room), mancha.js (tag in a room),
                      team.js (team challenges in a room)
  missions/           missions.js (taxi rides, deliveries, colectivo routes), goals.js (goal board)
  rewards/            coins.js (coins around town), wallet.js (your coins and purchases, saved on the device),
                      stickers.js (figuritas and the album)
  net/                multiplayer: mqtt.js (minimal client), net.js (rooms, validates input), remotes.js (other players)
  audio/              sound.js (every sound, synthesized with Web Audio; no audio files)
  input/              keyboard.js, touch.js (joystick and buttons), input.js (merged state)
  camera/             follow camera with wall collision, chase camera, towercam.js (Basílica lookout)
  collision.js        2D (XZ-plane) collision against footprints
  ui/                 shop.js (paint booth: special paints, hats), minimap.js, tour.js, quality.js (speed mode), lobby.js (name, look, clothes, car color; solo/create/join), debug FPS overlay
data/
  raw/lujan.osm       original OSM export (read-only)
  city.json           output of the conversion script; what the game loads
tools/
  osm_to_city.py      .osm → city.json
vendor/               three.module.js + addons
```

## Coordinates
- 1 unit = 1 meter. Y is up.
- Origin = center of the Belgrano monument in Plaza Belgrano. +X = east, −Z = north.
- Projection, done in the Python script and nowhere else (equirectangular, accurate enough at 1 km):
  `x = (lon − lon0) · cos(lat0) · 111320`, `z = −(lat − lat0) · 110540`.

## OSM → city.json pipeline (`tools/osm_to_city.py`)
Extract:
- **Streets:** `highway=*` ways become center lines with a width. Defaults: residential 9 m roadway, primary/secondary 12 m, pedestrian/footway as paving. Sidewalks are 3 m on each side, with 0.15 m curbs.
- **Plaza:** the `place=square` / `leisure=park` / `highway=pedestrian` area polygon for Plaza Belgrano.
- **Buildings:** footprint polygons, with `building:levels` or `height` when present.
- **Landmarks:** match by name/tag (Basílica, Cabildo, Casa del Virrey). Their footprints are **replaced** by the hand-built models in `landmarks/`.
- **Gaps:** where a block has no building footprints, the game generates lots: 8–12 m frontage, 25–40 m deep, built right at the property line with no front setback (typical Argentine *línea municipal*).
- **NPC graphs** (`tools/traffic.py`): `roads` (intersections + street edges with street kind `k` and drivable directions, largest strongly connected lane set) and `walk` (sidewalk lines inset from the curb, corner crossings, plaza paths).
- Clip everything to the box. Write compact JSON.

## Performance budget (phone is the constraint)
- Target 60 fps on desktop and ≥30 fps on an iPhone 12-class phone.
- **≤150 draw calls** and **≤300k triangles** visible.
- Merge static geometry by material (`BufferGeometryUtils.mergeGeometries`), one merged mesh per city block or chunk.
- Repeated props use `InstancedMesh`.
- Pixel ratio capped at 2 on desktop and 1.5 on phone.
- No real-time shadows in v1. Use fake contact shadows (dark quads under the car and player) and darken base vertices.
- `?debug` in the URL shows FPS, draw calls and triangle count.

## Testing
- Local: `python3 -m http.server 8000`, then open `http://localhost:8000`. Opening the file directly (`file://`) won't work.
- Phone: open the GitHub Pages link, or the computer's LAN IP on the same Wi-Fi.
- Every phase ends with the exit test from `goal.md`, done manually on desktop **and** a phone.

## Hosting
GitHub Pages, served from the `main` branch root.

## Legal / attribution
- Show "© OpenStreetMap contributors" in the game UI (a small corner label).
- No real brand logos or names on buildings or cars (no YPF, Banco Nación logo, car makers).
