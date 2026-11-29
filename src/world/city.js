// Loads data/city.json and assembles the Phase 1 scene: ground, streets, plaza, grey-box buildings, landmarks.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { buildRoads } from './roads.js';
import { buildBuildings } from './buildings.js';
import { buildProps } from './props.js';
import { buildBasilica } from './landmarks/basilica.js';
import { buildRecovas } from './landmarks/recova.js';
import { buildMonument } from './landmarks/monument.js';

export async function loadCity() {
  const res = await fetch(CONFIG.dataUrl);
  if (!res.ok) throw new Error(`Could not load ${CONFIG.dataUrl}: ${res.status}`);
  const city = await res.json();

  const group = new THREE.Group();
  group.name = 'city';
  group.add(buildRoads(city));
  group.add(buildBuildings(city));
  group.add(buildProps(city));

  const lm = city.landmarks;
  if (lm.basilica) group.add(buildBasilica(lm.basilica));
  if (lm.recovas?.length) group.add(buildRecovas(lm.recovas));
  // the statue faces the Basílica, along the plaza's long axis
  const toBasilica = lm.basilica
    ? THREE.MathUtils.radToDeg(Math.atan2(lm.basilica.center[1] - lm.monument.pos[1], lm.basilica.center[0] - lm.monument.pos[0]))
    : 0;
  group.add(buildMonument(lm.monument.pos, toBasilica));

  group.traverse((o) => { if (o.isMesh) o.updateMatrix(); });
  return { group, city };
}
