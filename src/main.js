// Boot + game loop. State: onFoot (player + follow camera) <-> driving (car + chase camera);
// tower (lookout on the Basílica, from its door); fly = debug (?debug&fly).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { loadCity } from './world/city.js';
import { Input } from './input/input.js';
import { FlyCam } from './camera/flycam.js';
import { FollowCam } from './camera/followcam.js';
import { Player } from './player/player.js';
import { Car } from './vehicle/car.js';
import { ChaseCam } from './camera/chasecam.js';
import { TowerCam } from './camera/towercam.js';
import { DebugOverlay } from './ui/debug.js';
import { Npcs } from './npc/npcs.js';
import { Lobby, loadSaved, rememberCarColor } from './ui/lobby.js';
import { Remotes } from './net/remotes.js';
import { resolveLook } from './player/look.js';
import { SEATS, PERSON_HIP } from './npc/models.js';
import { VEHICLE_KINDS, paintIndex } from './net/remotes.js';
import { Burst } from './player/emotes.js';
import { Wallet } from './rewards/wallet.js';
import { Coins } from './rewards/coins.js';
import { Shop } from './ui/shop.js';
import { MiniMap } from './ui/minimap.js';
import { Goals } from './missions/goals.js';
import { Tour } from './ui/tour.js';
import { Quality } from './ui/quality.js';
import { newerVersion } from './net/net.js';
import { Sound } from './audio/sound.js';
import { Bubble } from './ui/bubble.js';
import { Missions } from './missions/missions.js';
import { Races } from './races/races.js';
import { CoinRush } from './races/rush.js';
import { TeamChallenge } from './races/team.js';
import { DayNight } from './world/daynight.js';
import { WaterSpray, Fires, nozzle } from './world/firestation.js';
import { Trencito } from './world/trencito.js';
import { Ramps } from './world/ramps.js';
import { Sequence, StickTaps } from './player/secrets.js';
import { monumentFootprint } from './world/landmarks/monument.js';
import { Smoke } from './world/smoke.js';
import { Dogs } from './npc/dogs.js';
import { Mancha } from './races/mancha.js';
import { Stickers, stickerPlaces } from './rewards/stickers.js';
import { applyCarMods } from './vehicle/carmods.js';

const isPhone = matchMedia('(pointer: coarse)').matches;
for (const id of ['version', 'lb-version']) document.getElementById(id).textContent = `v${CONFIG.version}`;
const R = CONFIG.render;

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: R.antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isPhone ? R.maxPixelRatioPhone : R.maxPixelRatioDesktop));
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
const P = CONFIG.palette;
scene.background = new THREE.Color(P.skyHorizon);
scene.fog = new THREE.FogExp2(P.skyHorizon, CONFIG.fog.density);

const camera = new THREE.PerspectiveCamera(R.fov, innerWidth / innerHeight, R.near, R.far);

// lights
const Lc = CONFIG.lighting;
const hemi = new THREE.HemisphereLight(Lc.hemiSky, Lc.hemiGround, Lc.hemiIntensity);
scene.add(hemi);
const sun = new THREE.DirectionalLight(Lc.sunColor, Lc.sunIntensity);
const el = THREE.MathUtils.degToRad(Lc.sunElevationDeg);
const az = THREE.MathUtils.degToRad(Lc.sunAzimuthDeg); // compass bearing: 0 = north (-Z), 90 = east (+X)
sun.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
scene.add(sun);

const sky = makeSky();
scene.add(sky);

const input = new Input(canvas);
const debug = new DebugOverlay();
const fadeEl = document.getElementById('fade');
const toastEl = document.getElementById('toast');

// state: 'onFoot' (default) <-> 'driving'; 'fly' is a debug-only free camera (?debug&fly)
const params = new URLSearchParams(location.search);
let state = params.has('debug') && params.has('fly') ? 'fly' : 'onFoot';
let flycam = null, player = null, followcam = null, car = null, chasecam = null, npcs = null;
let switching = false;

let shop = null; // paint booth menus (ui/shop.js), created below

function setState(next) {
  document.body.classList.remove('onFoot', 'driving', 'fly', 'tower', 'riding');
  if (next !== 'driving') shop?.showPaint(false);
  if (next !== 'onFoot') shop?.showHats(false);
  document.body.classList.add(next);
  state = next;
}
setState(state);

// messages take turns: a new one waits until the current one has been on screen long enough
const toastQueue = [];
function toast(text) {
  if (toastEl.textContent === text && toastEl.classList.contains('show')) return; // same message again
  if (toastQueue.includes(text)) return;
  if (toast.busy) {
    toastQueue.push(text);
    if (toastQueue.length > CONFIG.ui.toastQueue) toastQueue.shift(); // too many: drop the oldest waiting
    return;
  }
  toast.busy = true;
  toastEl.textContent = text;
  toastEl.classList.add('show');
  setTimeout(() => {
    toast.busy = false;
    if (toastQueue.length) toast(toastQueue.shift());
    else toastEl.classList.remove('show');
  }, CONFIG.ui.toastMs);
}

// short fade to black; `swap` runs while the screen is dark
function fade(swap) {
  switching = true;
  const half = CONFIG.ui.fadeMs / 2;
  fadeEl.style.transitionDuration = `${half}ms`;
  fadeEl.style.opacity = '1';
  setTimeout(() => {
    swap();
    fadeEl.style.opacity = '0';
    setTimeout(() => { switching = false; }, half);
  }, half);
}

// ---------------------------------------------------------------- vehicles: yours, borrowed ones, traffic
// fleet: every vehicle that is "yours": your own car plus the ones you took (parked where you left them)
let fleet = [], vehicle = null; // vehicle: the one you're driving

// what you'd get into from where you stand: one of yours, or a traffic vehicle
function enterTarget() {
  let best = null, bd = Infinity;
  for (const v of fleet) {
    const d = Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z);
    if (d < bd && v.reachable(player.pos.x, player.pos.z)) { bd = d; best = { car: v }; }
  }
  if (!best && npcs) {
    const v = npcs.takeable(player.pos.x, player.pos.z);
    if (v) best = { npc: v };
  }
  if (!best) { const r = rideTarget(); if (r) best = { ride: r }; }
  if (!best && train && train.speed < CONFIG.trencito.boardSpeed) { const w = train.wagonNear(player.pos.x, player.pos.z); if (w > 0) best = { train: w }; }
  return best;
}

function enterVehicle(target) {
  if (target.ride) { startRide(target.ride); return; }
  if (target.train) { startRide({ isTrain: true, wagon: target.train, name: 'el trencito', circles: train.circles }); return; }
  if (target.npc) {
    // take it: the driver jumps out and runs off; the vehicle becomes yours
    const t = npcs.take(target.npc, player.pos.x, player.pos.z);
    const v = new Car(world_, cityData, { kind: t.kind, paint: t.paint, at: t });
    v.ramps = ramps;
    scene.add(v.object);
    fleet.push(v);
    target = { car: v };
  }
  Sound.door();
  fade(() => {
    vehicle = target.car;
    if (vehicle.twoWheel) mount(vehicle);
    else player.object.visible = false;
    chasecam.reset(vehicle, followcam.yaw);
    setState('driving');
    goal('drive', vehicle.kind);
    if (wallet.once(`drive:${vehicle.kind}`)) award(CONFIG.rewards.newVehicle, `¡Primera vez en ${CONFIG.rewards.kindNames[vehicle.kind] || 'este vehículo'}!`);
  });
}

function exitVehicle() {
  if (Math.abs(vehicle.speed) > vehicle.C.exitMaxSpeed) { toast('Frená para bajar'); return; }
  const p = vehicle.exitPoint(CONFIG.player.radius);
  if (!p) { toast('No hay lugar para bajar'); return; }
  Sound.door();
  fade(() => {
    const v = vehicle;
    if (v.twoWheel) dismount();
    // face away from the vehicle, camera keeps looking the way it was
    const l = v.left();
    const side = Math.sign((p.x - v.pos.x) * l.x + (p.z - v.pos.z) * l.z) || 1;
    player.placeAt(p.x, p.z, Math.atan2(l.x * side, l.z * side));
    player.object.visible = true;
    followcam.yaw = chasecam.yaw + chasecam.offsetYaw;
    camera.fov = CONFIG.render.fov;
    camera.updateProjectionMatrix();
    vehicle = null;
    setState('onFoot');
  });
}

// on a moto or bike you're visible, sitting on it (the character rides along inside the vehicle's model)
function mount(v) {
  const ch = player.character, S = SEATS[v.kind];
  v.body.add(ch.group);
  ch.group.position.set(0, S.y - PERSON_HIP * ch.scale, S.z);
  ch.group.rotation.set(0, 0, 0);
  ch.tumble.position.set(0, 0, 0);
  ch.tumble.rotation.set(0, 0, 0);
  ch.shadow.visible = false;
  ch.rig.rotation.x = S.lean;
  player.object.visible = true;
}

