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

function nearCar() {
  const d = car.doorPosition();
  return Math.hypot(player.pos.x - d.x, player.pos.z - d.z) <= CONFIG.car.enterDistance;
}

function enterCar() {
  fade(() => {
    player.object.visible = false;
    chasecam.reset(car, followcam.yaw);
    setState('driving');
  });
}

function exitCar() {
  if (Math.abs(car.speed) > CONFIG.car.exitMaxSpeed) { toast('Frená para bajar'); return; }
  const p = car.exitPoint(CONFIG.player.radius);
  if (!p) { toast('No hay lugar para bajar'); return; }
  fade(() => {
    // face away from the car, camera keeps looking the way it was
    const l = car.left();
    const side = Math.sign((p.x - car.pos.x) * l.x + (p.z - car.pos.z) * l.z) || 1;
    player.placeAt(p.x, p.z, Math.atan2(l.x * side, l.z * side));
    player.object.visible = true;
    followcam.yaw = chasecam.yaw + chasecam.offsetYaw;
    camera.fov = CONFIG.render.fov;
    camera.updateProjectionMatrix();
    setState('onFoot');
  });
}

loadCity()
  .then(({ group, city, world }) => {
    scene.add(group);
    if (state === 'fly') {
      flycam = new FlyCam(camera, city.meta.box);
      if (!params.has('nonpc')) { npcs = new Npcs(city, world); scene.add(npcs.group); }
    } else {
      const S = CONFIG.player.spawn;
      const target = city.landmarks.basilica?.center || [0, 1];
      const facing = Math.atan2(target[0] - S.x, target[1] - S.z);
      player = new Player(world, S, facing);
      scene.add(player.object);
      followcam = new FollowCam(camera, world, facing + Math.PI);
      car = new Car(world, city);
      scene.add(car.object);
      chasecam = new ChaseCam(camera, world);
      if (!params.has('nonpc')) { // ?nonpc: no traffic or people (performance comparison)
        npcs = new Npcs(city, world);
        scene.add(npcs.group);
      }
      if (params.has('debug') && params.has('drive')) { // debug: start in the car
        player.object.visible = false;
        chasecam.reset(car);
        setState('driving');
      }
    }
    document.getElementById('loading').remove();
  })
  .catch((err) => {
    document.getElementById('loading').textContent = `Error: ${err.message}`;
    console.error(err);
  });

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
    npcs?.update(dt, { focus: player.pos, camera, car, player });
    const others = npcs ? npcs.circlesNear(player.pos.x, player.pos.z, 6) : [];
    player.update(dt, inp, followcam.yaw, [...car.circles(), ...others]);
    car.update(dt, null);
    const near = nearCar();
    document.body.classList.toggle('near-car', near);
    if (inp.interact && near && !switching) enterCar();
    if (!switching) player.object.visible = !followcam.update(dt, inp, player.position);
  } else if (car && state === 'driving') {
    const F = CONFIG.chaseCam;
    const inp = input.read({ mouse: F.mouseSensitivity, touch: F.touchSensitivity });
    npcs?.update(dt, { focus: car.pos, camera, car, player: null });
    car.update(dt, switching ? null : inp, npcs ? npcs.circlesNear(car.pos.x, car.pos.z, 8, false) : []);
    if (inp.reset && !switching) car.reset();
    if (inp.interact && !switching) exitCar();
    chasecam.update(dt, inp, car);
  }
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
