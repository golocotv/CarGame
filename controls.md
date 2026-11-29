# controls.md — input, camera, car feel

All numbers here are **starting values**. They live in `src/config.js` and will be tuned by playing. They are not requirements.

## States
`onFoot` ↔ `driving`. One car in v1.

## Desktop — on foot
| Action | Keys |
|---|---|
| Move | WASD / arrows (relative to camera) |
| Run | hold Shift |
| Look | mouse (pointer lock after the first click; Esc releases it) |
| Get in car | E (within 3 m of the driver door) |

## Desktop — driving
| Action | Keys |
|---|---|
| Accelerate | W / ↑ |
| Brake → then reverse | S / ↓ |
| Steer | A / D, ← / → |
| Handbrake | Space |
| Get out | E (only below 5 km/h) |
| Reset car (upright, nearest road) | R |
| Look around | mouse; the camera recenters after 1.5 s of no input |

## Phone — touch layout (landscape only)
- Portrait shows a "Gira el teléfono" overlay.
- **Left half:** floating joystick. It appears where the thumb lands, radius about 60 px, with a dead zone of 10%.
- **Right half:** drag to rotate the camera.
- **On foot:** joystick = walk direction; pushing past 85% = run. A **[Subir]** button appears only when near the car.
- **Driving:** joystick X axis = steering only. On the right: **[Acelerar]** and **[Frenar]** pedal buttons (hold), plus **[Bajar]** and a small **[↺]** reset.
  - Why pedals instead of joystick-forward-to-gas: separate pedals give better control of speed while steering. Revisit after playtesting.
- Multi-touch is tracked per finger (touch identifier), so steering and gas work at the same time.
- Block browser gestures: `touch-action: none`, no double-tap zoom, no pinch zoom, no iOS pull-to-refresh or bounce.
- Fullscreen on the first tap where supported. iOS Safari doesn't support it for pages; consider "Add to Home Screen" later.

## Camera
**On foot:** third person, 4 m behind and 2 m up, orbiting with mouse or drag. Vertical angle limited to −10° to 60°. Pulls in when a wall is between the camera and the player.

**Driving:** chase camera 6.5 m behind and 2.5 m up, looking slightly ahead of the car. Follows smoothly (lerp), recenters behind the car automatically. Field of view widens from 60° to 70° with speed. Same wall pull-in.

## Getting in and out
- Get in: within 3 m of the driver door, press E or [Subir]. A short 0.3 s fade, then the player sits in the car (player model hidden).
- Get out: the player appears on the driver side (left). If blocked, the right side; if both are blocked, exiting isn't allowed.

## Car feel (arcade, no physics engine)
Bicycle model on the ground plane (XZ). The car doesn't flip, jump or take damage in v1.

| Parameter | Start value |
|---|---|
| Top speed | 70 km/h (19.4 m/s) |
| Reverse top speed | 15 km/h |
| Acceleration | ~2.8 m/s² (0→50 km/h in about 5 s) |
| Brake | 8 m/s² |
| Coasting slowdown | 1.5 m/s² |
| Wheelbase | 2.6 m |
| Max steering angle | 32° at low speed, shrinking to ~40% of that at top speed |
| Steering response | turns in over ~0.15 s, returns to center over ~0.25 s |
| Side grip | high (little sliding); handbrake cuts rear grip for drifts |

- Sidewalks and the plaza are drivable (GTA-style), with a small visual bump at the curb.
- Collisions: car and player against building footprints, landmarks, trees and lamp posts (simple 2D shapes). On impact, slide along the wall and lose ~50% of speed.

## On-foot movement
- Walk 1.6 m/s, run 4.5 m/s. Turns to face the direction of movement smoothly.
- Can't walk through buildings or the car.

## Acceptance checks
- [ ] Desktop: walk around the plaza, get in, drive a full block lap, get out, without touching the mouse during the drive.
- [ ] Phone: same, using touch only; steering and gas work at the same time.
- [ ] Driving at full speed into a wall: the car stops or slides. It never passes through or gets stuck.
- [ ] Camera never ends up inside a building.