function ridePose(v, dt) {
  const ch = player.character;
  if (v.kind === 'moto') ch.setPose({ legL: -0.8, legR: -0.8, armL: -1.1, armR: -1.1 });
  else {
    v.pedal = (v.pedal || 0) + (Math.abs(v.speed) * dt / 4.5) * Math.PI * 2;
    ch.setPose({ legL: -1.05 + 0.45 * Math.sin(v.pedal), legR: -1.05 - 0.45 * Math.sin(v.pedal), armL: -1.0, armR: -1.0 });
  }
  ch.rig.rotation.x = SEATS[v.kind].lean;
}

function dismount() {
  const ch = player.character;
  scene.add(ch.group);
  ch.shadow.visible = true;
  ch.setPose(null);
  ch.rig.rotation.x = 0;
}

// keep only the last few borrowed vehicles; older ones leave (when you're not looking)
function trimBorrowed() {
  const borrowed = fleet.filter((v) => v !== car && v !== vehicle && !v.station);
  if (borrowed.length <= CONFIG.drive.maxBorrowed) return;
  const old = borrowed[0];
  if (npcs && npcs.visible(old.pos.x, old.pos.z, 6)) return;
  scene.remove(old.object);
  old.dispose();
  fleet = fleet.filter((v) => v !== old);
}

// circles of all your vehicles except `but`
function fleetCircles(but) {
  const out = [];
  for (const v of fleet) if (v !== but) out.push(...v.circles());
  return out;
}

// ---------------------------------------------------------------- emotes and high fives
const burst = new Burst();
scene.add(burst.mesh);
document.querySelectorAll('#menu .m-emote').forEach((b, i) => {
  b.innerHTML = `<b>${CONFIG.emotes.icons[i]}</b>${CONFIG.emotes.short[i]}`; // (from config)
  b.title = b.ariaLabel = CONFIG.emotes.labels[i];
});

// the menu (☰ / Q): closes by itself after you pick something in it
function updateMenu(inp) {
  if (!inp) return;
  if (inp.menu) {
    const open = !document.body.classList.contains('menu-open');
    document.body.classList.toggle('menu-open', open);
    if (open) { document.exitPointerLock?.(); toggleChat(false); document.body.classList.remove('album-open'); }
    return;
  }
  if (inp.emote >= 0 || inp.chat || inp.whistle || inp.tag || inp.album || inp.goals || inp.help) document.body.classList.remove('menu-open');
}

// a friend on foot right next to you: the action button offers a high five
function friendForFive() {
  if (!remotes || player.knocked) return null;
  for (const r of remotes.list.values()) {
    if (!r.ready || r.driving || r.passenger || !r.character.group.visible) continue;
    const g = r.character.group.position;
    if (Math.hypot(g.x - player.pos.x, g.z - player.pos.z) < CONFIG.emotes.fiveReach) return r;
  }
  return null;
}

function doEmote(name) {
  const E = CONFIG.emotes;
  if (name !== 'five') {
    if (name === 'dance' && npcs && npcs.people.some((p) => p.active && Math.hypot(p.pos.x - player.pos.x, p.pos.z - player.pos.z) < CONFIG.emotes.reactRadius)) goal('dance');
    if (player.startEmote(name) && npcs) {
      if (name === 'wave') npcs.reactAround(player.pos.x, player.pos.z, 'wave'); // they wave back
      else if (name === 'dance') npcs.reactAround(player.pos.x, player.pos.z, 'clap'); // and clap when you dance
    }
    return;
  }
  // high five: a friend nearby, or else a townsperson
  let friend = null, fd = E.fiveReach;
  if (remotes) for (const r of remotes.list.values()) {
    if (!r.ready || r.character.group.parent !== r.group || !r.character.group.visible) continue; // driving
    const g = r.character.group.position, d = Math.hypot(g.x - player.pos.x, g.z - player.pos.z);
    if (d < fd) { fd = d; friend = r; }
  }
  const npc = friend ? null : npcs?.fivePartner(player.pos.x, player.pos.z, E.fiveReach);
  const who = friend ? friend.character.group.position : npc ? npc.pos : null;
  if (!player.startEmote('five', who ? { x: who.x, z: who.z } : null)) return;
  if (npc) { npc.react('five', player.pos.x, player.pos.z); player.emote.npc = npc; }
  if (!who) toast('Acercate a alguien para chocar los cinco');
}

// the moment two raised hands meet
function updateHighFive() {
  const E = CONFIG.emotes, me = player.emote;
  if (!me || me.name !== 'five' || me.slap >= 0) return;
  let other = null, name = '';
  if (me.npc) {
    if (me.npc.act?.name === 'five' && me.npc.act.t >= E.npcFiveSlapAt) {
      other = me.npc.pos; me.npc.act.slap = me.npc.act.t; me.npc.act.dur = me.npc.act.t + E.afterSlap;
      if (!me.npc.fived) { me.npc.fived = true; setTimeout(() => award(CONFIG.rewards.highFiveNpc), 300); } // each townsperson once
    }
    else if (!me.npc.act) me.npc = null; // knocked over or gone
  } else if (remotes) {
    for (const r of remotes.list.values()) { // a friend with their hand up, close by
      if (r.emote !== 'five' || !r.character.group.visible) continue;
      const g = r.character.group.position;
      if (Math.hypot(g.x - player.pos.x, g.z - player.pos.z) < E.fiveReach) {
        other = g; name = r.name; r.slapAt = r.emoteT;
        const now = performance.now() / 1000;
        team?.add('five');
        if (!(now - (r.fivedAt ?? -1e9) < CONFIG.rewards.friendCooldown)) { r.fivedAt = now; setTimeout(() => award(CONFIG.rewards.highFiveFriend), 300); }
        break;
      }
    }
  }
  if (!other) return;
  me.slap = me.t;
  me.end = me.t + E.afterSlap;
  Sound.clap();
  goal('five');
  burst.fire((player.pos.x + other.x) / 2, player.y + 2.05 * player.character.scale, (player.pos.z + other.z) / 2);
  toast(name ? `¡Chocaste los cinco con ${name}!` : '¡Choque de cinco!');
}

// ---------------------------------------------------------------- quick chat (fixed phrases, no typing)
const chatEl = document.getElementById('chat');
const myBubble = new Bubble();
scene.add(myBubble.sprite);
let chatOpen = false, saying = -1, sayT = 0;
CONFIG.chat.phrases.forEach((text, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'lb-chip';
  b.textContent = text;
  b.addEventListener('click', (e) => { e.stopPropagation(); say(i); });
  chatEl.appendChild(b);
});
function toggleChat(open = !chatOpen) {
  chatOpen = open;
  document.body.classList.toggle('chat-open', open);
  if (open) document.exitPointerLock?.();
}
function say(i) {
  saying = i;
  sayT = CONFIG.chat.bubbleTime;
  toggleChat(false);
  Sound.chat();
  if (i === 0 && npcs && player) npcs.reactAround(player.pos.x, player.pos.z, 'wave'); // "¡Hola!": they wave back
}
function updateChat(dt, inp) {
  if (inp?.chat) toggleChat();
  if (chatOpen && inp && inp.pick >= 0 && inp.pick < CONFIG.chat.phrases.length) { say(inp.pick); inp.pick = -1; }
  sayT -= dt;
  if (sayT <= 0) saying = -1;
  myBubble.show(state === 'tower' ? -1 : saying);
  if (saying < 0 || !player) return;
  const at = state === 'driving' ? { x: vehicle.pos.x, y: vehicle.y + vehicle.C.size.height + 1.3, z: vehicle.pos.z }
    : state === 'riding' ? { x: rideView.pos.x, y: rideView.y + 3.5, z: rideView.pos.z }
    : { x: player.pos.x, y: player.y + player.air + 2.35 * player.character.scale, z: player.pos.z };
  myBubble.sprite.position.set(at.x, at.y, at.z);
}

// ---------------------------------------------------------------- riding with a friend (passenger)
let rideWith = null; // the RemotePlayer whose vehicle we're in
const rideView = { C: null, pos: { x: 0, z: 0 }, y: 0, heading: 0, speed: 0, fwd() { return { x: Math.sin(this.heading), z: Math.cos(this.heading) }; } };

