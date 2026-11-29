// Phase 1: OSM footprints extruded as plain grey boxes, merged into one mesh per chunk.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color, centroid, hash01 } from './builder.js';

export function buildingHeight(b) {
  const B = CONFIG.buildings;
  if (b.h) return b.h;
  if (b.levels === 0) return B.zeroLevelHeight;
  if (b.levels) return b.levels * B.floorHeight + B.parapet;
  return B.defaultMinHeight + hash01(b.id) * (B.defaultMaxHeight - B.defaultMinHeight);
}

export function buildBuildings(city) {
  const B = CONFIG.buildings;
  const jitter = CONFIG.shading.colorJitter;
  const base = color(CONFIG.palette.greyBox);
  const chunks = new Map();

  for (const b of city.buildings) {
    const [cx, cz] = centroid(b.pts);
    const key = `${Math.floor(cx / B.chunkSize)},${Math.floor(cz / B.chunkSize)}`;
    if (!chunks.has(key)) chunks.set(key, new GeoBuilder({ baseShade: true }));
    const builder = chunks.get(key);

    const k = 1 + (hash01(b.id + 'c') * 2 - 1) * jitter;
    const wall = base.clone().multiplyScalar(k);
    const roof = wall.clone().multiplyScalar(0.85);
    builder.prism(b.pts, 0, buildingHeight(b), wall, roof);
  }

  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const group = new THREE.Group();
  group.name = 'buildings';
  for (const builder of chunks.values()) group.add(builder.mesh(material));
  return group;
}
