// Boot + game loop. State: onFoot (walking player + follow camera) or fly (debug: ?debug&fly).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { loadCity } from './world/city.js';
import { Input } from './input/input.js';
import { FlyCam } from './camera/flycam.js';
import { FollowCam } from './camera/followcam.js';
import { Player } from './player/player.js';
import { DebugOverlay } from './ui/debug.js';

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

const input = new Input(canvas, document.getElementById('touch-buttons'));
const debug = new DebugOverlay();
// state: 'onFoot' (default) or 'fly' (debug only: ?debug&fly)
const params = new URLSearchParams(location.search);
const state = params.has('debug') && params.has('fly') ? 'fly' : 'onFoot';
document.body.classList.add(state);
let flycam = null, player = null, followcam = null;

loadCity()
  .then(({ group, city, world }) => {
    scene.add(group);
    if (state === 'fly') {
      flycam = new FlyCam(camera, city.meta.box);
    } else {
      const S = CONFIG.player.spawn;
      const target = city.landmarks.basilica?.center || [0, 1];
      const facing = Math.atan2(target[0] - S.x, target[1] - S.z);
      player = new Player(world, S, facing);
      scene.add(player.object);
      followcam = new FollowCam(camera, world, facing + Math.PI);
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
  } else if (player) {
    const F = CONFIG.followCam;
    const inp = input.read({ mouse: F.mouseSensitivity, touch: F.touchSensitivity });
    player.update(dt, inp, followcam.yaw);
    player.object.visible = !followcam.update(dt, inp, player.position);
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