// a friend driving a car-like vehicle right next to us
function rideTarget() {
  if (!remotes) return null;
  for (const r of remotes.list.values()) {
    if (!r.ready || !r.driving || !r.vehicle || r.vehicle.spec.twoWheel) continue;
    if (r.circles.some((c) => Math.hypot(c.x - player.pos.x, c.z - player.pos.z) - c.r < CONFIG.ride.reach)) return r;
  }
  return null;
}

const TRAIN_VIEW = { cam: { distance: 9, pivotHeight: 2.4 }, topSpeed: 6, size: { width: 1.8, length: 4.3, height: 2.9 } };
function syncRideView(r) {
  if (r.isTrain) {
    const p = train.cars[r.wagon].userData.pose;
    rideView.C = TRAIN_VIEW;
    rideView.pos.x = p.x; rideView.pos.z = p.z; rideView.y = p.y; rideView.heading = p.h; rideView.speed = train.speed;
    return;
  }
  const g = r.vehicle.group;
  rideView.C = r.vehicle.spec;
  rideView.pos.x = g.position.x; rideView.pos.z = g.position.z; rideView.y = g.position.y;
  rideView.heading = g.rotation.y;
  rideView.speed = r.circles[0] ? Math.hypot(r.circles[0].vx || 0, r.circles[0].vz || 0) : 0;
}

function startRide(r) {
  Sound.door();
  fade(() => {
    rideWith = r;
    syncRideView(r);
    if (r.isTrain) sitOnTrain(r.wagon); else player.object.visible = false;
    chasecam.reset(rideView, followcam.yaw);
    setState('riding');
    toast(r.isTrain ? '¡Paseo en trencito! Bajate cuando quieras' : `Vas con ${r.name}`);
    if (r.isTrain) goal('train');
    if (r.isTrain && wallet.once('train')) setTimeout(() => award(CONFIG.trencito.firstRide, '¡Primer paseo en trencito!'), 1200);
  });
}

// forced: the driver got out or left the room
function endRide(forced = false) {
  if (!forced && !rideWith?.isTrain && rideView.speed > CONFIG.ride.exitMaxSpeed) { toast('Esperá que frene'); return; }
  const C = rideView.C, f = rideView.fwd(), l = { x: f.z, z: -f.x };
  const spots = [[C.size.width / 2 + 0.7, 0], [-(C.size.width / 2 + 0.7), 0], [0, -C.size.length / 2 - 0.8], [0, C.size.length / 2 + 0.8]];
  let p = null;
  for (const [side, along] of spots) {
    const q = { x: rideView.pos.x + l.x * side + f.x * along, z: rideView.pos.z + l.z * side + f.z * along };
    if (!world_.blocked(q.x, q.z, CONFIG.player.radius)) { p = q; break; }
  }
  p = p || { x: rideView.pos.x + l.x * 2.5, z: rideView.pos.z + l.z * 2.5 };
  Sound.door();
  fade(() => {
    if (rideWith?.isTrain) standUpFromTrain();
    player.placeAt(p.x, p.z, rideView.heading);
    player.object.visible = true;
    followcam.yaw = chasecam.yaw + chasecam.offsetYaw;
    camera.fov = CONFIG.render.fov;
    camera.updateProjectionMatrix();
    rideWith = null;
    setState('onFoot');
    if (forced) toast('Fin del viaje');
  });
}

// sitting on a bench in a trencito wagon (the character rides inside the wagon's mesh)
function sitOnTrain(w) {
  const ch = player.character, T = CONFIG.trencito;
  train.cars[w].add(ch.group);
  ch.group.position.set(0, T.seatY - PERSON_HIP * ch.scale, 0.35);
  ch.group.rotation.set(0, 0, 0);
  ch.tumble.position.set(0, 0, 0); ch.tumble.rotation.set(0, 0, 0);
  ch.shadow.visible = false;
  ch.setPose(SIT_POSE);
  player.object.visible = true;
}
const SIT_POSE = { legL: -1.45, legR: -1.45, armL: -0.4, armR: -0.4 };
function standUpFromTrain() {
  const ch = player.character;
  scene.add(ch.group);
  ch.shadow.visible = true;
  ch.setPose(null);
}

// ---------------------------------------------------------------- Basílica lookout
function nearTowerDoor() {
  const d = spots?.basilica?.door;
  return !!d && Math.hypot(player.pos.x - d.x, player.pos.z - d.z) < CONFIG.tower.reach;
}

function enterTower() {
  fade(() => {
    player.object.visible = false;
    towercam.start(spots.basilica.top);
    setState('tower');
    if (spots.basilica) Sound.bells(spots.basilica.top.x, spots.basilica.top.z, 2);
    goal('tower');
    if (stickers) setTimeout(() => foundSticker(stickers.takeId('tower')), 3200);
    const tc = coins?.tower;
    if (tc?.on) { coins.takeCoin(tc); award(CONFIG.coins.towerValue, '¡Moneda de la torre!'); }
    if (wallet.once('tower')) setTimeout(() => award(CONFIG.rewards.firstTower, '¡Primera vez en la torre!'), 1500);
    toast(isPhone ? 'Arrastrá para mirar · joystick para el zoom' : 'Mirá con el mouse · W/S zoom · E bajar');
  });
}

function exitTower() {
  fade(() => {
    const d = spots.basilica.door, h = Math.atan2(d.out.x, d.out.z);
    player.placeAt(d.x, d.z, h);
    player.object.visible = true;
    followcam.yaw = h + Math.PI;
    camera.fov = CONFIG.render.fov;
    camera.updateProjectionMatrix();
    setState('onFoot');
  });
}

// ---------------------------------------------------------------- sounds
// browsers only start audio after a tap, click or key
for (const ev of ['pointerdown', 'touchstart', 'keydown']) addEventListener(ev, () => Sound.unlock(), { capture: true, passive: true });
const muteEl = document.getElementById('mute');
const showMute = () => { muteEl.innerHTML = Sound.muted ? '<b>🔇</b>Sin sonido' : '<b>🔊</b>Sonido'; };
muteEl.addEventListener('click', (e) => { e.stopPropagation(); Sound.setMuted(!Sound.muted); showMute(); });
showMute();
let stepCount = 0, wasJumping = false, clapCount = 0, bellT = 30, birdT = 4;

// per-frame sounds: engine, horns, sirens, footsteps, birds, bells
function updateSounds(dt, inp) {
  camera.getWorldDirection(_dir);
  Sound.listener(camera.position.x, camera.position.z, Math.atan2(-_dir.x, -_dir.z));
  const S = CONFIG.sound;
  const driving = state === 'driving' && vehicle && !switching;
  if (state === 'riding' && rideWith?.vehicle) Sound.engine('me', true, rideView.speed, 0.3, rideWith.vehicle.kind);
  else Sound.engine('me', driving, driving ? vehicle.speed : 0, driving && inp ? inp.throttle : 0, vehicle?.kind);
  Sound.horn('me-horn', driving && !!inp?.horn, vehicle?.kind);
  Sound.siren('me-siren', driving && (vehicle.kind === 'ambulance' || vehicle.kind === 'firetruck'));
  if (driving && inp?.flash) vehicle.lights.flash();
  // friends: horns and sirens
  const keep = new Set();
  if (remotes) for (const r of remotes.list.values()) {
    if (!r.ready || !r.vehicle) continue;
    if (r.newPhrase) Sound.chat();
    const mine = r.passenger && net && r.rideWith === net.you; // a friend got in with us
    if (mine && !r.wasMine) toast(`${r.name} se subió con vos`);
    r.wasMine = mine;
    const g = r.vehicle.group.position;
    Sound.horn(`r${r.id}`, !!r.horn, r.vehicle.kind, g.x, g.z);
    if (r.driving && (r.vehicle.kind === 'ambulance' || r.vehicle.kind === 'firetruck')) { Sound.siren(`rs${r.id}`, true, g.x, g.z); keep.add(`rs${r.id}`); }
  }
  // ambulances in traffic
  if (npcs) npcs.vehicles.forEach((v, i) => {
    if (v.active && v.kind === 'ambulance') { Sound.siren(`ns${i}`, true, v.x, v.z); keep.add(`ns${i}`); }
  });
  Sound.prune('rs', keep); Sound.prune('ns', keep);
  if (!player) return;
  // footsteps (one per half stride), jump and landing
  if (state === 'onFoot' && !player.knocked) {
    const n = Math.floor(player.character.phase / Math.PI);
    if (n !== stepCount && !player.jumping) Sound.step(Math.hypot(player.vel.x, player.vel.z) > CONFIG.player.walkSpeed + 1);
    stepCount = n;
    if (player.jumping && !wasJumping) Sound.jump();
    if (!player.jumping && wasJumping) Sound.land();
    wasJumping = player.jumping;
    const e = player.emote;
    if (e?.name === 'clap') { const c = Math.floor(e.t * 14 / (Math.PI * 2) + 0.25); if (c !== clapCount) Sound.clap(); clapCount = c; }
  }
  // birds while walking or up the tower, church bells now and then
  birdT -= dt;
  if (birdT <= 0) { birdT = S.birdEvery[0] + Math.random() * (S.birdEvery[1] - S.birdEvery[0]); if (state !== 'driving') Sound.chirp(); }
  bellT -= dt;
  if (bellT <= 0 && spots?.basilica) { bellT = S.bellEvery; Sound.bells(spots.basilica.top.x, spots.basilica.top.z, 3); }
}

