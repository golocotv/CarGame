// Boot + game loop. State: onFoot (player + follow camera) <-> driving (car + chase camera); fly = debug (?debug&fly).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { loadCity } from './world/city.js';
import { Input } from './input/input.js';
import { FlyCam } from './camera/flycam.js';
import { FollowCam } from './camera/followcam.js';
import { Player } from './player/player.js';
import { Car } from './vehicle/car.js';
import { ChaseCam } from './camera/chasecam.js';
import { DebugOverlay } from './ui/debug.js';
import { Npcs } from './npc/npcs.js';
import { Lobby, loadSaved } from './ui/lobby.js';
import { Remotes } from './net/remotes.js';
import { resolveLook } from './player/look.js';
import { SEATS, PERSON_HIP } from './npc/models.js';
import { VEHICLE_KINDS, paintIndex } from './net/remotes.js';

const isPhone = matchMedia('(pointer: coarse)').matches;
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
scene.add(new THREE.HemisphereLight(Lc.hemiSky, Lc.hemiGround, Lc.hemiIntensity));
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

function setState(next) {
  document.body.classList.remove('onFoot', 'driving', 'fly');
  document.body.classList.add(next);
  state = next;
}
setState(state);

function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => toastEl.classList.remove('show'), CONFIG.ui.toastMs);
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
  return best;
}

function enterVehicle(target) {
  if (target.npc) {
    // take it: the driver jumps out and runs off; the vehicle becomes yours
    const t = npcs.take(target.npc, player.pos.x, player.pos.z);
    const v = new Car(world_, cityData, { kind: t.kind, paint: t.paint, at: t });
    scene.add(v.object);
    fleet.push(v);
    target = { car: v };
  }
  fade(() => {
    vehicle = target.car;
    if (vehicle.twoWheel) mount(vehicle);
    else player.object.visible = false;
    chasecam.reset(vehicle, followcam.yaw);
    setState('driving');
  });
}

function exitVehicle() {
  if (Math.abs(vehicle.speed) > vehicle.C.exitMaxSpeed) { toast('Frená para bajar'); return; }
  const p = vehicle.exitPoint(CONFIG.player.radius);
  if (!p) { toast('No hay lugar para bajar'); return; }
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
  const borrowed = fleet.filter((v) => v !== car && v !== vehicle);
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

// ---------------------------------------------------------------- boot: lobby (city loads meanwhile), then the game
let net = null, remotes = null, sendTimer = 0;
let world_ = null, cityData = null;
const roomEl = document.getElementById('room');

async function boot() {
  const cityLoad = loadCity();
  // debug shortcuts skip the lobby and use the saved look
  const skipLobby = params.has('debug') && (params.has('fly') || params.has('drive') || params.has('nolobby'));
  const choice = skipLobby ? { ...loadSaved(), net: null } : await new Lobby().show();
  const { group, city, world } = await cityLoad;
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
    car = new Car(world, city, { paint: resolveLook(choice.look).car, slot });
    scene.add(car.object);
    fleet = [car];
    chasecam = new ChaseCam(camera, world);
    if (!params.has('nonpc')) { // ?nonpc: no traffic or people (performance comparison)
      npcs = new Npcs(city, world);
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
}

boot().catch((err) => {
  document.getElementById('loading').textContent = `Error: ${err.message}`;
  console.error(err);
});

function startMultiplayer() {
  remotes = new Remotes(scene);
  for (const p of net.players.values()) remotes.add(p);
  net.on('join', (p) => { remotes.add(p); toast(`${p.name} se unió`); updateRoom(); })
    .on('leave', (p) => { remotes.remove(p.id); toast(`${p.name} se fue`); updateRoom(); })
    .on('state', (id, d) => remotes.push(id, d))
    .on('closed', () => {
      if (!net) return;
      toast('La sala se cerró');
      remotes.clear();
      net.close();
      net = null;
      document.body.classList.remove('multi');
    });
  document.body.classList.add('multi');
  updateRoom();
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
    if (dx * dx + dz * dz < (r + c.r + 0.05) ** 2 && player.hit(c.vx, c.vz, dx, dz)) return;
  }
}

if (params.has('debug')) window.game = { net: () => net, remotes: () => remotes, player: () => player, car: () => car, vehicle: () => vehicle, fleet: () => fleet, npcs: () => npcs, enter: () => { const t = enterTarget(); if (t) enterVehicle(t); return !!t; } }; // console inspection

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
  net.sendState([
    state === 'driving' ? 1 : 0,
    r(p.pos.x), r(p.y + p.air), r(p.pos.z), r(p.heading), r(Math.hypot(p.vel.x, p.vel.z)),
    r(c.pos.x), r(c.y), r(c.pos.z), r(c.heading), r(c.pitch), r(c.roll), r(c.steer), r(c.speed),
    r(p.tilt), r(p.lift), // tumbling after being hit by a car
    VEHICLE_KINDS.indexOf(c.kind), paintIndex(c.paint), // what that vehicle is
  ]);
}

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (flycam) {
    const F = CONFIG.flyCam;
    flycam.update(dt, input.read({ mouse: F.mouseSensitivity, touch: F.touchLookSensitivity }));
    npcs?.update(dt, { focus: camera.position, camera, car: null, player: null });
  } else if (player && state === 'onFoot') {
    const F = CONFIG.followCam;
    const inp = input.read({ mouse: F.mouseSensitivity, touch: F.touchSensitivity });
    remotes?.update(dt);
    const humans = remotes ? remotes.circles() : [];
    npcs?.update(dt, { focus: player.pos, camera, fleet, player, others: humans });
    const others = npcs ? npcs.circlesNear(player.pos.x, player.pos.z, 6) : [];
    if (!player.knocked) hitByVehicle([...others, ...humans]);
    player.update(dt, inp, followcam.yaw, [...fleetCircles(null), ...others, ...humans]);
    for (const v of fleet) v.update(dt, null);
    const target = player.knocked ? null : enterTarget();
    document.body.classList.toggle('near-car', !!target);
    if (inp.interact && target && !switching) enterVehicle(target);
    if (!switching) player.object.visible = !followcam.update(dt, inp, player.position);
    trimBorrowed();
  } else if (vehicle && state === 'driving') {
    const F = CONFIG.chaseCam;
    const inp = input.read({ mouse: F.mouseSensitivity, touch: F.touchSensitivity });
    remotes?.update(dt);
    const humans = remotes ? remotes.circles() : [];
    npcs?.update(dt, { focus: vehicle.pos, camera, fleet, player: null, others: humans });
    const dyn = [...(npcs ? npcs.circlesNear(vehicle.pos.x, vehicle.pos.z, 14, false) : []), ...humans, ...fleetCircles(vehicle)];
    vehicle.update(dt, switching ? null : inp, dyn);
    for (const v of fleet) if (v !== vehicle) v.update(dt, null);
    if (vehicle.twoWheel) ridePose(vehicle, dt);
    if (inp.reset && !switching) vehicle.reset();
    if (inp.interact && !switching) exitVehicle();
    chasecam.update(dt, inp, vehicle);
  }
  if (player) sendState(dt);
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
  debug.update(renderer);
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
