// Every tunable value lives here (CLAUDE.md rule 4).

export const CONFIG = {
  dataUrl: 'data/city.json',

  render: {
    maxPixelRatioDesktop: 2,
    maxPixelRatioPhone: 1.5,
    fov: 60,
    near: 0.5,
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
    // phase-1 placeholder buildings
    greyBox: '#B4B2AD',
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

  fog: { density: 0.00095 },
  sky: { radius: 2400, exponent: 0.6 },

  ground: {
    margin: 600, // grass beyond the data box
    // vertical stacking of flat layers (m) + polygonOffset steps to avoid z-fighting
    layers: { grass: 0.02, sidewalk: 0.04, plaza: 0.06, road: 0.08, path: 0.1 },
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

  recova: {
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

  props: {
    lampSpacing: 16,
    lampInset: 2.5,
    lampHeight: 4.2,
    treeSpacing: 14, // grid step for plaza trees on grass
    treeRadius: [2.4, 3.6],
    treeHeight: [6, 9],
    treeMaxCount: 400,
    treeAreaRadius: 450, // only plant trees in grass areas this close to origin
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