// ---------------------------------------------------------------- coins, rewards, shop (personal, saved on this device)
const wallet = new Wallet();
let coins = null;
const coinsEl = document.getElementById('coins');
if (params.has('debug')) document.body.classList.add('debug'); // HUD moves below the debug overlay
let dayNight = null;
let team = null;
const teamEl = document.getElementById('teambar');
let teamPins = [];
function updateTeam(dt) {
  teamPins = [];
  if (!team || !player || state === 'fly') { document.body.classList.remove('team-on'); return; }
  const me = mePos();
  const others = remotes ? [...remotes.list.values()].filter((r) => r.ready && r.team).map((r) => ({ name: r.name, ...r.team })) : [];
  const res = team.update(dt, { x: me.x, z: me.z, onTrain: state === 'riding' && !!rideWith?.isTrain }, others);
  teamEl.textContent = res.banner;
  document.body.classList.add('team-on');
  teamPins = res.pins;
  if (res.done) { award(CONFIG.team.reward, '👥 ¡Desafío del grupo cumplido!'); coinBurst.fire(me.x, player.y + 2, me.z); }
}

let dogs = null, mancha = null, stickers = null, ramps = null, skidT = 0;
const smoke = new Smoke();
scene.add(smoke.mesh);

// jumps, landings and tire smoke for the vehicle you drive
function updateStunts(dt) {
  smoke.update(dt);
  if (state !== 'driving' || !vehicle) return;
  const R = CONFIG.ramps, v = vehicle, f = v.fwd(), l = v.left();
  const rear = (s) => ({ x: v.pos.x - f.x * v.C.size.length * 0.38 + l.x * s * v.C.size.width * 0.4, z: v.pos.z - f.z * v.C.size.length * 0.38 + l.z * s * v.C.size.width * 0.4 });
  if (v.slip > R.smoke.skidSlip && Math.abs(v.speed) > 3 && !(v.air > 0)) {
    skidT -= dt;
    if (skidT <= 0) {
      skidT = 0.05;
      for (const s of v.twoWheel ? [0] : [-1, 1]) { const p = rear(s); smoke.emit(p.x, v.y + 0.3, p.z, 1, 0.8, 0.3); }
      if (Math.random() < 0.35) Sound.skid();
    }
  }
  const L = v.landed;
  if (!L) return;
  smoke.emit(v.pos.x, v.y + 0.3, v.pos.z, 8, 1.2, v.C.size.length * 0.6);
  Sound.thud();
  chasecam.shake = Math.min(1, R.shake * (0.6 + L.t));
  if (L.roof) { Sound.boing(); trickPop('¡Uy! Patas para arriba'); return; }
  if (L.t < R.minAir) return;
  // tricks: names, a multiplier for mixing them, and double for a perfect landing
  const K = CONFIG.tricks.car, kinds = [];
  if (L.spins) kinds.push(['spin', L.spins]);
  if (L.flips) kinds.push([L.front ? 'flip' : 'back', L.flips]);
  if (L.rolls) kinds.push(['roll', L.rolls]);
  let coins = Math.round(L.t * R.coinsPerSecond) + L.spins * R.spinCoins + L.flips * K.coins.flip + L.rolls * K.coins.roll;
  coins *= Math.max(1, kinds.length);
  if (L.perfect && kinds.length) coins *= K.perfect;
  const name = kinds.length >= 3 ? K.names.three : kinds.length === 2 ? K.names.two
    : kinds.length ? `${kinds[0][1] > 1 ? `${kinds[0][1]}× ` : ''}${K.names[kinds[0][0]]}` : `¡Salto de ${L.t.toFixed(1)} s!`;
  trickPop(`${name}${L.perfect && kinds.length ? ' ¡Aterrizaje perfecto!' : ''}`, coins);
  award(coins);
  Sound.reward();
  goal('stunt');
  if (L.spins) goal('spin');
}

// ---------------------------------------------------------------- tricks and secrets (never advertised: players find them)
const trickEl = document.getElementById('trick');
let trickTimer = 0, trickPaidAt = -1e9;
function trickPop(text, coins = 0) {
  trickEl.textContent = '';
  trickEl.append(text);
  if (coins) { const c = document.createElement('b'); c.innerHTML = ` +${coins} <i class="coin"></i>`; trickEl.appendChild(c); }
  trickEl.classList.remove('show');
  void trickEl.offsetWidth; // restart the animation
  trickEl.classList.add('show');
  clearTimeout(trickTimer);
  trickTimer = setTimeout(() => trickEl.classList.remove('show'), CONFIG.tricks.popMs);
}
function foundSecret(key, text) {
  Sound.secret();
  trickPop(text);
  if (wallet.once(`secret:${key}`)) setTimeout(() => award(CONFIG.tricks.secretReward, '🤫 ¡Descubriste un secreto!'), 1200);
}
const moonSeq = new Sequence(['u', 'u', 'd', 'd', 'j']), stick = new StickTaps();
let statueTaps = [], statuePos = null, hornWas = false, honks = [], turboArmed = 0, gasWas = false, giantStep = 0, scareT = 0;

// on foot, before the player moves: up, up, down, down, jump = moon jump
function secretInputs(inp) {
  const now = performance.now() / 1000;
  const s = stick.read(inp.forward);
  if (s) moonSeq.push(s, now);
  if (inp.jump && moonSeq.push('j', now) && !player.knocked && !player.moon) {
    inp.jump = false;
    if (player.startMoon()) foundSecret('moon', '🚀 ¡SALTO LUNAR!');
  }
}

// on foot, after the player moves: sounds and coins for tricks; the giant
function updateTricks(dt) {
  const E = player.events, T = CONFIG.tricks;
  if (E.trick) Sound.whoosh();
  const L = E.landed;
  if (L && !L.clean) { Sound.boing(); trickPop('¡Uy!'); }
  else if (L && L.tricks.length) {
    const now = performance.now() / 1000, names = L.tricks.map((k) => T.names[k]);
    let coins = 0;
    if (now - trickPaidAt > T.payGap) { // (no coin farming on the spot)
      coins = L.tricks.reduce((n, k) => n + T.coins[k], 0) + (L.tricks.length - 1) * T.comboBonus;
      trickPaidAt = now;
    }
    trickPop(L.tricks.length > 1 ? `¡Combo! ${names.join(' + ')}` : names[0], coins);
    if (coins) { award(coins); Sound.reward(); }
  }
  const G = T.giant;
  const zoom = Math.max(1 + (player.size - 1) * (G.camera - 1) / (G.scale - 1), player.moon?.phase === 'chute' ? T.moon.camera : 1);
  followcam.zoom += (zoom - followcam.zoom) * (1 - Math.exp(-3 * dt));
  if (player.giant) {
    scareT -= dt;
    if (scareT <= 0) { scareT = 0.5; npcs?.scare(player.pos.x, player.pos.z, G.scareRadius * player.size / G.scale); }
    giantStep -= dt;
    if (giantStep <= 0 && Math.hypot(player.vel.x, player.vel.z) > 0.5 && !player.jumping) { giantStep = G.stepEvery; Sound.thud(); }
  }
}

// tap (or click) the Belgrano statue 5 times = giant
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!player || state !== 'onFoot' || !statuePos) return;
  const G = CONFIG.tricks.giant, locked = document.pointerLockElement === renderer.domElement;
  _ndc.set(locked ? 0 : (e.clientX / innerWidth) * 2 - 1, locked ? 0 : -(e.clientY / innerHeight) * 2 + 1);
  _ray.setFromCamera(_ndc, camera);
  const along = _v3.copy(statuePos).sub(_ray.ray.origin).dot(_ray.ray.direction);
  if (along < 0 || along > G.tapRange || _ray.ray.distanceToPoint(statuePos) > G.tapRadius) return;
  const now = performance.now() / 1000;
  statueTaps = statueTaps.filter((t) => now - t < CONFIG.tricks.sequenceWindow);
  statueTaps.push(now);
  Sound.pop();
  if (statueTaps.length >= G.taps) { statueTaps = []; player.startGiant(); foundSecret('giant', '🗿 ¡GIGANTE!'); }
});
const _ndc = new THREE.Vector2(), _ray = new THREE.Raycaster(), _v3 = new THREE.Vector3();

