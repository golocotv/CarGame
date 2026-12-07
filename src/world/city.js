// Loads data/city.json, assembles the scene, and builds the collision world from the same data.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { CollisionWorld } from '../collision.js';
import { buildRoads } from './roads.js';
import { buildBuildings, buildingTop } from './buildings.js';
import { buildProps } from './props.js';
import { buildBasilica, basilicaSpots } from './landmarks/basilica.js';
import { PaintShop } from './paintshop.js';
import { FireStation } from './firestation.js';
import { buildRecovas } from './landmarks/recova.js';
import { buildMonument, monumentFootprint } from './landmarks/monument.js';

export async function loadCity() {
  const res = await fetch(CONFIG.dataUrl);
  if (!res.ok) throw new Error(`Could not load ${CONFIG.dataUrl}: ${res.status}`);
  const city = await res.json();

  const group = new THREE.Group();
  group.name = 'city';
  group.add(buildRoads(city));
  group.add(buildBuildings(city));
  const props = buildProps(city);
  group.add(props.group);

  const lm = city.landmarks;
  if (lm.basilica) group.add(buildBasilica(lm.basilica));
  const recovas = lm.recovas?.length ? buildRecovas(lm.recovas) : null;
  if (recovas) group.add(recovas.mesh);
  // the statue faces the Basílica, along the plaza's long axis
  const toBasilica = lm.basilica
    ? THREE.MathUtils.radToDeg(Math.atan2(lm.basilica.center[1] - lm.monument.pos[1], lm.basilica.center[0] - lm.monument.pos[0]))
    : 0;
  group.add(buildMonument(lm.monument.pos, toBasilica));
  const paintShop = new PaintShop();
  group.add(paintShop.group);
  const fireStation = new FireStation();
  group.add(fireStation.group);

  group.traverse((o) => { if (o.isMesh) o.updateMatrix(); });

  const world = buildCollision(city, props.colliders, recovas ? recovas.piers : [], toBasilica);
  paintShop.addColliders(world);
  fireStation.addColliders(world);
  const spots = { paintShop, fireStation, basilica: lm.basilica ? basilicaSpots(lm.basilica) : null };
  return { group, city, world, spots, lamps: props.colliders.lamps };
}

function buildCollision(city, propColliders, piers, monumentAngle) {
  const C = CONFIG.collision;
  const L = CONFIG.ground.layers;
  const world = new CollisionWorld(C.cellSize, C.iterations);

  for (const b of city.buildings) world.addPolygon(b.pts, { y1: buildingTop(b) });

  const lm = city.landmarks;
  if (lm.basilica) {
    const B = CONFIG.basilica;
    world.addPolygon(lm.basilica.pts, { y1: B.naveWallHeight + B.naveRoofRise });
  }
  const R = CONFIG.recova;
  for (const rv of lm.recovas || []) {
    // walkable arcade: only the piers block the player; the upper floor blocks the camera
    world.addPolygon(rv.pts, { y0: R.arcadeHeight, y1: R.upperHeight + R.parapet, solid: false, carSolid: true });
    world.addGround(rv.pts, R.floorY);
  }
  const mon = monumentFootprint(lm.monument.pos, monumentAngle);
  world.addPolygon(mon.pts, { y1: mon.height });

  for (const a of city.areas) {
    if (a.kind === 'fountain') world.addPolygon(a.pts, { y1: CONFIG.fountain.rimHeight });
    if (a.kind === 'grass' || a.kind === 'plaza' || a.kind === 'paving' || a.kind === 'parking' || a.kind === 'fuel') {
      world.addGround(a.pts, L.overlay);
    }
  }
  if (city.plaza) world.addGround(city.plaza.pts, L.overlay);
  for (const bl of city.blocks || []) world.addGround(bl.curb, L.slab);

  for (const [x, z] of piers) world.addCircle(x, z, C.pierRadius, { y1: R.arcadeHeight });
  for (const [x, z] of propColliders.trees) world.addCircle(x, z, C.treeRadius, { y1: 3 });
  for (const [x, z] of propColliders.lamps) world.addCircle(x, z, C.lampRadius, { y1: CONFIG.props.lampHeight });

  const [minX, minZ, maxX, maxZ] = city.meta.box;
  const m = C.edgeMargin;
  world.setBounds(minX + m, minZ + m, maxX - m, maxZ - m);
  return world;
}
