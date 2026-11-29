# style.md — look and feel

## Direction
**Low-poly, flat-shaded, sunny afternoon in a Buenos Aires province town.** Clean, readable shapes in warm colors. It should read as Luján from the plaza at a glance, not as a generic city.

- Materials: `MeshLambertMaterial` or `MeshStandardMaterial` with `flatShading: true`, colored by **vertex colors** from the palette. **No textures in v1.**
- Detail comes from geometry (cornices, window recesses, arches, parapets), not from image textures.
- Stylized means simplified proportions, not cartoonish ones. Keep real scale.

## Scale (1 unit = 1 m)
| Thing | Size |
|---|---|
| Player | 1.75 m tall |
| Car | 4.3 × 1.75 × 1.45 m |
| Roadway (default) | 9 m curb to curb |
| Sidewalk | 3 m, curb 0.15 m high |
| Corner chamfer (*ochava*) | about 4 m cut on corner buildings |
| One-story house | 4.5–5 m including parapet |
| Floor height | 3.5 m |
| Basílica spires | ~106 m (the real height, so it's visible from everywhere) |

## Palette (hex)
**Facades:** cal blanco `#EDE6D6`, crema `#E8D3A9`, ocre `#D9A55B`, terracota `#B5653A`, rosa viejo `#C98F86`, celeste `#A9C7D6`, verde agua `#9CC3B0`
**Trim and moldings:** `#F5F2EA`. **Wood doors and shutters:** `#6B4A2F`, `#3F5B45` (green shutters). **Glass:** `#2E3A44`
**Roofs:** flat terrace `#9A968E`, colonial tile `#A0522D`
**Ground:** asphalt `#3B3D40`, cobblestone `#6E6A63`, sidewalk tiles `#BDB6A8`, plaza paving `#CFC6B4`, grass `#6E9B4F`
**Nature:** foliage `#4F7A3A` / `#5E8C45`, trunks `#5A4632`, jacarandá flowers `#8E6CC4`
**Stone (Basílica):** `#C9C4BA`, shadowed `#A8A398`
**Sky:** gradient `#9ECBEB` (top) to `#E6F2FA` (horizon); fog matches the horizon color

## Landmarks (hand-built, in `src/world/landmarks/`)
**Basílica de Luján.** Neo-Gothic, light grey stone, twin front spires. It must be recognizable from any street.
- **v1 (~2–3k triangles):** nave box with a pitched roof, two square towers, tall pointed spires, a pointed main portal, a rose window (disc), and simple buttress blocks along the sides.
- **Later:** pinnacles, flying buttresses, lancet windows, the stepped facade, a lit interior glow at night.

**Cabildo / Casa del Virrey (Complejo Udaondo).** Colonial, two stories, whitewashed walls, arched galleries on both floors, tile roof, wooden shutters.

**Recovas.** Continuous arched arcades along the first two blocks facing the plaza, two stories, with shops behind the arches.

**Plaza Belgrano.** Paved esplanade facing the basilica, Belgrano monument (pedestal plus a simplified figure), fountain, colonial-style lamp posts, a few trees and planters.

## Generic buildings (code-generated)
Variety comes from mixing these types:
- **Casa chorizo / one-story house (≈60%):** flat roof, parapet with a simple cornice, a wooden door plus 1–2 tall windows with shutters, a facade color picked from the palette.
- **Two-story commercial (≈25%):** shop front on the ground floor (big dark glass, awning in a random muted color), a balcony with railing upstairs.
- **Modern apartment block, 4–8 floors (≤10%):** white/grey with horizontal balcony bands. These exist in real Luján; keep them away from the plaza.
- **Other (≈5%):** garages, empty lots with fences, a gas station (generic, unbranded).
- All buildings sit at the property line. Neighbors touch (no gaps), with varied heights.
- Light variety: small random facade color shifts (±5% lightness) so blocks don't look copied.

## Props (InstancedMesh)
Sycamore-style street trees along sidewalks, jacarandás and palms in the plaza, colonial lamp posts, benches, trash bins, bus stop, newspaper kiosk, parked cars (same model, different colors), occasional food stalls near the basilica.

## Car
- Generic boxy 1980s–90s Argentine-street sedan. **No brand, logo or recognizable real model.**
- ~400 triangles body plus 4 wheels (8–10-sided cylinders). Front wheels turn and all wheels spin.
- Player car colors: white, red `#B8312F`, dark blue `#2F4A7A`, beige.
- Headlights and taillights as small emissive quads.

## Player
- Low-poly person, ~300 triangles, built from boxes and tapered shapes. Neutral clothes (jeans, colored shirt).
- Walk/run animation in code (swinging limbs). No rigging or imported animation in v1.

## Lighting and atmosphere
- One hemisphere light (sky/ground) plus one directional "sun" at a late-afternoon warm angle (~35° elevation from the west).
- Exponential fog hides the edge of the map; the far edge fades into the sky color.
- Map edge: ground continues into grass/fields with invisible walls at the data box boundary.
- Fake shadows: soft dark blob under the car and player; slightly darker vertex colors at the base of walls.

## UI
- Minimal, in **Spanish** ("Subir", "Bajar", "Acelerar", "Frenar").
- Rounded semi-transparent buttons, large enough for thumbs (≥64 px).
- Small corner label: "© OpenStreetMap contributors".