// driving: 3 quick honks, then gas = turbo
function turboInput(inp) {
  const T = CONFIG.tricks.turbo, now = performance.now() / 1000;
  if (inp.horn && !hornWas) {
    honks = honks.filter((t) => now - t < T.window);
    honks.push(now);
    if (honks.length >= T.honks) { honks = []; turboArmed = now + T.arm; }
  }
  hornWas = inp.horn;
  const gas = inp.throttle > 0;
  if (gas && !gasWas && now < turboArmed && vehicle.air <= 0) {
    turboArmed = 0;
    vehicle.turbo = T.time;
    Sound.turbo();
    foundSecret('turbo', '🔥 ¡TURBO!');
  }
  gasWas = gas;
}
const albumEl = document.getElementById('album');
albumEl.querySelector('.a-close').addEventListener('click', (e) => { e.stopPropagation(); document.body.classList.remove('album-open'); });

function foundSticker(s) {
  if (!s) return;
  award(CONFIG.stickers.reward, `¡Figurita: ${s.name}! (${stickers.count}/${stickers.items.length})`);
  goal('sticker');
  if (stickers.count === stickers.items.length && wallet.once('album')) setTimeout(() => award(CONFIG.stickers.albumReward, '¡Álbum completo!'), 1800);
}

function updateStickers(dt, inp) {
  if (!stickers || !player) return;
  if (inp?.album) {
    const open = !document.body.classList.contains('album-open');
    document.body.classList.toggle('album-open', open);
    if (open) document.exitPointerLock?.();
  }
  if (state === 'tower') return;
  for (const s of stickers.update(dt, meCircles(), mePos())) foundSticker(s);
}
const tagEl = document.getElementById('tagbar');

function updateDogsAndTag(dt, inp) {
  if (!player) return;
  const onFoot = state === 'onFoot';
  if (dogs) {
    if (inp?.whistle && onFoot) {
      Sound.whistle();
      const r = dogs.whistle(player.pos.x, player.pos.z);
      if (r?.come) { goal('dog'); toast('¡Vení, perrito!'); if (wallet.once('dog')) setTimeout(() => award(CONFIG.dogs.firstFriend, '¡Tenés un amigo!'), 1500); }
      else if (r?.stay) toast('¡Quieto!');
      else toast('No hay perros cerca');
    }
    const at = mePos();
    const barked = dogs.update(dt, { x: at.x, z: at.z, heading: onFoot ? player.heading : vehicle?.heading || 0, onFoot });
    if (barked) Sound.bark(barked.pos.x, barked.pos.z);
  }
  if (!mancha) return;
  const others = remotes ? [...remotes.list.values()].filter((r) => r.ready).map((r) => {
    const g = r.character.group.position;
    return { id: r.id, name: r.name, x: g.x, z: g.z, onFoot: !r.driving && !r.passenger, mancha: r.mancha | 0, tagged: r.mTagged, seq: r.mSeq };
  }) : [];
  if (inp?.tag) toast(mancha.toggle(others) ? (mancha.it ? '¡Mancha! Tenés que tocar a alguien' : '¡Jugás a la mancha!') : 'Saliste de la mancha');
  const res = mancha.update(dt, { x: player.pos.x, z: player.pos.z, onFoot }, net ? net.you : 0, others);
  if (res.event === 'gotIt') { toast(`¡${res.name} te pasó la mancha!`); Sound.clap(); }
  if (res.event === 'passed') { toast(`¡Le pasaste la mancha a ${res.name}!`); Sound.clap(); }
  tagEl.textContent = res.banner;
  document.body.classList.toggle('tag-on', !!res.banner);
  document.body.classList.toggle('tag-playing', mancha.playing);
  mancha.myRing.visible = mancha.playing && mancha.it && onFoot;
  mancha.myRing.position.set(player.pos.x, player.y + 0.05, player.pos.z);
  if (remotes) for (const r of remotes.list.values()) {
    if (!r.manchaRing) { r.manchaRing = mancha.ring(); scene.add(r.manchaRing); }
    const g = r.character.group.position;
    r.manchaRing.visible = r.mancha === 2 && r.character.group.visible;
    r.manchaRing.position.set(g.x, g.y + 0.05, g.z);
  }
}

let train = null, stationTruck = null, fires = null, spraying = false, sprayT = 0;
const water = new WaterSpray(), friendWater = new WaterSpray();
scene.add(water.mesh, friendWater.mesh);

// moving things that aren't traffic: friends and the trencito
function movers() {
  const out = remotes ? remotes.circles() : [];
  if (train) out.push(...train.circles);
  if (dogs) out.push(...dogs.circles);
  return out;
}

// fire truck: spray water (F / 💧), put out fires, soak people; the station's truck goes back when left
function updateFireTruck(dt, inp) {
  const S = CONFIG.fireStation, W = S.water;
  spraying = state === 'driving' && vehicle?.kind === 'firetruck' && !!inp?.spray && !switching;
  document.body.classList.toggle('firetruck', state === 'driving' && vehicle?.kind === 'firetruck');
  if (spraying) {
    const n = nozzle(vehicle);
    water.emit(dt, n.from, n.dx, n.dz);
    sprayT -= dt;
    if (sprayT <= 0) { sprayT = 0.25; Sound.spray(0.3); npcs?.soak(n.from.x, n.from.z, n.dx, n.dz, W.reach, W.coneDeg); }
    team?.hose(dt, n.from, n.dx, n.dz);
    const hit = fires?.hose(dt, n.from, n.dx, n.dz);
    if (hit === 'out') { award(S.fire.reward, '¡Apagaste el incendio!'); goal('fire'); }
  }
  water.update(dt);
  // friends spraying
  if (remotes) for (const r of remotes.list.values()) {
    if (!r.spraying || r.vehicle?.kind !== 'firetruck') continue;
    const g = r.vehicle.group, h = g.rotation.y;
    const n = nozzle({ pos: g.position, y: g.position.y, fwd: () => ({ x: Math.sin(h), z: Math.cos(h) }) });
    friendWater.emit(dt, n.from, n.dx, n.dz);
  }
  friendWater.update(dt);
  // fires around town
  if (fires && player) {
    const st = spots.fireStation.door, me = mePos();
    const allowed = vehicle?.kind === 'firetruck' || Math.hypot(me.x - st.x, me.z - st.z) < S.fire.nearStation;
    const ev = fires.update(dt, me, allowed);
    if (ev === 'start') { toast(vehicle?.kind === 'firetruck' ? '🔥 ¡Incendio! Seguí el 🔥 en el mapa' : '🔥 ¡Incendio! Subí a la autobomba'); Sound.bells(fires.fire.x, fires.fire.z, 1); }
    if (ev === 'gone') toast('El incendio se apagó solo');
  }
  // the station's truck goes back home when it's been left somewhere for a while (and nobody's looking)
  if (stationTruck && stationTruck !== vehicle) {
    const sp = spots.fireStation.truckSpot();
    const away = Math.hypot(stationTruck.pos.x - sp.x, stationTruck.pos.z - sp.z) > 12;
    stationTruck.awayT = away ? (stationTruck.awayT || 0) + dt : 0;
    if (stationTruck.awayT > S.returnAfter && !(npcs && npcs.visible(stationTruck.pos.x, stationTruck.pos.z, 6))) {
      stationTruck.awayT = 0;
      stationTruck.pos.x = sp.x; stationTruck.pos.z = sp.z; stationTruck.heading = sp.heading;
      stationTruck.vel.x = stationTruck.vel.z = 0; stationTruck.speed = 0;
      stationTruck.sync(0);
    }
  }
}
let minimap = null, missions = null, missionPins = [], races = null, rush = null;
const rushEl = document.getElementById('rush');

// where you are and what touches coins, in any state
function mePos() { return state === 'driving' && vehicle ? vehicle.pos : state === 'riding' ? rideView.pos : player.pos; }
function meCircles() {
  if (state === 'driving' && vehicle) return vehicle.circles();
  if (state === 'riding') return rideWith?.circles || [];
  if (state === 'onFoot') return [{ x: player.pos.x, z: player.pos.z, r: CONFIG.coins.reach }];
  return [];
}

