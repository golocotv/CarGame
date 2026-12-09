// Every tunable value lives here (CLAUDE.md rule 4).

export const CONFIG = {
  // game version, shown in the lobby and the corner label. Bump it with every change players can see
  // (new feature: next whole number; fix or tweak: +0.1) and add a line to CHANGELOG.md.
  version: '27.0',

  dataUrl: 'data/city.json',

  render: {
    maxPixelRatioDesktop: 2,
    maxPixelRatioPhone: 1.5,
    fov: 60,
    near: 0.3,
    far: 2600,
    antialias: true,
  },

  palette: {
    // facades / trim
    calBlanco: '#EDE6D6',
    crema: '#E8D3A9',
    trim: '#F5F2EA',
    shutterGreen: '#3F5B45',
    wood: '#6B4A2F',
    glass: '#2E3A44',
    roofFlat: '#9A968E',
    roofTile: '#A0522D',
    // ground
    asphalt: '#3B3D40',
    cobble: '#6E6A63',
    sidewalk: '#BDB6A8',
    plaza: '#CFC6B4',
    grass: '#6E9B4F',
    // nature
    foliage: '#4F7A3A',
    foliage2: '#5E8C45',
    trunk: '#5A4632',
    // stone (Basílica)
    stone: '#C9C4BA',
    stoneShadow: '#A8A398',
    // misc
    bronze: '#4E4A3C',
    water: '#5C8FA8',
    lampIron: '#2B2B2B',
    lampGlobe: '#FFF4D6',
    // sky
    skyTop: '#9ECBEB',
    skyHorizon: '#E6F2FA',
    // generic buildings
    facades: ['#EDE6D6', '#E8D3A9', '#D9A55B', '#B5653A', '#C98F86', '#A9C7D6', '#9CC3B0'],
    facadeWeights: [3, 3, 2, 1, 1, 1, 1], // whitewash and cream are the most common
    apartment: ['#EDE6D6', '#D8D6D0', '#C9C7C2'],
    awnings: ['#7A3B2E', '#3F5B45', '#2F4A7A', '#8A7A5C', '#6B6B6B'],
    cafeAwning: '#8C2F2A',
    shopGlass: '#3A4A55',
    garageDoor: '#8A8C8E',
    railing: '#2B2B2B',
    curb: '#9C968A',
    patio: '#7C8F55',
    policeBlue: '#2F4A7A',
    flagCeleste: '#74ACDF',
    flagWhite: '#F5F5F5',
    clockFace: '#F5F2EA',
    fuelCanopy: '#E9E9E6',
    fuelTrim: '#4A6A8A',
  },

  lighting: {
    hemiSky: '#DCEBF7',
    hemiGround: '#8A7A5C',
    hemiIntensity: 1.6,
    sunColor: '#FFE2B8',
    sunIntensity: 2.2,
    sunElevationDeg: 35,
    sunAzimuthDeg: 300, // compass bearing: 270 = west, 300 = west-north-west (afternoon, southern hemisphere)
  },

  // Day and night (src/world/daynight.js): from the clock, so everyone in a room has the same sky
  dayNight: {
    cycleMin: 16, // minutes for a whole day
    offset: 0, // shift the cycle (0..1)
    sunsetAt: 0.68, // part of the cycle the sun takes to cross the sky
    sunriseAz: 60, sunsetAz: 300, maxElevation: 62, minElevation: 14, // degrees
    stars: 500,
    lamp: { color: '#FFC872', glow: 0.3, pool: 5.5, poolOpacity: 0.42, poolY: 0.3 },
    traffic: { max: 30, range: 170, beamWidth: 3, beamLength: 9, beamOpacity: 0.2 },
    // t: part of the cycle; sun/hemi: light intensity; night: 0 day .. 1 night (stars, lamps, headlights)
    keys: [
      { t: 0.0, sun: 1.5, hemi: 1.25, sunColor: '#FFD7A8', hemiSky: '#DCEBF7', top: '#8FC0E6', horizon: '#F3E3CF', night: 0.1 },
      { t: 0.07, sun: 2.2, hemi: 1.6, sunColor: '#FFE2B8', hemiSky: '#DCEBF7', top: '#9ECBEB', horizon: '#E6F2FA', night: 0 },
      { t: 0.55, sun: 2.2, hemi: 1.6, sunColor: '#FFE2B8', hemiSky: '#DCEBF7', top: '#9ECBEB', horizon: '#E6F2FA', night: 0 },
      { t: 0.63, sun: 1.4, hemi: 1.15, sunColor: '#FF9A55', hemiSky: '#F0C9A8', top: '#6F8FC4', horizon: '#F6A86A', night: 0.1 },
      { t: 0.71, sun: 0.55, hemi: 0.8, sunColor: '#C26A5A', hemiSky: '#8A86A8', top: '#2C3D6B', horizon: '#7A5C78', night: 0.6 },
      // a short, bright night (moonlight): easy to keep playing
      { t: 0.76, sun: 0.5, hemi: 0.72, sunColor: '#9FB4E0', hemiSky: '#6F82AE', top: '#16244E', horizon: '#2E4170', night: 1 },
      { t: 0.86, sun: 0.5, hemi: 0.72, sunColor: '#9FB4E0', hemiSky: '#6F82AE', top: '#16244E', horizon: '#2E4170', night: 1 },
      { t: 0.92, sun: 0.8, hemi: 0.85, sunColor: '#E8A47A', hemiSky: '#9FA8C8', top: '#3D5A8C', horizon: '#D89A7A', night: 0.5 },
      { t: 1.0, sun: 1.5, hemi: 1.25, sunColor: '#FFD7A8', hemiSky: '#DCEBF7', top: '#8FC0E6', horizon: '#F3E3CF', night: 0.1 },
    ],
  },

  fog: { density: 0.00095 },
  sky: { radius: 2400, exponent: 0.6 },

  ground: {
    margin: 600, // grass beyond the data box
    // vertical stacking of flat layers (m) + polygonOffset steps to avoid z-fighting
    // y of flat layers (m): roadway, block slab (sidewalk top = curb height), overlays on the slab, paths
    layers: { road: 0.02, slab: 0.15, overlay: 0.16, path: 0.18 },
    // polygonOffset per flat surface (more negative = drawn on top). Roads use no slope factor so they
    // never bleed through curbs at grazing angles. Every overlapping surface pair needs distinct values.
    depthOrder: {
      ground: { units: 4, factor: 0 },
      asphalt: { units: -1, factor: 0 },
      cobble: { units: -4, factor: 0 },
      patio: { units: -2, factor: -1 },
      grass: { units: -5, factor: -1 },
      paving: { units: -8, factor: -2 },
      parking: { units: -11, factor: -3 },
      paths: { units: -14, factor: -4 },
    },
    parkRoadLift: 0.05, // m: streets inside a park sit this far above its grass (beats its depth offset)
    jointSides: 10, // polygon sides used to round road joints
    cobbleRadius: 260, // streets within this distance of the monument are empedrado
  },

  shading: {
    baseDarken: 0.72, // vertex color multiplier at y = 0
    baseFadeHeight: 2.5, // meters over which it fades back to 1
    colorJitter: 0.05, // ±lightness variation on boxes
  },

  buildings: {
    floorHeight: 3.5,
    parapet: 0.9,
    defaultMinHeight: 4.5, // when OSM has no levels
    defaultMaxHeight: 8.0,
    zeroLevelHeight: 3.0, // building:levels=0 (canopies, sheds)
    chunkSize: 300, // merged-mesh chunk edge (m)
    // style mix for buildings without a known use (fractions, cumulative order: casa, commercial, apartment, other)
    mix: { casa: 0.6, commercial: 0.25, apartment: 0.1, other: 0.05 },
    apartmentMinDist: 220, // keep tall blocks away from the plaza
    apartmentFloors: [4, 8],
    casaHeight: [4.3, 4.9], // wall height to roof, parapet goes on top
    bigFootprint: 900, // m2; OSM footprints larger than this become plain 2-floor blocks
    bay: 3.3, // facade bay width
    decalOffset: 0.05, // windows/doors sit this far in front of the wall
    cornice: { height: 0.35, depth: 0.25 },
    window: { w: 1.1, h: 2.1, sill: 0.9 },
    shutterW: 0.55,
    door: { w: 1.2, h: 2.6 },
    shopfront: { sill: 0.25, h: 2.7 },
    awning: { depth: 1.5, tiltDeg: 22, y: 3.05 },
    balcony: { depth: 0.8, thick: 0.15, railing: 0.95 },
    aptBalcony: { depth: 1.2, glassH: 1.5 },
    garageDoor: { w: 2.8, h: 2.4 },
    fenceHeight: 1.9,
    civic: {
      bank: { floors: 2, floorHeight: 4.6, columns: 6, columnRadius: 0.38, columnOut: 1.6 },
      police: { floors: 2, band: [3.4, 3.9] },
      post: { floors: 2, clockRadius: 0.7 },
      school: { floors: 2 },
      flag: { pole: 9, w: 1.8, h: 1.2 },
    },
    fuel: { canopyHeight: 5.0, canopyThick: 0.6, inset: 3, pillar: 0.4, kiosk: [6, 3.2, 5] },
  },

  basilica: {
    // fractions of the OSM footprint (length along the axis, width across)
    naveWidthFrac: 0.42,
    aisleWidthFrac: 0.62,
    naveLengthFrac: 0.78,
    naveWallHeight: 30,
    naveRoofRise: 13,
    aisleHeight: 15,
    transeptPosFrac: 0.62, // from facade
    transeptDepthFrac: 0.17,
    transeptHeight: 28,
    apseSegments: 7,
    towerSize: 12,
    towerHeight: 60,
    spireHeight: 106, // total height to tip
    spireSides: 8,
    portalWidth: 7,
    portalHeight: 14,
    roseRadius: 5,
    roseHeight: 24,
    buttressSpacing: 9,
    buttressSize: [1.6, 3.0], // across, out
    buttressHeight: 22,
  },

  // Sounds: all synthesized (src/audio/sound.js). Mute button under the mini-map.
  sound: {
    volume: 0.7,
    bellEvery: 150, // s between church bells
    bellRange: 700, hornRange: 120, sirenRange: 220, // m until you can't hear it
    birdEvery: [2.5, 8], // s between bird chirps (walking)
    // engine pitch: idle Hz + Hz per m/s + Hz when you press the gas; volume
    engine: {
      own: { idle: 48, perMs: 5.5, rev: 18, volume: 0.07 },
      car: { idle: 50, perMs: 5.5, rev: 18, volume: 0.07 },
      taxi: { idle: 50, perMs: 5.5, rev: 18, volume: 0.07 },
      pickup: { idle: 42, perMs: 4.8, rev: 16, volume: 0.08 },
      ambulance: { idle: 46, perMs: 5, rev: 16, volume: 0.08 },
      moto: { idle: 75, perMs: 9, rev: 40, volume: 0.06 },
      bus: { idle: 32, perMs: 3.5, rev: 12, volume: 0.1 },
      truck: { idle: 34, perMs: 3.5, rev: 12, volume: 0.1 },
      garbage: { idle: 32, perMs: 3.2, rev: 12, volume: 0.1 },
      firetruck: { idle: 34, perMs: 3.5, rev: 12, volume: 0.1 },
    },
    // horn notes (Hz) per vehicle kind (bike: a bell)
    horn: { car: [415, 523], own: [415, 523], taxi: [440, 554], pickup: [370, 466], moto: [587, 740],
      bus: [233, 294], truck: [220, 277], garbage: [220, 277], ambulance: [392, 494], firetruck: [196, 247] },
  },

  // Missions: townspeople with a "!" ask for a ride or a delivery; driving a colectivo offers a route
  missions: {
    givers: 2, // townspeople with a "!" around you at a time
    giverRadius: [12, 70], // m from you
    talkReach: 2.6, // m: on foot, close enough to talk
    pickupReach: 7, // m: driving, close enough for your passenger to get in
    arriveReach: 9, // m from the destination
    stopSpeed: 2, // m/s: slow enough to pick up / drop off
    destDistance: [120, 380], // m from where the mission starts
    reward: { taxi: 12, delivery: 8, bus: 30 }, // coins, plus distance / perMeters
    perMeters: 25,
    taxiBonus: 6, // when you do it in a real taxi
    busStops: 4, busStopTime: 1.5, // s stopped at each stop
    names: ['Marta', 'Don Carlos', 'Rosa', 'Beto', 'Abuela Nelly', 'Lucía', 'Pocho', 'Sofi', 'Tito', 'Doña Amalia', 'Juanma', 'Cata'],
    beacon: { radius: 3.2, height: 45, color: '#FFD54A', opacity: 0.22 },
  },

  // Time-trial races: go through a checkered gate to start, follow the light columns, come back to the gate
  races: {
    gateWidth: 11, gateHeight: 5.5,
    gateReach: 6, // m from the gate's center to start/finish
    reach: 10, // m from a checkpoint
    maxTime: 300, // s before a race is called off
    restartDelay: 6, // s after a race before a gate starts another one
    firstReward: 15, recordReward: 5,
    color: '#4FC3F7',
  },

  // Coin race in a room: the same orange coins for everyone, first to touch one gets it
  rush: {
    count: 20, // at most 20 (sent as 4 × 5 bits)
    center: [0, 0], radius: [15, 150], // m: where they appear (around the plaza)
    nextRound: 20, // s between rounds
    value: 1, // wallet coins per rush coin
    winReward: 10,
    color: '#FF8A3D', emissive: '#5A2400',
  },

  // Stunt ramps in parking lots, parks and the plaza: drive up fast, fly, steer to spin, land
  ramps: {
    count: 5,
    length: 7, width: 4.2, height: 1.7, // m
    runUp: 26, landing: 36, // m of clear ground before / after a ramp
    gravity: 15, // m/s² (a bit floaty: more airtime)
    launch: 1.0, pop: 1.6, // up speed: along-speed × slope × launch + pop
    minSpeed: 6, // m/s to fly off the lip
    spinRate: 3.4, // rad/s of spin while steering in the air
    minAir: 0.5, // s in the air to count as a jump
    coinsPerSecond: 3, spinCoins: 3,
    shake: 0.35, // camera shake on landing (m)
    smoke: { puffs: 60, color: '#D9D4CB', skidSlip: 3.2 }, // tire smoke when sliding faster than skidSlip m/s
  },

  // Jump tricks, on foot and with a car. Not explained anywhere in the game on purpose: players discover them.
  //   on foot: Space then E in the air = backflip; Space while running = front flip; Space again in the air =
  //   double jump with a twirl; Space again next to a wall = wall flip. Phone: swipe up/down in the air.
  //   car in the air: gas = front flip, brake = backflip, horn = barrel roll (steering spins, see ramps).
  //   secrets: up up down down jump (moon jump); tap the Belgrano statue 5 times (giant); 3 honks then gas (turbo)
  tricks: {
    flipTime: 0.6, twirlTime: 0.45, // s for a full flip / twirl
    flipBoost: 7.6, // m/s up when a flip starts (enough air to finish it)
    doubleJump: 6.6, // m/s up for the second jump
    wallReach: 0.75, wallPush: 4.5, // m from a wall to kick off it; m/s away from it
    swipe: { px: 45, ms: 400 }, // phone: a quick vertical swipe on the right half
    tuckPose: { armL: -1.0, armR: -1.0, legL: -1.7, legR: -1.7, bob: -0.15 },
    tadaPose: { armL: -2.8, armR: -2.8, armLz: 0.6, armRz: -0.6 }, tadaTime: 0.6,
    plopPose: { legL: -1.5, legR: -1.5, armL: -0.3, armR: -0.3, armLz: 0.5, armRz: -0.5 }, plopTime: 0.9, plopDrop: 0.42,
    names: { back: '¡Mortal atrás!', front: '¡Mortal!', twirl: '¡Giro!', wall: '¡Mortal en la pared!' },
    coins: { back: 2, front: 2, twirl: 1, wall: 3 }, comboBonus: 2, // + per extra trick in the same jump
    payGap: 5, // s between paid tricks on foot (no coin farming by jumping on the spot)
    popMs: 1400, // trick name on screen
    car: {
      flipRate: 6, rollRate: 7, // rad/s while holding gas/brake or the horn in the air
      cleanDeg: 40, perfectDeg: 16, roofDeg: 115, // landing: wheels down / perfect / on the roof
      coins: { flip: 4, roll: 4 }, perfect: 2, // perfect landing multiplies
      tumbleTime: 1.3, tumbleHop: 1.1, // roof landing: hop and roll back onto the wheels
      names: { flip: '¡Mortal!', back: '¡Mortal atrás!', roll: '¡Tirabuzón!', spin: '¡Trompo!', two: '¡Tornado!', three: '¡Locura total!' },
    },
    sequenceWindow: 4, // s to enter a 5-step secret
    secretReward: 25, // coins the first time you find each secret
    moon: { height: 55, fall: 4.2, glide: 3.2, camera: 2.2, colors: ['#75AADB', '#FFFFFF'], sun: '#F6B40E' },
    giant: { scale: 5, time: 20, grow: 1.5, speed: 2.2, scareRadius: 28, stepEvery: 0.45, taps: 5, tapRadius: 6, tapRange: 160, camera: 3.2 },
    turbo: { honks: 3, window: 1.6, arm: 1.2, time: 3, boost: 1.55, flame: '#FF8A1A', core: '#FFE14D' },
    mega: { length: 2.2, height: 2.6, width: 1.4, runUp: 70, landing: 90, color: '#C8402E' }, // × a normal ramp; hidden, far out
  },

  // Goal board (🎯 Objetivos): `slots` goals at a time; on = the game event that counts; never-done goals come first
  goals: {
    slots: 3,
    list: [
      { id: 'coins', on: 'coin', count: 10, reward: 5, icon: '🟡', text: 'Juntá 10 monedas', short: 'Monedas', tip: 'Están por todo el pueblo: pasá por encima' },
      { id: 'tower', on: 'tower', count: 1, reward: 5, icon: '⛪', text: 'Subí a la torre de la Basílica', short: 'Torre', tip: 'Andá a la puerta grande (⛪ en el mapa)' },
      { id: 'five', on: 'five', count: 3, reward: 6, icon: '✋', text: 'Chocá los cinco con 3 personas', short: 'Chocar', tip: '☰ Menú → Chocar, al lado de alguien' },
      { id: 'drive', on: 'drive', count: 3, reward: 10, icon: '🚗', text: 'Manejá 3 vehículos distintos', short: 'Vehículos', tip: 'Acercate a un auto, moto o colectivo y tocá Subir' },
      { id: 'train', on: 'train', count: 1, reward: 6, icon: '🚂', text: 'Paseá en el trencito', short: 'Trencito', tip: 'Para frente a la Basílica (🚂 en el mapa)' },
      { id: 'paint', on: 'paint', count: 1, reward: 6, icon: '🎨', text: 'Pintá un vehículo', short: 'Pintar', tip: 'Entrá manejando al taller (🎨 en el mapa) y frená' },
      { id: 'dance', on: 'dance', count: 1, reward: 4, icon: '💃', text: 'Bailá cerca de la gente', short: 'Bailar', tip: '☰ Menú → Bailar, al lado de gente' },
      { id: 'dog', on: 'dog', count: 1, reward: 5, icon: '🐶', text: 'Hacete amigo de un perro', short: 'Perro', tip: '☰ Menú → Silbar, cerca de un perro' },
      { id: 'mission', on: 'mission', count: 1, reward: 8, icon: '❗', text: 'Ayudá a alguien con un ❗', short: 'Ayudar', tip: 'Gente con ❗ te pide un viaje o una entrega' },
      { id: 'race', on: 'race', count: 1, reward: 8, icon: '🏁', text: 'Terminá la vuelta a la plaza', short: 'Carrera', tip: 'Pasá por el arco a cuadros (🏁 en el mapa)' },
      { id: 'sticker', on: 'sticker', count: 2, reward: 8, icon: '📒', text: 'Encontrá 2 figuritas', short: 'Figuritas', tip: '☰ Menú → Álbum tiene pistas' },
      { id: 'fire', on: 'fire', count: 1, reward: 12, icon: '🔥', text: 'Apagá un incendio', short: 'Incendio', tip: 'Subí a la autobomba en el cuartel (🚒 en el mapa)' },
      { id: 'stunt', on: 'stunt', count: 1, reward: 6, icon: '🚀', text: 'Saltá con una rampa', short: 'Rampa', tip: 'Rampas en estacionamientos y parques (🔶 en el mapa)' },
      { id: 'spin', on: 'spin', count: 1, reward: 10, icon: '🌀', text: 'Dá una vuelta en el aire', short: 'Vuelta', tip: 'En el aire, girá el volante hasta dar la vuelta' },
      { id: 'buy', on: 'buy', count: 1, reward: 4, icon: '🎩', text: 'Comprá algo en la tienda', short: 'Tienda', tip: 'Entrá caminando al taller de pintura' },
      { id: 'coins2', on: 'coin', count: 25, reward: 12, icon: '💰', text: 'Juntá 25 monedas', short: 'Monedas', tip: 'Manejando por las calles también se juntan' },
      { id: 'five2', on: 'five', count: 8, reward: 12, icon: '🙌', text: 'Chocá los cinco con 8 personas', short: 'Chocar', tip: 'Cada persona del pueblo vale una vez' },
    ],
  },

  // First-time tour (phone / desk: different wording for touch or keyboard)
  tour: {
    steps: [
      { phone: '¡Bienvenid@ a Luján! Caminá con el dedo en la izquierda de la pantalla y mirá arrastrando a la derecha.',
        desk: '¡Bienvenid@ a Luján! Caminá con WASD (Shift corre) y hacé clic para mirar con el mouse.' },
      { phone: 'El botón grande de acción cambia según dónde estés: subir a un auto, a la torre, al trencito, chocar los cinco…',
        desk: 'La tecla E hace la acción de donde estés: subir a un auto, a la torre, al trencito, chocar los cinco…' },
      { text: 'El mapa de arriba muestra lugares: ⛪ la torre · 🎨 el taller · 🚒 los bomberos · 🚂 el trencito · ❗ gente que necesita ayuda.' },
      { phone: 'En ☰ Menú tenés gestos, frases, el álbum de figuritas y más.', desk: 'En ☰ Menú (tecla Q) tenés gestos, frases, el álbum de figuritas y más.' },
      { text: '🎯 Arriba a la izquierda está tu próximo objetivo. Cada uno te da monedas para la tienda. ¡A jugar!' },
    ],
  },

  // Stickers (figuritas) hidden around town; the album (📒 / B) shows what you found and hints for the rest
  stickers: {
    reach: 1.6, // m
    reward: 3, albumReward: 50,
    list: [
      { id: 'basilica', icon: '⛪', name: 'Basílica', at: 'basilicaBack', hint: 'Detrás de la Basílica' },
      { id: 'belgrano', icon: '🐎', name: 'Belgrano a caballo', at: 'monument', hint: 'Al pie del monumento' },
      { id: 'bomberos', icon: '🚒', name: 'Bomberos', at: 'fireStation', hint: 'En el cuartel de bomberos' },
      { id: 'pintura', icon: '🎨', name: 'Taller de pintura', at: 'paintShop', hint: 'Dentro del taller de pintura' },
      { id: 'trencito', icon: '🚂', name: 'Trencito', at: 'trainStop', hint: 'Donde para el trencito' },
      { id: 'mate', icon: '🧉', name: 'Mate', at: 'park', hint: 'En el medio del parque' },
      { id: 'alfajor', icon: '🍪', name: 'Alfajor', at: 'far', hint: 'Lejos, por las calles del pueblo' },
      { id: 'empanada', icon: '🥟', name: 'Empanada', at: 'far', hint: 'Lejos, por las calles del pueblo' },
      { id: 'futbol', icon: '⚽', name: 'Fútbol', at: 'far', hint: 'Lejos, por las calles del pueblo' },
      { id: 'gaucho', icon: '🤠', name: 'Gaucho', at: 'far', hint: 'Lejos, por las calles del pueblo' },
      { id: 'dulce', icon: '🍯', name: 'Dulce de leche', at: 'far', hint: 'Lejos, por las calles del pueblo' },
      { id: 'tower', icon: '🔔', name: 'Campanas', at: 'tower', hint: 'Arriba de la torre' },
    ],
  },

  // Dogs in the plaza and parks; whistle (G / 🐶) and the nearest one follows you
  dogs: {
    count: 6,
    sizes: [1, 0.8, 1.15, 0.9, 1.05, 0.75],
    coats: ['#C8A165', '#3B2F2A', '#E9E2D4', '#8B5A2B', '#D9C29A', '#5C5C5C'],
    radius: 0.3, walk: 1.1, run: 6.5, // m/s
    wander: 14, // m around their home
    hearing: 45, // m: how far a whistle reaches
    followGap: 1.8, // m behind you
    lost: 45, // m: further than this, it catches up at once
    firstFriend: 5, // coins
  },

  // Team challenges in a room (races/team.js): the same challenge for everyone, done together
  team: {
    kinds: ['fire', 'coins', 'fives', 'train', 'meet'],
    reward: 15, // coins for everyone
    pause: 15, // s before the next challenge
    fireSeconds: 9, fireRadius: 260, // seconds of water from everyone's hoses; fire within this far of the plaza
    coins: 30, fives: 3,
    meetRadius: 12, meetColor: '#7CE0A3',
    meetSpots: [
      { name: 'el monumento', at: [10, 6] },
      { name: 'el taller de pintura', at: [-100.7, 165.3] },
      { name: 'el cuartel de bomberos', at: [-12, 228] },
      { name: 'la arcada (recova)', at: [30, -80] },
    ],
  },

  // Mancha (tag) in a room
  mancha: {
    reach: 1.3, // m to tag someone
    immune: 3, // s after getting it before you can pass it on
    ring: 0.75, color: '#FF3B30',
  },

  // Quick chat: fixed phrases only (no typing), shown as a bubble over your head for everyone in the room
  chat: {
    phrases: ['¡Hola!', '¡Vení!', '¡Seguime!', '¡Carrera!', 'Jajaja', '¡Mirá!', '¡Gracias!', '¡Subite!', '¡Esperame!', '¡Chau!'],
    bubbleTime: 3.5, // s
    bubbleHeight: 0.55, // m
  },

  // Riding as a passenger in a friend's vehicle (not on motos or bikes)
  ride: {
    reach: 1.6, // m from the vehicle to get in
    exitMaxSpeed: 3, // m/s: the driver has to slow down to let you out
  },

  // Automatic speed mode (ui/quality.js): measured over `window` s; `slowWindows` slow windows in a row -> one level down
  quality: {
    storageKey: 'lujan-quality',
    warmup: 6, window: 2, minFps: 26, slowWindows: 3,
    // pixels: × the normal pixel ratio; far: view distance (m); fog: density; people/traffic: share of the normal numbers
    levels: [
      { name: 'alta', pixels: 1, far: 2600, fog: 0.00095, people: 1, traffic: 1 },
      { name: 'media', pixels: 0.8, far: 900, fog: 0.0019, people: 0.7, traffic: 0.75 },
      { name: 'baja', pixels: 0.65, far: 600, fog: 0.003, people: 0.45, traffic: 0.55 },
    ],
  },

  // New version check: version.json (must match `version` above) is fetched now and then
  update: { checkEveryS: 300 },

  // Mini-map (top-left): turns with the camera; places you can go into are pinned to the edge when far
  minimap: {
    size: 140, // px on screen
    range: 110, // m from the center to the edge
    hz: 12, // redraws per second
    bakeScale: 1.0, // pixels per meter of the town image (drawn once)
    colors: { street: '#55585C', building: '#8E8579', basilica: '#B5AFA3', coin: '#F2C230', friend: '#3D9BE9', you: '#E0352B' },
  },

  // Emotes (keys 1-4 or the buttons top-right while walking). Townspeople react: they wave back,
  // clap when you dance, and give you a high five.
  emotes: {
    list: ['wave', 'dance', 'clap', 'five'],
    icons: ['👋', '💃', '👏', '✋'],
    labels: ['Saludar', 'Bailar', 'Aplaudir', 'Chocar los cinco'],
    short: ['Saludar', 'Bailar', 'Aplaudir', 'Chocar'], // menu buttons
    duration: { wave: 2.4, dance: 7, clap: 2.6, five: 3.5 },
    danceMove: 1.75, // s per dance move: disco, chicken, spin, jumping jacks // s (moving cancels any of them)
    fiveReach: 2.6, // m: who's close enough for a high five
    npcFiveSlapAt: 0.6, // s after raising the hand, a townsperson's hand meets yours
    afterSlap: 0.7, // s the hands stay up after the slap
    reactRadius: 14, // m: townspeople this close may react to a wave or a dance
    reactChance: 0.6,
    danceAlong: 0.5, // when you dance, this share of the reacting townspeople dance too (the rest clap)
    reactDelay: 0.7, // s: up to this long before they react
    turnRate: 8, // 1/s: turning to face the one you high-five
    burst: { count: 10, time: 0.45, speed: 2.2, size: 0.09, color: '#FFE27A' },
  },

  // Coins around town (each player has their own, saved on the device). Same spots for everyone.
  coins: {
    seed: 20251207,
    sidewalk: 70, plaza: 22, park: 26, street: 45, // how many in each kind of place
    maxRadius: 430, // m from the monument
    minSpacing: 9, // m between coins
    respawnMin: 10, // minutes until a collected coin comes back
    value: 1,
    towerValue: 10, // the big coin on top of the Basílica tower (collected by going up)
    towerScale: 3,
    radius: 0.32, thick: 0.07, height: 1.0, // m (height: center above the ground)
    reach: 0.9, // m: on foot, how close counts as touching it
    spin: 2.5, bob: 0.1,
    color: '#F2C230', emissive: '#4A3500',
    burstColor: '#FFE27A',
  },

  // Coins for things you do (each once, except high fives)
  rewards: {
    storageKey: 'lujan-wallet-v1',
    highFiveNpc: 1, // each townsperson once
    highFiveFriend: 2, // each friend at most every friendCooldown s
    friendCooldown: 20,
    newPaint: 5, // first time you use each color
    newVehicle: 10, // first time you drive each kind
    firstTower: 20, // first time up the tower (plus the tower coin)
    kindNames: {
      own: 'tu auto', car: 'auto', taxi: 'taxi', pickup: 'camioneta', moto: 'moto', bike: 'bici',
      bus: 'colectivo', ambulance: 'ambulancia', truck: 'camión', garbage: 'camión de basura', firetruck: 'autobomba',
    },
  },

  // Shop at the paint booth: special paints (driving in) and hats (walking in)
  shop: {
    paints: [
      { hex: '#E8B931', name: 'Dorado', price: 30 },
      { hex: '#C9CDD2', name: 'Plateado', price: 25 },
      { hex: '#E77FB0', name: 'Rosa', price: 15 },
      { hex: '#8FD14F', name: 'Verde lima', price: 15 },
      { hex: '#8A5CC9', name: 'Violeta', price: 15 },
      { hex: '#F07F2D', name: 'Naranja', price: 15 },
      { hex: '#38C7C9', name: 'Turquesa', price: 20 },
    ],
    // index + 1 is the hat number (0 = none); see Character.setHat
    hats: [
      { id: 'boina', name: 'Boina', price: 15, color: '#1F2A44' },
      { id: 'sombrero', name: 'Sombrero', price: 25, color: '#7A5532' },
      { id: 'galera', name: 'Galera', price: 40, color: '#1A1A1A', band: '#B8312F' },
      { id: 'corona', name: 'Corona', price: 80, color: '#E8B931' },
      { id: 'gorro', name: 'Gorro de lana', price: 12, color: '#C62828' },
      { id: 'cotillon', name: 'Gorrito de fiesta', price: 10, color: '#8A5CC9' },
    ],
    // one accessory at a time; index + 1 is the extra number (0 = none); see Character.setExtra
    extras: [
      { id: 'anteojos', name: 'Anteojos de sol', price: 10 },
      { id: 'bufanda', name: 'Bufanda', price: 10, color: '#2F6FB0' },
      { id: 'mochila', name: 'Mochila', price: 15, color: '#E07B2A' },
      { id: 'camiseta', name: 'Camiseta albiceleste', price: 25 },
      { id: 'capa', name: 'Capa', price: 35, color: '#B8312F' },
    ],
    // your own car only (bits sent to friends): 1 spoiler, 2 stripes, 4 neon
    carMods: [
      { id: 'aleron', name: 'Alerón', price: 20, bit: 1 },
      { id: 'franjas', name: 'Franjas', price: 15, bit: 2 },
      { id: 'neon', name: 'Neón', price: 30, bit: 4, color: '#2EE6FF' },
    ],
  },

  // Basílica lookout: walk to the front door, go up the north-front tower and look over the town
  tower: {
    doorOut: 4, // the door spot is this far in front of the facade (m)
    reach: 6, // how close to the door spot the player must be
    eye: 1.7, // eye height above the tower top
    edgeInset: 0.6, // stand this far inside the tower's front edge
    pitchMinDeg: -70,
    pitchMaxDeg: 25,
    startPitchDeg: -18,
    fovMin: 18, // zoomed in (binoculars)
    zoomRate: 40, // degrees of FOV per second while zooming
    mouseSensitivity: 0.0022,
    touchSensitivity: 0.004,
  },

  // Fire station (cuartel de bomberos) on the corner of 9 de Julio and Bartolomé Mitre: take the fire truck,
  // spray water (F / 💧) and put out fires that break out around town
  fireStation: {
    at: [-15, 235], angleDeg: 196.7, // lot center; local +X points at 9 de Julio (the doors face it)
    building: { x0: -10.5, x1: -0.8, width: 17, height: 7.5, tower: 13 },
    truckAt: 4.6, // local x where the truck is parked (facing the street)
    returnAfter: 90, // s the truck is left away from the station before it goes back
    colors: { brick: '#A8382B', trim: '#EFE9DC', door: '#7A1F18', roof: '#5E5A55', light: '#FF3B30' },
    water: { drops: 160, speed: 19, up: 5.5, life: 1.3, rate: 120, size: 0.22, color: '#9FD3FF', reach: 24, coneDeg: 22 },
    // fires only break out when you're near the station or driving the fire truck (no surprise interruptions)
    fire: { every: [45, 110], radius: [60, 260], putOut: 4.5, reward: 25, flames: 14, smoke: 10, nearStation: 120 },
  },

  // Trencito turístico: a little road train round the plaza, stopping by the Basílica (timetable from the clock)
  trencito: {
    speed: 2.6, // m/s on average while moving (eased: up to twice that mid-way)
    stopTime: 15, // s at the stop
    wagons: 3, spacing: 5.0, // m between cars
    cornerRadius: 10,
    radius: 1.15, // collision circles
    boardReach: 2.6, boardSpeed: 1.2, // m, m/s
    seatY: 1.06, // bench height in a wagon
    firstRide: 10, // coins
    colors: { loco: '#2E7D4F', wagon: '#F2C14E', trim: '#B8312F', roof: '#B8312F' },
  },

  // Drive-through paint shop on the parking lot behind the Basílica (on Bartolomé Mitre)
  paintShop: {
    at: [-100.7, 165.3], // center of the booth
    angleDeg: 18, // booth axis (drive-through direction), degrees from +X toward +Z: parallel to the street
    length: 15,
    width: 7.6,
    height: 5.4, // clear height inside (fits a colectivo)
    wall: 0.4,
    roof: 0.4,
    overhang: 0.6,
    maxSpeed: 1.2, // m/s: slow enough inside to get the color menu
    duration: 3.2, // s of brushes and spray
    rollerRadius: 0.45,
    rollerSpin: 9, // rad/s while painting
    mist: 18, // spray puffs around the vehicle
    colors: { wall: '#E8DCC2', trim: '#2F4A7A', floor: '#5C6670', roller: '#3D7CC9', frame: '#8A939B', door: '#D9A55B' },
  },

  recova: {
    floorY: 0.17,
    archBay: 3.6, // target bay width
    pierWidth: 0.7,
    springHeight: 2.9,
    arcadeHeight: 4.6, // top of the ground-floor arcade
    upperHeight: 8.4, // top of upper floor wall
    parapet: 0.8,
    wallThickness: 0.5,
    minEdge: 2.5, // edges shorter than this get a plain wall
    curveSegments: 5,
    shutterSize: [1.1, 2.0],
  },

  monument: {
    plinth: [9, 0.4, 9],
    base: [5.5, 1.2, 4],
    pedestal: [3.2, 4.2, 2.2],
    corniche: [3.6, 0.4, 2.6],
    horseScale: 1.6,
  },

  fountain: { rimHeight: 0.5, waterInset: 0.85 },

  streetTrees: {
    spacing: 15,
    fromCurb: 1.1,
    cornerClear: 8,
    radius: [1.8, 2.6],
    height: [6.5, 9],
  },

  props: {
    lampSpacing: 16,
    lampInset: 2.5,
    lampHeight: 4.2,
    treeSpacing: 14, // grid step for plaza trees on grass
    treeRadius: [2.4, 3.6],
    treeHeight: [6, 9],
    treeMaxCount: 400,
    treeWayClear: 1.5, // m: park trees stay this far from the edge of streets and paths
    treeAreaRadius: 450, // only plant trees in grass areas this close to origin
  },

  player: {
    spawn: { x: 25, z: -25 }, // in the plaza; starts facing the Basílica
    height: 1.75,
    radius: 0.3, // collision circle
    walkSpeed: 1.6,
    runSpeed: 5.5, // Shift, the Correr button, or the joystick pushed to the edge
    runJoystick: 0.85, // joystick past this fraction of its radius = run
    jumpHeight: 0.9, // m (Espacio / Saltar)
    jumpGravity: 22, // m/s² (snappier than real)
    airControl: 0.35, // steering in the air, as a fraction of on-ground control
    jumpPose: { armL: -2.3, armR: -2.3, legL: -0.7, legR: 0.25 },
    accel: 10, // velocity smoothing (1/s)
    turnRate: 10, // heading smoothing (1/s)
    stepRate: 14, // how fast y follows curbs (1/s)
    strideLength: 1.4, // meters per full leg cycle at walk
    walkSwingDeg: 28,
    runSwingDeg: 55,
    bob: 0.04,
    runLeanDeg: 8,
    colors: {
      skin: '#C68B5E',
      hair: '#2B1D14',
      shirts: ['#B8312F', '#2F4A7A', '#3F5B45', '#D9A55B', '#EDE6D6'],
      jeans: '#3A4E6E',
      shoes: '#2A2522',
    },
    shadow: { radius: 0.45, opacity: 0.3 },
  },

  followCam: {
    distance: 4,
    pivotHeight: 1.55, // orbit around this point above the feet
    startPitchDeg: 8, // ≈ 2 m above the ground at 4 m distance
    minPitchDeg: -10,
    maxPitchDeg: 60,
    mouseSensitivity: 0.0022,
    touchSensitivity: 0.005,
    wallMargin: 0.45, // keep the camera this far in front of a wall (> near plane)
    minDistance: 0.05, // may come right up to the head when backed against a wall
    hidePlayerBelow: 0.7, // hide the character when the camera is this close (avoid seeing inside it)
    returnRate: 3, // how fast it moves back out after a pull-in (1/s)
    groundClearance: 0.3,
  },

  car: {
    spawnNear: { x: 50, z: 0 }, // parked at the nearest curb to this point (plaza east side)
    color: '#B8312F', // red; style.md also allows white, #2F4A7A, beige
    size: { length: 4.3, width: 1.75, height: 1.45 },
    wheelbase: 2.6,
    track: 1.58, // tires sit flush with the body sides
    wheelRadius: 0.32,
    wheelWidth: 0.22,
    wheelSides: 10,
    topSpeed: 19.4, // m/s (70 km/h)
    reverseTopSpeed: 4.2, // m/s (15 km/h)
    accel: 2.8, // m/s²
    reverseAccel: 2.0,
    brake: 8.0,
    coast: 1.5,
    handbrakeDecel: 4.0,
    maxSteerDeg: 32,
    steerAtTopSpeed: 0.4, // fraction of max steering left at top speed
    steerInTime: 0.15, // s to full lock
    steerOutTime: 0.25, // s back to center
    grip: 12, // lateral velocity damping (1/s): high = little sliding
    handbrakeGrip: 1.5,
    handbrakeYawBoost: 1.35,
    impactSpeedLoss: 0.5, // fraction of speed lost on a wall hit (plus the part going into the wall)
    collisionCircles: [-1.35, 0, 1.35], // circle centers along the body (m from center)
    collisionRadius: 0.875,
    suspensionRate: 10, // how fast body height/pitch follow the ground (1/s)
    enterDistance: 3.0, // from the driver door
    exitMaxSpeed: 1.39, // m/s (5 km/h)
    doorOffset: { x: 0.95, z: 0.25 }, // driver door (left side) in car space; +X = left, +Z = forward
    exitOffset: 1.5, // how far out from the center line the player appears
    lightColors: { head: '#FFF6D8', tail: '#C0201A' },
    trim: '#2B2B2B',
    shadow: { width: 2.2, length: 4.9, opacity: 0.32 },
  },

  // Every vehicle you can drive: overrides on top of CONFIG.car (handling) and CONFIG.chaseCam (camera).
  // Size, collision circles and colors come from CONFIG.npc.kinds[kind] (the same models drive in traffic).
  drive: {
    enterReach: 1.3, // m from a vehicle's body to get in
    takeMaxSpeed: 4, // m/s: a traffic vehicle must be this slow (or stopped) to take over
    maxBorrowed: 3, // vehicles you left somewhere stay parked; older ones go back to traffic (out of sight)
    kinds: {
      car: {},
      taxi: {},
      pickup: { topSpeed: 17, accel: 2.4, wheelbase: 3.1, track: 1.62, cam: { distance: 7 } },
      bus: {
        topSpeed: 12.5, accel: 1.3, brake: 5, wheelbase: 6.2, track: 2.1, maxSteerDeg: 40, steerAtTopSpeed: 0.55,
        grip: 10, cam: { distance: 14, pivotHeight: 3.2 },
      },
      ambulance: { topSpeed: 20, accel: 3.0, wheelbase: 3.4, track: 1.75, cam: { distance: 8.5, pivotHeight: 1.9 } },
      truck: { topSpeed: 14, accel: 1.6, brake: 6, wheelbase: 4.2, track: 2.0, maxSteerDeg: 36, cam: { distance: 10.5, pivotHeight: 2.6 } },
      garbage: { topSpeed: 12, accel: 1.3, brake: 6, wheelbase: 4.6, track: 2.0, maxSteerDeg: 36, cam: { distance: 11.5, pivotHeight: 2.8 } },
      firetruck: { topSpeed: 19, accel: 2.4, brake: 7, wheelbase: 4.5, track: 2.05, maxSteerDeg: 36, cam: { distance: 11.5, pivotHeight: 2.8 } },
      moto: {
        twoWheel: true, topSpeed: 22, accel: 4.5, brake: 9, reverseTopSpeed: 1.5, wheelbase: 1.35, track: 0,
        maxSteerDeg: 30, steerAtTopSpeed: 0.3, grip: 14, handbrakeGrip: 3, cam: { distance: 5, pivotHeight: 1.3 },
      },
      bike: {
        twoWheel: true, topSpeed: 8, accel: 1.8, brake: 5, reverseTopSpeed: 1.2, reverseAccel: 1, wheelbase: 1.05, track: 0,
        maxSteerDeg: 35, steerAtTopSpeed: 0.5, grip: 14, handbrakeGrip: 3, cam: { distance: 4.5, pivotHeight: 1.2 },
      },
    },
    maxLeanDeg: 30, // two-wheelers lean into turns
  },

  chaseCam: {
    distance: 6.5,
    pivotHeight: 1.2,
    basePitchDeg: 11.5, // ≈ 2.5 m above the ground at 6.5 m
    lookAhead: 3,
    followRate: 5, // yaw smoothing behind the car (1/s)
    recenterDelay: 1.5, // s without look input before it swings back behind
    recenterRate: 2,
    fovMin: 60,
    fovMax: 70,
    mouseSensitivity: 0.0022,
    touchSensitivity: 0.005,
    minPitchDeg: -5,
    maxPitchDeg: 50,
    wallMargin: 0.45,
    minDistance: 0.3, // never stay inside a wall when the view is blocked at the car's side
  },

  // NPC traffic and people. They only exist in a ring around the player and respawn out of view.
  npc: {
    counts: { car: 7, taxi: 2, pickup: 2, moto: 4, bike: 4, bus: 2, ambulance: 1, truck: 1, garbage: 1, people: 36 },
    vehicleSpawn: [60, 180], // m from the player (respawns happen out of view)
    vehicleDespawn: 230,
    peopleSpawn: [20, 85],
    peopleDespawn: 110,
    stuckRespawn: 25, // s without moving: respawn (only when out of view)

    // lanes: driving on the right
    laneRightFrac: 0.25, // two-way street: lane center this fraction of the width right of the center line
    oneWayRight: 1.2, // one-way street: lane center this far right of the center line (m)
    curbClear: 0.6, // keep this far from the curb (m)
    narrowWidth: 7.5, // streets this narrow (living streets) are slow
    narrowSpeed: 4.5, // m/s
    turnSpeed: 4.2, // m/s through a 90° corner
    cornerTrim: 1.2, // turns start this far before the crossing street's curb (m)
    straightBias: 2, // weight of going straight vs. turning at a crossing
    followGap: 2.2, // m kept to whatever is ahead when stopped
    lookAhead: { base: 7, perSpeed: 1.4 }, // m scanned ahead: base + speed × perSpeed
    passAfter: 2.0, // s stopped behind the player's car/the player before squeezing past
    passMaxShift: 1.6, // m sideways when squeezing past
    passMaxShiftWide: 2.6, // ...past a bus at its stop or (ambulance) traffic making way
    lockApproach: 5, // m before a crossing where a vehicle asks for it (one vehicle per crossing)
    gridlockAfter: 12, // s: two vehicles stuck on each other this long ignore each other (rare jams)
    lockHoldMax: 4, // s: a vehicle stopped before a crossing it reserved gives it up
    pedMargin: 1.0, // m: extra side margin for people on a crossing (they may step into the path)

    kinds: {
      car: {
        length: 4.2, width: 1.72, height: 1.42, speed: [8, 11], accel: 2.2, decel: 4.5,
        circles: [-1.3, 0, 1.3], radius: 0.86, laneShift: 0,
        colors: ['#EDE6D6', '#D6D7D3', '#2F4A7A', '#8A8F94', '#C9B58E', '#3F5B45', '#7A2E2A', '#2B2B2B', '#9DB3C4', '#E3DCC2'],
      },
      pickup: {
        length: 4.9, width: 1.82, height: 1.62, speed: [7.5, 10], accel: 1.9, decel: 4.2,
        circles: [-1.65, -0.55, 0.55, 1.65], radius: 0.91, laneShift: 0,
        colors: ['#EDE6D6', '#8A8F94', '#2B2B2B', '#5B6B4E', '#7A2E2A', '#C9B58E'],
      },
      moto: {
        length: 2.0, width: 0.75, height: 1.1, speed: [9, 12.5], accel: 3.5, decel: 6,
        circles: [-0.5, 0.5], radius: 0.42, laneShift: 0.9,
        colors: ['#B8312F', '#1F1F1F', '#2F4A7A', '#D9D9D9', '#C77D2A'],
      },
      bike: {
        length: 1.75, width: 0.6, height: 1.05, speed: [4, 5.5], accel: 1.2, decel: 3,
        circles: [-0.45, 0.45], radius: 0.35, laneShift: 1.6,
        colors: ['#2F6FA8', '#B8312F', '#3F7A3A', '#D9A55B', '#2A2A2A', '#EDE6D6'],
      },
      // Buenos Aires style taxi: black with a yellow roof (roof and sign are fixed parts of the model)
      taxi: {
        length: 4.2, width: 1.72, height: 1.42, speed: [8, 11], accel: 2.2, decel: 4.5,
        circles: [-1.3, 0, 1.3], radius: 0.86, laneShift: 0,
        colors: ['#1C1C1C'], stops: { every: [120, 260], time: [2, 4] }, // pulls over now and then
      },
      // colectivo: prefers the main streets, stops every couple of blocks
      bus: {
        length: 11.5, width: 2.5, height: 3.1, speed: [6.5, 8.5], accel: 1.0, decel: 3.5,
        circles: [-4.6, -2.3, 0, 2.3, 4.6], radius: 1.28, laneShift: 0, mainStreets: true,
        colors: ['#2F6FA8', '#C9302C', '#E3B23C', '#3F7A3A'], stops: { every: [170, 260], time: [4, 7] },
      },
      // ambulance: faster, flashing lights; traffic ahead pulls aside and lets it pass
      ambulance: {
        length: 5.4, width: 2.0, height: 2.5, speed: [11, 13.5], accel: 3.0, decel: 6,
        circles: [-1.7, -0.55, 0.55, 1.7], radius: 1.0, laneShift: 0, siren: true,
        colors: ['#F4F4F2'],
      },
      truck: { // delivery truck: colored cab, white box
        length: 7.0, width: 2.3, height: 3.0, speed: [6.5, 9], accel: 1.2, decel: 3.5,
        circles: [-2.6, -1.3, 0, 1.3, 2.6], radius: 1.15, laneShift: 0,
        colors: ['#EDE6D6', '#2F4A7A', '#C77D2A', '#7A2E2A'],
      },
      garbage: { // garbage truck: slow, stops often
        length: 8.0, width: 2.4, height: 3.2, speed: [5, 7], accel: 1.0, decel: 3.5,
        circles: [-3.0, -1.5, 0, 1.5, 3.0], radius: 1.2, laneShift: 0,
        colors: ['#E8E4DA'], stops: { every: [60, 130], time: [3, 5] },
      },
      firetruck: { // only at the fire station (not in traffic)
        length: 8.2, width: 2.45, height: 3.0, speed: [6, 9], accel: 1.2, decel: 3.5,
        circles: [-3.1, -1.55, 0, 1.55, 3.1], radius: 1.22, laneShift: 0, siren: true,
        colors: ['#C62828'],
      },
    },
    mainStreetBias: 6, // buses: how much more likely to turn into a main street than a side street
    mainStreetKinds: ['primary', 'secondary', 'tertiary'],
    yieldTo: { look: 22, shift: 1.0, speed: 3 }, // ambulance behind you within `look` m: move `shift` m right, slow down
    sirenColors: ['#D9241C', '#2F6FE0'],
    sirenHz: 3, // light flashes per second
    helmet: '#26282B',
    vehicleTrim: '#2B2B2B',
    tire: '#1E1E1E',

    people: {
      radius: 0.3,
      height: [1.58, 1.88],
      walkSpeed: [0.95, 1.45], // m/s
      idleFraction: 0.18, // standing around instead of walking
      crossChance: 0.4, // at a corner: chance to cross the street instead of turning along the block
      crossClear: 20, // wait at the curb while a moving vehicle is this close to the crossing (m)
      crossBlocked: 1.2, // ...or while a stopped vehicle's body is within this of it (m)
      yieldAfter: 3, // s: a vehicle that has waited this long near a crossing goes first...
      yieldDistance: 10, // ...if it is this close to it (m)
      crossGiveUp: 15, // s waiting before picking another way
      fleeTime: 3.5, // s a driver whose vehicle you took runs off before calming down
      fleeSpeed: 3.8, // m/s
      minNetworkNodes: 12, // sidewalk pieces smaller than this (cut off by walls) get no people
      stride: 1.3,
      swingDeg: 26,
      shirts: ['#B8312F', '#2F4A7A', '#3F5B45', '#D9A55B', '#EDE6D6', '#8E6CC4', '#C77D2A', '#6B8FB3', '#D6D7D3', '#7A2E2A', '#2B2B2B'],
      pants: ['#3A4E6E', '#2B2B2B', '#5A4632', '#8A8F94', '#2F3B52', '#C9B58E'],
      skins: ['#C68B5E', '#E0B08A', '#A9714A', '#8A5A3B', '#EBC4A0'],
      hair: ['#2B1D14', '#1A1410', '#5A3A22', '#8C8C8C', '#B8894E'],
    },
    shadowOpacity: 0.28,
  },

  // Hit by a car: fly, land, get up (src/player/knockback.js). Applies to pedestrians and players.
  knockback: {
    minSpeed: 2.5, // m/s (9 km/h): slower cars just push people aside
    carry: 0.75, // share of the car's velocity the person flies with
    push: 2.0, // m/s away from the car
    up: 4.0, // m/s upward, plus upPerSpeed × car speed
    upPerSpeed: 0.3,
    maxUp: 10,
    spin: 5, // rad/s tumbling, plus spinPerSpeed × car speed
    spinPerSpeed: 0.35,
    gravity: 9.8,
    bounce: 0.35, // one small bounce on landing
    minBounce: 2.5, // m/s falling speed needed to bounce
    groundFriction: 5, // slide to a stop after landing (1/s)
    downTime: 1.3, // s lying on the back
    getUpTime: 0.8, // s standing up
    lyingLift: -0.85, // m: lowers the turning point (≈1 m up) so a lying body rests on the ground
    pivot: 1.0, // m above the feet the body tumbles around (for a 1.75 m person)
    cooldown: 0.6, // s after getting up before the next launch
  },

  // Lobby: what a player can pick. A look is stored/sent as indices into these lists.
  avatar: {
    skins: ['#EBC4A0', '#E0B08A', '#C68B5E', '#A9714A', '#8A5A3B', '#5E3B26'],
    hairColors: ['#1A1410', '#2B1D14', '#5A3A22', '#B8894E', '#D9C27A', '#8C8C8C', '#B8312F'],
    hairStyles: ['short', 'long', 'bald', 'cap'],
    hairStyleNames: ['Corto', 'Largo', 'Rapado', 'Gorra'],
    shirts: ['#B8312F', '#2F4A7A', '#3F5B45', '#D9A55B', '#EDE6D6', '#8E6CC4', '#C77D2A', '#6B8FB3', '#2B2B2B', '#E07A9A'],
    pants: ['#3A4E6E', '#2B2B2B', '#5A4632', '#8A8F94', '#C9B58E', '#3F5B45'],
    shoes: ['#2A2522', '#EDE6D6', '#7A2E2A', '#2F4A7A'],
    heights: [1.62, 1.75, 1.88],
    heightNames: ['Bajo', 'Medio', 'Alto'],
    carColors: ['#B8312F', '#EDE6D6', '#2F4A7A', '#D9C9A3', '#3F5B45', '#2B2B2B', '#D9A55B', '#6B8FB3'],
    default: { skin: 2, hairColor: 1, hairStyle: 0, shirt: 0, pants: 0, shoes: 0, height: 1, car: 0 },
    nameMax: 16,
    storageKey: 'lujan.player',
  },

  // Multiplayer: rooms go through a public MQTT broker (src/net/net.js); the first one that answers is used
  net: {
    brokers: ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'],
    maxPlayers: 8,
    sendHz: 12, // state updates per second
    interpDelay: 0.2, // s: remote players are shown this far in the past, interpolated
    roomPrefix: 'lujan-plaza-belgrano/v2/', // bump when the messages change (old and new versions can't share rooms)
    codeLetters: 'ABCDEFGHJKLMNPQRSTUVWXYZ', // no I/O (look like 1/0)
    codeLength: 5,
    connectTimeoutMs: 8000,
    roomCheckMs: 2500, // wait this long for the room's marker before deciding it doesn't exist
    playerSpacing: 1.5, // m between spawn points
    carSpacing: 8, // m between players' parked cars along the street
    labelHeight: 2.15, // m above the ground (on foot)
    timeoutS: 15, // s without hearing from a player (or the host) before they're dropped
  },

  ui: { fadeMs: 300, toastMs: 1900, toastQueue: 3 }, // messages wait their turn (at most toastQueue waiting)

  collision: {
    cellSize: 16,
    iterations: 3,
    treeRadius: 0.35,
    lampRadius: 0.2,
    pierRadius: 0.45,
    edgeMargin: 5, // invisible wall this far inside the data box
  },

  flyCam: {
    start: { x: 70, y: 45, z: -170 },
    lookAt: { x: -30, y: 20, z: 90 },
    speed: 22,
    fastSpeed: 70,
    verticalSpeed: 16,
    mouseSensitivity: 0.0022,
    touchLookSensitivity: 0.005,
    minY: 1.7,
    maxY: 450,
    pitchLimitDeg: 85,
    damping: 10, // velocity smoothing (1/s)
    boxMargin: 50, // how far past the data box the camera may go
  },

  touch: {
    joystickRadius: 60,
    deadZone: 0.1,
  },

  debug: { refreshMs: 500 },
};