function updateRaces(dt) {
  if (!player || switching || (state !== 'onFoot' && state !== 'driving' && state !== 'riding')) return;
  races?.update(dt, mePos(), !!missions?.active);
  if (remotes) for (const r of remotes.list.values()) if (r.newFinish) races?.friendFinished(r.name, r.newFinish.race, r.newFinish.time);
  if (!rush) return;
  const others = remotes ? [...remotes.list.values()].filter((r) => r.ready && r.rush).map((r) => ({ name: r.name, round: r.rush.round, mask: r.rush.mask })) : [];
  const res = rush.update(dt, meCircles(), others);
  if (res.took) {
    award(res.took * CONFIG.rush.value);
    Sound.coin();
    const p = mePos();
    coinBurst.fire(p.x, (state === 'driving' ? vehicle.y : player.y) + 1, p.z);
  }
  if (res.winner) {
    if (res.winner.name === 'vos') award(CONFIG.rush.winReward, '¡Ganaste la carrera de monedas!');
    else toast(`¡${res.winner.name} ganó la carrera de monedas!`);
  }
  rushEl.textContent = res.banner;
}
const _dir = new THREE.Vector3();
function firePins() {
  const out = [];
  if (spots?.fireStation) { const d = spots.fireStation.door; out.push({ x: d.x, z: d.z, icon: '🚒', edge: !!fires?.fire }); }
  if (fires?.fire) out.push({ x: fires.fire.x, z: fires.fire.z, icon: '🔥', edge: true });
  if (train) { const p = train.cars[0].position; out.push({ x: p.x, z: p.z, icon: '🚂', edge: false }); }
  if (ramps) for (const r of ramps.list) if (!r.mega) out.push({ x: r.x, z: r.z, icon: '🔶', edge: false });
  return out;
}
function updateMiniMap(dt) {
  if (!minimap || !player) return;
  const at = state === 'driving' && vehicle ? vehicle.pos : state === 'riding' ? rideView.pos : player.pos;
  camera.getWorldDirection(_dir);
  const friends = [];
  if (remotes) for (const r of remotes.list.values()) {
    if (!r.ready) continue;
    const g = r.character.group.visible && r.character.group.parent === r.group ? r.character.group.position : r.vehicle.group.position;
    friends.push({ x: g.x, z: g.z });
  }
  minimap.update(dt, at, Math.atan2(-_dir.x, -_dir.z), coins, friends, [...missionPins, ...(races ? races.pins() : []), ...firePins(), ...teamPins]);
}
const coinBurst = new Burst(CONFIG.coins.burstColor);
scene.add(coinBurst.mesh);
function showCoins(delta = 0) {
  if (delta < 0) { Sound.buy(); goal('buy'); }
  coinsEl.querySelector('span').textContent = wallet.coins;
  if (delta > 0) { coinsEl.classList.remove('pop'); void coinsEl.offsetWidth; coinsEl.classList.add('pop'); }
}
wallet.onChange = showCoins;
showCoins();

// goal board and first-time tour
const goals = new Goals(wallet, { award: (n, text) => award(n, text), sound: Sound });
const goal = (name, data) => goals.event(name, data);
const tour = new Tour(isPhone);
document.querySelector('#goals .g-close').addEventListener('click', (e) => { e.stopPropagation(); document.body.classList.remove('goals-open'); });
function updateGoalsUi(inp) {
  coinsEl.parentElement && document.documentElement.style.setProperty('--coins-w', `${coinsEl.offsetWidth + 8}px`);
  if (!inp) return;
  if (inp.goals) {
    const open = !document.body.classList.contains('goals-open');
    document.body.classList.toggle('goals-open', open);
    if (open) document.exitPointerLock?.();
  }
  if (inp.help) tour.start();
}

function award(n, text = '') {
  wallet.add(n);
  if (text) Sound.reward();
  if (text) toast(`${text} +${n} ${n === 1 ? 'moneda' : 'monedas'}`);
}

function collectCoins(circles) {
  if (!coins) return;
  for (const c of coins.collect(circles)) {
    award(CONFIG.coins.value);
    coinBurst.fire(c.x, c.y, c.z);
    Sound.coin();
    goal('coin');
    team?.add('coin');
  }
}

// paint booth: stop inside driving to pick a color; walk in to buy and wear hats
shop = new Shop(wallet, {
  toast,
  paint: (hex) => { if (vehicle && spots?.paintShop && !spots.paintShop.job) { spots.paintShop.start(vehicle, hex); Sound.spray(CONFIG.paintShop.duration); } },
  hat: (n) => player.character.setHat(n),
  extra: (n) => player.character.setExtra(n),
  mods: (bits) => applyCarMods(car.model, bits),
});
let paintDone = false, paintWarned = false;

function updatePaintShop(dt, inp) {
  const booth = spots?.paintShop;
  if (!booth) return;
  const job = booth.job;
  if (job) {
    if (booth.update(dt)) {
      paintDone = true;
      toast('¡Quedó como nuevo!');
      if (job.car === car) { // your own car keeps the color next time
        if (CONFIG.avatar.carColors.includes(car.paint)) { rememberCarColor(car.paint); wallet.carPaint = null; }
        else wallet.carPaint = { hex: car.paint, base: loadSaved().look.car };
        wallet.save();
      }
      if (wallet.once(`paint:${job.paint}`)) award(CONFIG.rewards.newPaint, '¡Color nuevo!');
      goal('paint');
    }
    return;
  }
  const inside = booth.inside(vehicle.pos.x, vehicle.pos.z);
  if (!inside) { paintDone = false; paintWarned = false; shop.showPaint(false); return; }
  const slow = Math.abs(vehicle.speed) < CONFIG.paintShop.maxSpeed;
  if (!paintDone && !slow && !paintWarned) { paintWarned = true; toast('Taller de pintura: frená para elegir color'); }
  shop.showPaint(!paintDone && slow, vehicle.paint, vehicle === car);
  const hex = CONFIG.avatar.carColors[inp.pick];
  if (shop.paintOpen && hex && !chatOpen) shop.pickPaint(hex, 0); // number keys on a keyboard
}

// ---------------------------------------------------------------- boot: lobby (city loads meanwhile), then the game
let net = null, remotes = null, sendTimer = 0;
let world_ = null, cityData = null, spots = null, towercam = null;
const roomEl = document.getElementById('room');
const enterEl = document.getElementById('enter');

async function boot() {
  const cityLoad = loadCity();
  // debug shortcuts skip the lobby and use the saved look
  const skipLobby = params.has('debug') && (params.has('fly') || params.has('drive') || params.has('nolobby'));
  const choice = skipLobby ? { ...loadSaved(), net: null } : await new Lobby().show();
  const { group, city, world, spots: sp, lamps } = await cityLoad;
  dayNight = new DayNight(scene, { sun, hemi, sky }, lamps);
  spots = sp;
  scene.add(group);
  if (state === 'fly') {
    flycam = new FlyCam(camera, city.meta.box);
    if (!params.has('nonpc')) { npcs = new Npcs(city, world); scene.add(npcs.group); }
  } else {
    net = choice.net;
    const slot = net ? net.you : 0;
    const S0 = CONFIG.player.spawn, sp = CONFIG.net.playerSpacing;
    const S = { x: S0.x + (slot % 4) * sp, z: S0.z + Math.floor(slot / 4) * sp };
    const target = city.landmarks.basilica?.center || [0, 1];
    const facing = Math.atan2(target[0] - S.x, target[1] - S.z);
    player = new Player(world, S, facing, choice.look);
    scene.add(player.object);
    followcam = new FollowCam(camera, world, facing + Math.PI);
    world_ = world; cityData = city;
    if (city.landmarks?.monument) { // (secret: tap the statue)
      const m = city.landmarks.monument.pos, h = monumentFootprint(m, 0).height;
      statuePos = new THREE.Vector3(m[0], world.groundAt(m[0], m[1], CONFIG.ground.layers.road) + h * 0.7, m[1]);
    }
    const special = wallet.carPaint && wallet.carPaint.base === choice.look.car ? wallet.carPaint.hex : null;
    car = new Car(world, city, { paint: special || resolveLook(choice.look).car, slot });
    player.character.setHat(wallet.hat);
    player.character.setExtra(wallet.extra);
    applyCarMods(car.model, wallet.modsOn);
    coins = new Coins(city, world, spots?.basilica?.top || null, wallet);
    scene.add(coins.mesh);
    minimap = new MiniMap(city, spots);
    missions = new Missions(city, spots, npcs, {
      award, toast, sound: Sound, completed: () => goal('mission'),
      playerPos: () => player.pos,
      carry: (box, on) => { if (on) player.character.rig.add(box); else player.character.rig.remove(box); },
      dropOff: (colors) => { // the passenger gets out on the vehicle's right side
        const v = vehicle || car, l = v.left();
        npcs?.dropOff(v.pos.x - l.x * (v.C.size.width / 2 + 0.6), v.pos.z - l.z * (v.C.size.width / 2 + 0.6), colors);
      },
    });
    scene.add(missions.group);
    races = new Races(city, world, { award, toast, sound: Sound, wallet, completed: () => goal('race') });
    scene.add(races.group);
    if (spots?.fireStation) {
      const sp = spots.fireStation.truckSpot();
      stationTruck = new Car(world, city, { kind: 'firetruck', paint: CONFIG.npc.kinds.firetruck.colors[0], at: { ...sp, speed: 0 } });
      stationTruck.station = true; // never trimmed away; drives back home when left
      scene.add(stationTruck.object);
      fleet.push(stationTruck);
      fires = new Fires(city);
      scene.add(fires.group);
    }
    const lap = races.list.find((r) => r.id === 'plaza');
    if (lap && spots?.basilica) { train = new Trencito([lap.start, ...lap.cps], spots.basilica.door, world); scene.add(train.group); }
    ramps = new Ramps(city, world);
    scene.add(ramps.group);
    for (const v of fleet) v.ramps = ramps;
    car.ramps = ramps;
    stickers = new Stickers(world, stickerPlaces(city, world, spots, train), wallet);
    scene.add(stickers.group);
    scene.add(car.object);
    fleet = [car, ...fleet.filter((v) => v.station)]; // your car, plus the fire station's truck
    chasecam = new ChaseCam(camera, world);
    towercam = new TowerCam(camera);
    if (!params.has('nonpc')) { // ?nonpc: no traffic or people (performance comparison)
      npcs = new Npcs(city, world);
      npcs.onHit = (x, z) => Sound.bonk(x, z);
      const QL = CONFIG.quality.levels[quality.level];
      npcs.setLimits(QL.people, QL.traffic);
      if (missions) missions.npcs = npcs;
      dogs = new Dogs(city, world);
      scene.add(dogs.group);
      scene.add(npcs.group);
    }
    if (net) startMultiplayer();
    if (params.has('debug') && params.has('drive')) { // debug: start in the car
      player.object.visible = false;
      vehicle = car;
      chasecam.reset(car);
      setState('driving');
    }
  }
  document.getElementById('loading').remove();
  // first time: a short tour of the screen
  if (player && !wallet.done.has('tour')) { tour.onDone = () => wallet.once('tour'); setTimeout(() => tour.start(), 800); }
}

boot().catch((err) => {
  document.getElementById('loading').textContent = `Error: ${err.message}`;
  console.error(err);
});

function startMultiplayer() {
  remotes = new Remotes(scene);
  for (const p of net.players.values()) { remotes.add(p); checkFriendVersion(p); }
  net.on('join', (p) => { remotes.add(p); toast(`${p.name} se unió`); checkFriendVersion(p); updateRoom(); })
    .on('leave', (p) => { remotes.remove(p.id); toast(`${p.name} se fue`); updateRoom(); })
    .on('state', (id, d) => remotes.push(id, d))
    .on('closed', () => {
      if (!net) return;
      toast('La sala se cerró');
      remotes.clear();
      net.close();
      net = null;
      if (rush) { scene.remove(rush.mesh); rush = null; }
      if (team) { scene.remove(team.group); team = null; document.body.classList.remove('team-on'); }
      if (mancha) { scene.remove(mancha.myRing); mancha = null; document.body.classList.remove('tag-on', 'tag-playing'); }
      document.body.classList.remove('multi');
    });
  document.body.classList.add('multi');
  updateRoom();
  rush = new CoinRush(world_, net.code);
  scene.add(rush.mesh);
  team = new TeamChallenge(cityData, world_, net.code);
  scene.add(team.group);
  mancha = new Mancha();
  scene.add(mancha.myRing);
  // tap the badge: share the room link
  roomEl.addEventListener('click', async () => {
    if (!net) return;
    const url = `${location.origin}${location.pathname}?sala=${net.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Luján', text: `Sumate a mi sala: ${net.code}`, url });
      else { await navigator.clipboard.writeText(url); toast('Link copiado'); }
    } catch { /* share sheet closed */ }
  });
  addEventListener('pagehide', () => net?.close());
}

// a moving vehicle (traffic or another player's car) touching us sends us flying
function hitByVehicle(circles) {
  const r = CONFIG.player.radius;
  for (const c of circles) {
    if (!c.vx && !c.vz) continue;
    const dx = player.pos.x - c.x, dz = player.pos.z - c.z;
    if (dx * dx + dz * dz < (r + c.r + 0.05) ** 2 && player.hit(c.vx, c.vz, dx, dz)) { Sound.bonk(); return; }
  }
}

if (params.has('debug')) window.game = { team: () => team, quality: () => quality, goals, tour, stickers: () => stickers, dogs: () => dogs, mancha: () => mancha, train: () => train, fires: () => fires, truck: () => stationTruck, races: () => races, rush: () => rush, missions: () => missions, wallet, coins: () => coins, shop, net: () => net, remotes: () => remotes, player: () => player, car: () => car, vehicle: () => vehicle, fleet: () => fleet, npcs: () => npcs, spots: () => spots, state: () => state, camera, statue: () => statuePos, tower: () => (nearTowerDoor() ? (enterTower(), true) : false), enter: () => { const t = enterTarget(); if (t) enterVehicle(t); return !!t; } }; // console inspection

function updateRoom() {
  if (!net) return;
  const n = net.count;
  roomEl.textContent = `Sala ${net.code} · ${n} ${n === 1 ? 'jugador' : 'jugadores'}${navigator.share || navigator.clipboard ? ' · compartir' : ''}`;
}

// our state for the others, CONFIG.net.sendHz times a second
function sendState(dt) {
  if (!net) return;
  sendTimer += dt;
  if (sendTimer < 1 / CONFIG.net.sendHz) return;
  sendTimer = 0;
  const r = (v) => Math.round(v * 100) / 100;
  const p = player, c = vehicle || car;
  // on the tower the others see you standing up there, facing where you look
  const top = state === 'tower' ? spots.basilica.top : null;
  const me = top ? [top.x, top.y - CONFIG.tower.eye, top.z, towercam.heading, 0]
    : state === 'riding' && rideWith?.isTrain ? [rideView.pos.x, rideView.y + CONFIG.trencito.seatY - PERSON_HIP * p.character.scale, rideView.pos.z, rideView.heading, 0]
    : state === 'riding' ? [rideView.pos.x, rideView.y, rideView.pos.z, rideView.heading, 0]
    : [p.pos.x, p.y + p.air, p.pos.z, p.heading, Math.hypot(p.vel.x, p.vel.z)];
  net.sendState([
    state === 'driving' ? 1 : state === 'riding' ? 2 : 0,
    ...me.map(r),
    r(c.pos.x), r(c.y + c.lift), r(c.pos.z), r(c.heading), r(c.pitch), r(c.roll), r(c.steer), r(c.speed),
    r(p.tilt), r(p.lift), // tumbling after being hit by a car
    VEHICLE_KINDS.indexOf(c.kind), paintIndex(c.paint), // what that vehicle is
    p.emote && state === 'onFoot' ? CONFIG.emotes.list.indexOf(p.emote.name) + 1 : 0, p.emote ? r(p.emote.t) : 0,
    wallet.hat, // hat (0 = none)
    (state === 'driving' && lastInp?.horn ? 1 : 0) | (vehicle?.lights.flashT > 0 ? 2 : 0) | (spraying ? 4 : 0), // horn, flash, water
    saying + 1, // quick-chat bubble (0 = none)
    state === 'riding' && rideWith ? (rideWith.isTrain ? 100 : rideWith.id + 1) : 0, // whose vehicle we're in (100: the trencito)
    races?.active ? races.list.indexOf(races.active.race) + 1 : 0, // racing
    races?.last ? races.last.race + 1 : 0, races?.last ? Math.min(5000, Math.round(races.last.time * 10)) : 0, (races?.finishes || 0) % 1000,
    ...(rush ? rush.stateBits() : [0, 0, 0, 0, 0]), // coin race: round and coins taken
    ...(mancha ? mancha.stateBits() : [0, 0, 0]), // mancha: playing/it, last tagged, tag counter
    wallet.extra, wallet.modsOn, // accessory, your car's extras
    ...(team ? team.stateBits() : [0, 0, 0]), // team challenge: round, my part, flag
    state === 'onFoot' ? r(p.flip) : 0, state === 'onFoot' ? r(p.twirl) : 0, // flips and twirls in the air
    r(c.flipP), r(c.flipR), // the vehicle's flips and barrel rolls
    (state === 'onFoot' && p.giant ? 1 : 0) | (state === 'onFoot' && p.moon?.phase === 'chute' ? 2 : 0) | (c.turbo > 0 ? 4 : 0), // secrets
  ]);
}

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------------------------------------------------------------- speed mode and new-version check
const basePixelRatio = renderer.getPixelRatio();
const quality = new Quality((level) => {
  const L = CONFIG.quality.levels[level];
  renderer.setPixelRatio(basePixelRatio * L.pixels);
  renderer.setSize(innerWidth, innerHeight);
  camera.far = L.far; camera.updateProjectionMatrix();
  scene.fog.density = L.fog;
  npcs?.setLimits(L.people, L.traffic);
});
let lastReal = performance.now();
function updateQuality() {
  const now = performance.now(), real = (now - lastReal) / 1000;
  lastReal = now;
  if (state === 'fly') return;
  if (quality.update(real)) toast('Bajé un poco los detalles para que ande más rápido');
}

// version.json says which version is on the web; if it's newer than this one, offer to reload
const updateEl = document.getElementById('update');
updateEl.addEventListener('click', (e) => { e.stopPropagation(); location.reload(); });
async function checkVersion() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    const v = (await r.json()).version;
    if (newerVersion(v, CONFIG.version)) { updateEl.textContent = `Hay una versión nueva (v${v}) · tocá para actualizar`; document.body.classList.add('has-update'); }
  } catch { /* offline: fine */ }
}
checkVersion();
setInterval(checkVersion, CONFIG.update.checkEveryS * 1000);

// friends on another version of the game
function checkFriendVersion(p) {
  if (!p.app) toast(`${p.name} tiene una versión vieja del juego: que recargue la página`);
  else if (newerVersion(p.app, CONFIG.version)) toast('Tu amigo tiene una versión más nueva: tocá el aviso de abajo para actualizar'), checkVersion();
  else if (newerVersion(CONFIG.version, p.app)) toast(`${p.name} tiene una versión vieja (v${p.app}): que recargue la página`);
}

const clock = new THREE.Clock();
let lastInp = null; // this frame's input (driving), for the horn and engine sounds
let frameInp = null; // this frame's input in any state (quick chat)
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  lastInp = null;
  frameInp = null;
  if (flycam) {
    const F = CONFIG.flyCam;
    flycam.update(dt, input.read({ mouse: F.mouseSensitivity, touch: F.touchLookSensitivity }));
    npcs?.update(dt, { focus: camera.position, camera, car: null, player: null });
  } else if (player && state === 'onFoot') {
    const F = CONFIG.followCam;
    const inp = frameInp = input.read({ mouse: F.mouseSensitivity, touch: F.touchSensitivity });
    remotes?.update(dt);
    const humans = movers();
    npcs?.update(dt, { focus: player.pos, camera, fleet, player, others: humans });
    const others = npcs ? npcs.circlesNear(player.pos.x, player.pos.z, 6) : [];
    if (!player.knocked) hitByVehicle([...others, ...humans]);
    if (!switching) secretInputs(inp);
    player.update(dt, inp, followcam.yaw, [...fleetCircles(null), ...others, ...humans]);
    updateTricks(dt);
    if (player.jumping || player.events.trick) inp.interact = false; // E in the air is a flip, not "get in"
    for (const v of fleet) v.update(dt, null);
    const target = player.knocked ? null : enterTarget();
    const door = !target && !player.knocked && nearTowerDoor();
    const pal = !target && !door ? friendForFive() : null; // one action button: whatever fits where you stand
    document.body.classList.toggle('near-car', !!target || door || !!pal);
    enterEl.textContent = door ? 'Subir a la torre' : target?.train ? 'Subir al trencito' : pal ? `✋ Chocar con ${pal.name}` : 'Subir';
    if (inp.interact && !switching) {
      if (target) enterVehicle(target);
      else if (door) enterTower();
      else if (pal) doEmote('five');
    }
    collectCoins([{ x: player.pos.x, z: player.pos.z, r: CONFIG.coins.reach }]);
    shop.showHats(!!spots?.paintShop?.inside(player.pos.x, player.pos.z) && !player.knocked, wallet.hat);
    const emote = inp.emote >= 0 ? inp.emote : chatOpen ? -1 : inp.pick; // buttons or keys 1-4 (chat open: keys pick a phrase)
    if (emote >= 0 && emote < CONFIG.emotes.list.length && !switching) doEmote(CONFIG.emotes.list[emote]);
    updateHighFive();
    if (!switching) player.object.visible = !followcam.update(dt, inp, player.position);
    trimBorrowed();
  } else if (vehicle && state === 'driving') {
    const F = CONFIG.chaseCam;
    const inp = frameInp = lastInp = input.read({ mouse: F.mouseSensitivity, touch: F.touchSensitivity });
    remotes?.update(dt);
    const humans = movers();
    npcs?.update(dt, { focus: vehicle.pos, camera, fleet, player: null, others: humans });
    const dyn = [...(npcs ? npcs.circlesNear(vehicle.pos.x, vehicle.pos.z, 14, false) : []), ...humans, ...fleetCircles(vehicle)];
    // (humans includes the trencito)
    const painting = !!spots?.paintShop?.job;
    if (!switching && !painting) turboInput(inp);
    vehicle.update(dt, switching || painting ? null : inp, dyn);
    updatePaintShop(dt, inp);
    collectCoins(vehicle.circles());
    for (const v of fleet) if (v !== vehicle) v.update(dt, null);
    if (vehicle.twoWheel) ridePose(vehicle, dt);
    if (inp.reset && !switching) vehicle.reset();
    if (inp.interact && !switching && !painting) { shop.showPaint(false); exitVehicle(); }
    chasecam.update(dt, inp, vehicle);
  } else if (state === 'riding') {
    const F = CONFIG.chaseCam;
    const inp = input.read({ mouse: F.mouseSensitivity, touch: F.touchSensitivity });
    frameInp = inp;
    remotes?.update(dt);
    const r = rideWith?.isTrain ? rideWith : rideWith && remotes?.list.get(rideWith.id);
    if (!r || (!r.isTrain && !r.driving)) { if (!switching) endRide(true); }
    else {
      syncRideView(r);
      player.pos.x = rideView.pos.x; player.pos.z = rideView.pos.z;
      collectCoins(r.isTrain ? [{ x: rideView.pos.x, z: rideView.pos.z, r: 1.5 }] : r.circles);
      if (r.isTrain) player.character.setPose(SIT_POSE);
    }
    const humans = movers();
    npcs?.update(dt, { focus: player.pos, camera, fleet, player: null, others: humans });
    for (const v of fleet) v.update(dt, null);
    chasecam.update(dt, inp, rideView);
    if (inp.interact && !switching) endRide();
  } else if (state === 'tower') {
    const T = CONFIG.tower;
    const inp = frameInp = input.read({ mouse: T.mouseSensitivity, touch: T.touchSensitivity });
    remotes?.update(dt);
    const humans = movers();
    npcs?.update(dt, { focus: player.pos, camera, fleet, player: null, others: humans });
    for (const v of fleet) v.update(dt, null);
    towercam.update(dt, inp);
    if (inp.interact && !switching) exitTower();
  }
  updateMenu(frameInp);
  updateGoalsUi(frameInp);
  if (player) updateChat(dt, frameInp);
  if (missions && player && (state === 'onFoot' || state === 'driving') && !switching) {
    missionPins = missions.update(dt, { state, player, vehicle, ok: frameInp?.ok, racing: !!races?.active });
  }
  updateRaces(dt);
  if (train && train.update() === 'depart') { const p = train.cars[0].position; Sound.trainHorn(p.x, p.z); }
  updateFireTruck(dt, frameInp);
  updateDogsAndTag(dt, frameInp);
  updateStickers(dt, frameInp);
  updateStunts(dt);
  updateTeam(dt);
  if (player) sendState(dt);
  updateSounds(dt, lastInp);
  burst.update(dt);
  coinBurst.update(dt);
  coins?.update(dt);
  updateMiniMap(dt);
  if (dayNight) {
    dayNight.update(dt, camera, npcs?.vehicles || []);
    const n = dayNight.night;
    for (const v of fleet) v.lights.base = v === vehicle && state === 'driving' ? n : 0;
    if (remotes) for (const r of remotes.list.values()) if (r.vehicle?.lights) r.vehicle.lights.base = r.driving ? n : 0;
  }
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
  debug.update(renderer);
  updateQuality();
});

// Gradient sky dome that follows the camera (not affected by fog).
function makeSky() {
  const S = CONFIG.sky;
  const geo = new THREE.SphereGeometry(S.radius, 24, 12);
  const top = new THREE.Color(P.skyTop), horizon = new THREE.Color(P.skyHorizon);
  const pos = geo.attributes.position;
  const cols = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.pow(Math.max(pos.getY(i) / S.radius, 0), S.exponent);
    c.copy(horizon).lerp(top, t);
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
