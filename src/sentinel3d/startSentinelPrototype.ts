import {
  ArcRotateCamera,
  Camera,
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  DynamicTexture,
  Engine,
  GlowLayer,
  HemisphericLight,
  ImageProcessingConfiguration,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  PBRMaterial,
  PointLight,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  Texture,
  TransformNode,
  UniversalCamera,
  Vector3,
} from "@babylonjs/core";

export type CoreState = "dormant" | "awakening" | "restored";
export type CameraMode = "walk" | "overview";

export interface SentinelPrototypeOptions {
  initialState?: CoreState;
  initialCamera?: CameraMode;
  onStateChange?: (state: CoreState) => void;
  onCameraChange?: (mode: CameraMode) => void;
}

export interface SentinelPrototypeController {
  setCoreState: (state: CoreState) => void;
  setCameraMode: (mode: CameraMode) => void;
  dispose: () => void;
}

type AnimatedProp = (time: number) => void;

export function startSentinelPrototype(
  canvas: HTMLCanvasElement,
  options: SentinelPrototypeOptions = {},
): SentinelPrototypeController {
  const engine = new Engine(canvas, true, {
    antialias: true,
    preserveDrawingBuffer: false,
    stencil: true,
  });
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.015, 0.018, 0.024, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.017;
  scene.fogColor = new Color3(0.055, 0.075, 0.092);

  const world = createWorld(scene);
  const walkCamera = createWalkCamera(scene, canvas);
  const overviewCamera = createOverviewCamera(scene, canvas);

  setupPostTreatment(scene, [walkCamera, overviewCamera]);

  let activeCamera: CameraMode = options.initialCamera ?? "walk";
  let disposed = false;

  const setCameraMode = (mode: CameraMode) => {
    activeCamera = mode;
    walkCamera.detachControl(canvas);
    overviewCamera.detachControl(canvas);
    const camera = mode === "walk" ? walkCamera : overviewCamera;
    scene.activeCamera = camera;
    camera.attachControl(canvas, true);
    options.onCameraChange?.(mode);
  };

  const setCoreState = (state: CoreState) => {
    world.setState(state);
    options.onStateChange?.(state);
  };

  setCameraMode(activeCamera);
  setCoreState(options.initialState ?? "dormant");

  engine.runRenderLoop(() => {
    if (disposed) return;
    const time = performance.now() / 1000;
    world.update(time);
    keepWalkCameraInBounds(walkCamera);
    scene.render();
  });

  const resize = () => engine.resize();
  window.addEventListener("resize", resize);

  return {
    setCoreState,
    setCameraMode,
    dispose: () => {
      disposed = true;
      window.removeEventListener("resize", resize);
      engine.stopRenderLoop();
      scene.dispose();
      engine.dispose();
    },
  };
}

function createWorld(scene: Scene): {
  setState: (state: CoreState) => void;
  update: (time: number) => void;
} {
  const animated: AnimatedProp[] = [];
  const materials = createMaterials(scene);
  const shadowLight = createLighting(scene);
  const shadowGenerator = new ShadowGenerator(2048, shadowLight);
  shadowGenerator.useBlurExponentialShadowMap = true;
  shadowGenerator.blurKernel = 32;

  createGround(scene, materials);
  createPaths(scene, materials);
  const core = createCore(scene, materials, shadowGenerator, animated);
  createRuinRing(scene, materials, shadowGenerator);
  createDarkwood(scene, materials, shadowGenerator, animated);
  createTemple(scene, materials, shadowGenerator, animated);
  createPyramidDistrict(scene, materials, shadowGenerator, animated);
  createAlchemistHollow(scene, materials, shadowGenerator, animated);
  createArchive(scene, materials, shadowGenerator);
  createAtmosphere(scene, materials);

  return {
    setState: core.setState,
    update: (time) => {
      for (const prop of animated) prop(time);
    },
  };
}

function createMaterials(scene: Scene) {
  const wetStone = pbrMaterial(scene, "wet-stone", "#1f252b", 0.34, 0.02);
  const wetStoneTexture = noiseTexture(scene, "wet-stone-noise", "#1b2026", "#5b6570", 0.14);
  wetStone.albedoTexture = wetStoneTexture;
  wetStoneTexture.uScale = 5;
  wetStoneTexture.vScale = 5;

  const blackStone = pbrMaterial(scene, "black-obelisk", "#080c10", 0.44, 0.08);
  const bronze = pbrMaterial(scene, "aged-bronze", "#7b5b2d", 0.48, 0.45);
  const gold = pbrMaterial(scene, "rune-gold", "#d8a84f", 0.32, 0.65);
  const mud = pbrMaterial(scene, "dark-mud", "#15110f", 0.88, 0);
  const mudTexture = noiseTexture(scene, "mud-noise", "#11100d", "#4d3324", 0.22);
  mud.albedoTexture = mudTexture;
  mudTexture.uScale = 9;
  mudTexture.vScale = 9;

  const emberStone = pbrMaterial(scene, "ember-stone", "#2d2018", 0.58, 0.03);
  const emberStoneTexture = noiseTexture(scene, "ember-stone-noise", "#201711", "#66351e", 0.18);
  emberStone.albedoTexture = emberStoneTexture;
  emberStoneTexture.uScale = 4;
  emberStoneTexture.vScale = 4;

  const sand = pbrMaterial(scene, "storm-sand", "#6a5638", 0.92, 0);
  const sandTexture = noiseTexture(scene, "sand-noise", "#5a492e", "#a98a53", 0.17);
  sand.albedoTexture = sandTexture;
  sandTexture.uScale = 8;
  sandTexture.vScale = 8;

  const bark = pbrMaterial(scene, "dead-bark", "#130f0b", 0.86, 0);
  const robe = pbrMaterial(scene, "hooded-robe", "#0b0d12", 0.8, 0);
  const blueRobe = pbrMaterial(scene, "blue-robe", "#123f73", 0.68, 0);
  const cyan = emissiveMaterial(scene, "sentinel-cyan", "#54c8ff", 0.78);
  const cyanStrong = emissiveMaterial(scene, "sentinel-white-blue", "#dff7ff", 1);
  const ember = emissiveMaterial(scene, "ember-orange", "#ff7a24", 0.85);
  const green = emissiveMaterial(scene, "alchemy-green", "#77e46c", 0.75);
  const red = emissiveMaterial(scene, "assassin-red", "#ff3355", 0.9);
  const fog = standardMaterial(scene, "cold-fog", "#9fb8c8", 0.18);
  const glass = standardMaterial(scene, "core-glass", "#8fd8ff", 0.24);

  return {
    wetStone,
    blackStone,
    bronze,
    gold,
    mud,
    emberStone,
    sand,
    bark,
    robe,
    blueRobe,
    cyan,
    cyanStrong,
    ember,
    green,
    red,
    fog,
    glass,
  };
}

function createLighting(scene: Scene): DirectionalLight {
  const hemi = new HemisphericLight("storm-hemisphere", new Vector3(0.2, 1, 0.1), scene);
  hemi.intensity = 0.42;
  hemi.groundColor = new Color3(0.035, 0.035, 0.04);
  hemi.diffuse = new Color3(0.42, 0.52, 0.62);

  const moon = new DirectionalLight("moon-cut", new Vector3(-0.45, -0.82, 0.25), scene);
  moon.position = new Vector3(22, 32, -22);
  moon.intensity = 1.35;
  moon.diffuse = new Color3(0.62, 0.76, 0.95);

  return moon;
}

function createGround(scene: Scene, materials: ReturnType<typeof createMaterials>): void {
  const ground = MeshBuilder.CreateGround("rain-dark-ground", { width: 78, height: 78, subdivisions: 12 }, scene);
  ground.material = materials.mud;
  ground.receiveShadows = true;

  const plaza = MeshBuilder.CreateCylinder(
    "wet-stone-plaza",
    { diameter: 16, height: 0.28, tessellation: 96 },
    scene,
  );
  plaza.position.y = 0.13;
  plaza.material = materials.wetStone;
  plaza.receiveShadows = true;

  for (let i = 0; i < 4; i++) {
    const ring = MeshBuilder.CreateTorus(
      `plaza-rune-ring-${i}`,
      { diameter: 8 + i * 2.2, thickness: 0.045, tessellation: 96 },
      scene,
    );
    ring.position.y = 0.31 + i * 0.012;
    ring.material = i % 2 === 0 ? materials.cyan : materials.gold;
  }
}

function createPaths(scene: Scene, materials: ReturnType<typeof createMaterials>): void {
  const endpoints = [
    new Vector3(0, 0.04, -26),
    new Vector3(25, 0.04, 0),
    new Vector3(4, 0.04, 26),
    new Vector3(-24, 0.04, -14),
    new Vector3(-27, 0.04, 13),
  ];
  for (const endpoint of endpoints) {
    const length = Math.hypot(endpoint.x, endpoint.z);
    const path = MeshBuilder.CreateBox(`sunken-path-${endpoint.x}-${endpoint.z}`, {
      width: 3.1,
      height: 0.05,
      depth: length,
    }, scene);
    path.position = endpoint.scale(0.5);
    path.rotation.y = Math.atan2(endpoint.x, endpoint.z);
    path.material = materials.wetStone;
    path.receiveShadows = true;
  }
}

function createCore(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  shadowGenerator: ShadowGenerator,
  animated: AnimatedProp[],
) {
  const root = new TransformNode("sentinel-core-root", scene);

  const base = MeshBuilder.CreateCylinder("core-stepped-base", { diameter: 5.8, height: 0.7, tessellation: 96 }, scene);
  base.position.y = 0.7;
  base.material = materials.wetStone;
  base.parent = root;
  shadowGenerator.addShadowCaster(base);

  const plinth = MeshBuilder.CreateCylinder("core-inner-plinth", { diameter: 3.2, height: 0.5, tessellation: 96 }, scene);
  plinth.position.y = 1.25;
  plinth.material = materials.blackStone;
  plinth.parent = root;
  shadowGenerator.addShadowCaster(plinth);

  const glass = MeshBuilder.CreateCylinder("core-glass-cylinder", { diameter: 1.85, height: 6.6, tessellation: 48 }, scene);
  glass.position.y = 4.65;
  glass.material = materials.glass;
  glass.parent = root;

  const energy = MeshBuilder.CreateCylinder("core-energy-column", { diameter: 1.15, height: 7.2, tessellation: 36 }, scene);
  energy.position.y = 4.8;
  energy.material = materials.cyan;
  energy.parent = root;

  const innerBeam = MeshBuilder.CreateCylinder("core-white-beam", { diameter: 0.18, height: 8.6, tessellation: 18 }, scene);
  innerBeam.position.y = 4.85;
  innerBeam.material = materials.cyanStrong;
  innerBeam.parent = root;

  const coreLight = new PointLight("core-state-light", new Vector3(0, 4.5, 0), scene);
  coreLight.diffuse = new Color3(0.33, 0.78, 1);
  coreLight.intensity = 0;
  coreLight.range = 22;

  const rings: Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const ring = MeshBuilder.CreateTorus(
      `core-floating-ring-${i}`,
      { diameter: 2.4 + i * 0.55, thickness: 0.035, tessellation: 80 },
      scene,
    );
    ring.position.y = 2.4 + i * 1.08;
    ring.rotation.x = Math.PI / 2 + i * 0.22;
    ring.material = i % 2 === 0 ? materials.cyan : materials.gold;
    ring.parent = root;
    rings.push(ring);
  }

  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI * 2 * i) / 8;
    const x = Math.cos(angle) * 7.4;
    const z = Math.sin(angle) * 7.4;
    const obelisk = createObelisk(scene, materials, x, z, 7 + (i % 2) * 1.4, i % 3 === 0);
    shadowGenerator.addShadowCaster(obelisk);
  }

  const coreParticles = new ParticleSystem("core-blue-motes", 650, scene);
  coreParticles.particleTexture = discTexture(scene, "core-mote-texture", "#bfefff");
  coreParticles.emitter = new Vector3(0, 1.5, 0);
  coreParticles.minEmitBox = new Vector3(-1.1, 0, -1.1);
  coreParticles.maxEmitBox = new Vector3(1.1, 6.6, 1.1);
  coreParticles.color1 = new Color4(0.32, 0.78, 1, 0.86);
  coreParticles.color2 = new Color4(0.9, 0.98, 1, 0.7);
  coreParticles.colorDead = new Color4(0.1, 0.24, 0.36, 0);
  coreParticles.minSize = 0.04;
  coreParticles.maxSize = 0.16;
  coreParticles.minLifeTime = 1.2;
  coreParticles.maxLifeTime = 3.2;
  coreParticles.minEmitPower = 0.2;
  coreParticles.maxEmitPower = 0.8;
  coreParticles.direction1 = new Vector3(-0.12, 0.5, -0.12);
  coreParticles.direction2 = new Vector3(0.12, 1.2, 0.12);
  coreParticles.updateSpeed = 0.012;
  coreParticles.start();

  const stateConfig: Record<CoreState, { alpha: number; beam: number; light: number; emit: number; speed: number }> = {
    dormant: { alpha: 0.12, beam: 0.08, light: 0.4, emit: 10, speed: 0.18 },
    awakening: { alpha: 0.42, beam: 0.42, light: 3.8, emit: 120, speed: 0.52 },
    restored: { alpha: 0.76, beam: 0.82, light: 8.2, emit: 410, speed: 1.05 },
  };

  let currentState: CoreState = "dormant";

  const setState = (state: CoreState) => {
    currentState = state;
    const config = stateConfig[state];
    materials.cyan.alpha = config.alpha;
    materials.cyanStrong.alpha = config.beam;
    coreLight.intensity = config.light;
    coreParticles.emitRate = config.emit;
  };

  animated.push((time) => {
    const config = stateConfig[currentState];
    const pulse = 1 + Math.sin(time * 3.4) * 0.04;
    energy.scaling.x = pulse;
    energy.scaling.z = pulse;
    innerBeam.scaling.x = 0.75 + Math.sin(time * 5.6) * 0.18;
    innerBeam.scaling.z = innerBeam.scaling.x;
    rings.forEach((ring, index) => {
      ring.rotation.y += 0.006 * config.speed * (index % 2 === 0 ? 1 : -1);
      ring.position.y = 2.4 + index * 1.08 + Math.sin(time * 1.4 + index) * 0.08;
    });
  });

  return { setState };
}

function createRuinRing(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  shadowGenerator: ShadowGenerator,
): void {
  for (let i = 0; i < 18; i++) {
    const angle = (Math.PI * 2 * i) / 18;
    const radius = 12 + (i % 3) * 1.4;
    const h = 1.1 + ((i * 17) % 7) * 0.38;
    const column = MeshBuilder.CreateCylinder(
      `broken-ruin-${i}`,
      { diameter: 0.9 + (i % 2) * 0.25, height: h, tessellation: 8 },
      scene,
    );
    column.position = new Vector3(Math.cos(angle) * radius, h / 2, Math.sin(angle) * radius);
    column.rotation.z = Math.sin(i * 2.1) * 0.16;
    column.material = i % 4 === 0 ? materials.blackStone : materials.wetStone;
    column.receiveShadows = true;
    shadowGenerator.addShadowCaster(column);
  }
}

function createDarkwood(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  shadowGenerator: ShadowGenerator,
  animated: AnimatedProp[],
): void {
  const root = new TransformNode("darkwood", scene);
  const coords = [
    [-31, 8], [-28, 4], [-25, 11], [-22, 8], [-29, 15], [-24, 17], [-20, 13], [-33, 18],
    [-27, 21], [-22, 23], [-18, 18], [-35, 12],
  ];
  for (const [x, z] of coords) {
    createDeadTree(scene, materials, shadowGenerator, x, z, 3.4 + ((x + z) % 4) * 0.35).parent = root;
  }

  const house = MeshBuilder.CreateBox("darkwood-rotten-house", { width: 5.8, height: 2.8, depth: 4 }, scene);
  house.position = new Vector3(-28, 1.4, 14);
  house.rotation.y = -0.34;
  house.material = materials.bark;
  shadowGenerator.addShadowCaster(house);

  const roof = MeshBuilder.CreateCylinder("darkwood-collapsed-roof", {
    diameter: 5.8,
    height: 2.8,
    tessellation: 3,
  }, scene);
  roof.position = new Vector3(-28, 3.4, 14);
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = -0.34;
  roof.material = materials.blackStone;
  shadowGenerator.addShadowCaster(roof);

  const assassin = createHoodedFigure(scene, materials.robe, materials.red, new Vector3(-23.4, 0, 15.6), 1.12);
  assassin.rotation.y = 0.72;

  const blade = MeshBuilder.CreateBox("assassin-red-blade", { width: 0.05, height: 0.05, depth: 3.3 }, scene);
  blade.position = new Vector3(-22.4, 1.65, 15.1);
  blade.rotation.y = 1.16;
  blade.material = materials.red;

  const redLight = new PointLight("assassin-blade-light", new Vector3(-22.8, 1.7, 15.2), scene);
  redLight.diffuse = new Color3(1, 0.05, 0.13);
  redLight.range = 6;
  redLight.intensity = 0.7;

  animated.push((time) => {
    redLight.intensity = 0.42 + Math.sin(time * 5.2) * 0.18;
    blade.scaling.z = 1 + Math.sin(time * 6.5) * 0.04;
  });
}

function createTemple(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  shadowGenerator: ShadowGenerator,
  animated: AnimatedProp[],
): void {
  const center = new Vector3(25, 0, 0);
  for (let i = 0; i < 14; i++) {
    const angle = (Math.PI * 2 * i) / 14;
    if (angle > Math.PI * 0.78 && angle < Math.PI * 1.18) continue;
    const x = center.x + Math.cos(angle) * 6.2;
    const z = center.z + Math.sin(angle) * 5.0;
    const h = 4.2 + (i % 3) * 0.8;
    const pillar = MeshBuilder.CreateCylinder(`temple-carved-pillar-${i}`, {
      diameter: 0.88,
      height: h,
      tessellation: 12,
    }, scene);
    pillar.position = new Vector3(x, h / 2, z);
    pillar.material = materials.emberStone;
    pillar.receiveShadows = true;
    shadowGenerator.addShadowCaster(pillar);

    for (let k = 0; k < 3; k++) {
      const band = MeshBuilder.CreateTorus(`temple-pillar-gold-band-${i}-${k}`, {
        diameter: 0.92,
        thickness: 0.035,
        tessellation: 24,
      }, scene);
      band.position = new Vector3(x, 0.9 + k * 1.05, z);
      band.material = k === 1 ? materials.gold : materials.ember;
    }
  }

  const altar = MeshBuilder.CreateCylinder("temple-ember-altar", { diameter: 3.5, height: 0.7, tessellation: 48 }, scene);
  altar.position = new Vector3(center.x, 0.35, center.z);
  altar.material = materials.blackStone;
  shadowGenerator.addShadowCaster(altar);

  const cracks = [
    [23.5, -1.1, 26.7, 0.4],
    [24.2, 1.2, 27.4, 2.1],
    [25.2, -2.2, 28.2, -3.1],
  ];
  for (const [x1, z1, x2, z2] of cracks) {
    const crack = MeshBuilder.CreateLines("temple-ember-crack", {
      points: [new Vector3(x1, 0.42, z1), new Vector3((x1 + x2) / 2, 0.43, (z1 + z2) / 2 + 0.35), new Vector3(x2, 0.42, z2)],
    }, scene);
    crack.color = new Color3(1, 0.28, 0.05);
  }

  const fire = createFlame(scene, materials.ember, new Vector3(center.x, 1.15, center.z), 1.15);
  const flameLight = new PointLight("temple-flame-light", new Vector3(center.x, 2.1, center.z), scene);
  flameLight.diffuse = new Color3(1, 0.45, 0.12);
  flameLight.range = 14;

  animated.push((time) => {
    fire.scaling.y = 0.92 + Math.sin(time * 10) * 0.12;
    flameLight.intensity = 3.2 + Math.sin(time * 8.2) * 0.55;
  });
}

function createPyramidDistrict(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  shadowGenerator: ShadowGenerator,
  animated: AnimatedProp[],
): void {
  const pyramid = MeshBuilder.CreateCylinder("storm-pyramid", {
    diameterBottom: 10.5,
    diameterTop: 0,
    height: 7.2,
    tessellation: 4,
  }, scene);
  pyramid.position = new Vector3(4, 3.6, 27);
  pyramid.rotation.y = Math.PI / 4;
  pyramid.material = materials.sand;
  pyramid.receiveShadows = true;
  shadowGenerator.addShadowCaster(pyramid);

  const cap = MeshBuilder.CreateCylinder("pyramid-blue-capstone", {
    diameterBottom: 1.3,
    diameterTop: 0,
    height: 1.3,
    tessellation: 4,
  }, scene);
  cap.position = new Vector3(4, 7.9, 27);
  cap.rotation.y = Math.PI / 4;
  cap.material = materials.cyan;

  const staffFigure = createHoodedFigure(scene, materials.blueRobe, materials.cyan, new Vector3(11, 0, 22.5), 1.1);
  staffFigure.rotation.y = -0.68;
  const staff = createCylinderBetween(scene, "lightning-staff", new Vector3(12, 0.8, 22.3), new Vector3(12, 4.8, 22.3), 0.055);
  staff.material = materials.gold;
  const staffGem = MeshBuilder.CreateSphere("lightning-staff-gem", { diameter: 0.45, segments: 16 }, scene);
  staffGem.position = new Vector3(12, 5, 22.3);
  staffGem.material = materials.cyanStrong;

  const obeliskPositions = [
    new Vector3(-2, 0, 22),
    new Vector3(11, 0, 27),
    new Vector3(2, 0, 34),
  ];
  for (let i = 0; i < obeliskPositions.length; i++) {
    const pos = obeliskPositions[i];
    createObelisk(scene, materials, pos.x, pos.z, 5.8 + i * 0.5, true);
  }

  let bolt: Mesh | null = null;
  const boltLight = new PointLight("storm-bolt-light", new Vector3(4, 8, 27), scene);
  boltLight.diffuse = new Color3(0.64, 0.88, 1);
  boltLight.range = 16;
  boltLight.intensity = 0;

  animated.push((time) => {
    const active = Math.sin(time * 1.45) > 0.82;
    boltLight.intensity = active ? 6 : Math.max(0, boltLight.intensity * 0.86);
    if (!active) return;
    bolt?.dispose();
    const points = [new Vector3(4 + Math.sin(time * 2) * 4, 15, 27 - 6)];
    for (let i = 1; i <= 6; i++) {
      points.push(new Vector3(4 + Math.sin(time * 7 + i) * (3 - i * 0.35), 15 - i * 1.18, 27 - 6 + i));
    }
    bolt = MeshBuilder.CreateLines("pyramid-lightning-bolt", { points }, scene);
    bolt.color = new Color3(0.82, 0.95, 1);
  });
}

function createAlchemistHollow(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  shadowGenerator: ShadowGenerator,
  animated: AnimatedProp[],
): void {
  const cabin = MeshBuilder.CreateBox("alchemist-cabin", { width: 6.5, height: 3.5, depth: 4.8 }, scene);
  cabin.position = new Vector3(-23, 1.75, -17);
  cabin.rotation.y = 0.42;
  cabin.material = materials.bark;
  shadowGenerator.addShadowCaster(cabin);

  const roof = MeshBuilder.CreateCylinder("alchemist-crooked-roof", {
    diameter: 6.9,
    height: 5.4,
    tessellation: 3,
  }, scene);
  roof.position = new Vector3(-23, 4, -17);
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = 0.42;
  roof.material = materials.blackStone;
  shadowGenerator.addShadowCaster(roof);

  for (let shelfIndex = 0; shelfIndex < 3; shelfIndex++) {
    const shelf = MeshBuilder.CreateBox(`alchemy-shelf-${shelfIndex}`, { width: 4.5, height: 0.16, depth: 0.45 }, scene);
    shelf.position = new Vector3(-27.6, 1.2 + shelfIndex * 0.82, -14.8);
    shelf.rotation.y = 0.42;
    shelf.material = materials.bronze;
    for (let i = 0; i < 7; i++) {
      const bottle = createBottle(scene, i % 3 === 0 ? materials.green : i % 2 === 0 ? materials.ember : materials.cyan);
      bottle.position = new Vector3(-29.4 + i * 0.58, 1.48 + shelfIndex * 0.82, -14.95 + (i % 2) * 0.16);
      bottle.rotation.y = 0.42;
    }
  }

  const cauldron = MeshBuilder.CreateSphere("alchemy-cauldron", { diameter: 2.1, segments: 24 }, scene);
  cauldron.position = new Vector3(-19, 0.92, -13);
  cauldron.scaling.y = 0.55;
  cauldron.material = materials.blackStone;
  shadowGenerator.addShadowCaster(cauldron);

  const brew = MeshBuilder.CreateCylinder("alchemy-brew-glow", { diameter: 1.45, height: 0.08, tessellation: 32 }, scene);
  brew.position = new Vector3(-19, 1.55, -13);
  brew.material = materials.green;

  const labLight = new PointLight("alchemy-vial-light", new Vector3(-19, 2.1, -13), scene);
  labLight.diffuse = new Color3(0.45, 1, 0.34);
  labLight.range = 12;

  const smoke = createSmokeColumn(scene, new Vector3(-19, 2.05, -13), materials.fog);

  animated.push((time) => {
    brew.scaling.x = 1 + Math.sin(time * 3.1) * 0.06;
    brew.scaling.z = 1 + Math.cos(time * 2.7) * 0.06;
    labLight.intensity = 1.7 + Math.sin(time * 2.1) * 0.4;
    smoke.rotation.y += 0.003;
  });
}

function createArchive(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  shadowGenerator: ShadowGenerator,
): void {
  for (let i = 0; i < 5; i++) {
    const x = -5 + i * 2.5;
    const left = MeshBuilder.CreateCylinder(`archive-arch-left-${i}`, { diameter: 0.55, height: 4.4, tessellation: 10 }, scene);
    left.position = new Vector3(x - 0.8, 2.2, -26);
    left.material = materials.wetStone;
    shadowGenerator.addShadowCaster(left);
    const right = left.clone(`archive-arch-right-${i}`);
    if (right) {
      right.position.x = x + 0.8;
      shadowGenerator.addShadowCaster(right);
    }
    if (i % 2 === 0) {
      const lintel = MeshBuilder.CreateBox(`archive-arch-broken-lintel-${i}`, { width: 1.9, height: 0.35, depth: 0.7 }, scene);
      lintel.position = new Vector3(x, 4.55, -26);
      lintel.material = materials.wetStone;
      shadowGenerator.addShadowCaster(lintel);
    }
  }
}

function createAtmosphere(scene: Scene, materials: ReturnType<typeof createMaterials>): void {
  const glow = new GlowLayer("sentinel-glow-layer", scene);
  glow.intensity = 0.72;
  glow.blurKernelSize = 48;

  const motes = new ParticleSystem("ambient-cold-motes", 420, scene);
  motes.particleTexture = discTexture(scene, "ambient-mote-texture", "#d8efff");
  motes.emitter = Vector3.Zero();
  motes.minEmitBox = new Vector3(-34, 1, -32);
  motes.maxEmitBox = new Vector3(34, 8, 34);
  motes.color1 = new Color4(0.45, 0.75, 1, 0.22);
  motes.color2 = new Color4(1, 0.55, 0.22, 0.16);
  motes.colorDead = new Color4(0, 0, 0, 0);
  motes.minSize = 0.04;
  motes.maxSize = 0.12;
  motes.minLifeTime = 4;
  motes.maxLifeTime = 8;
  motes.emitRate = 55;
  motes.direction1 = new Vector3(-0.12, 0.1, -0.1);
  motes.direction2 = new Vector3(0.12, 0.35, 0.1);
  motes.minEmitPower = 0.05;
  motes.maxEmitPower = 0.28;
  motes.updateSpeed = 0.018;
  motes.start();

  for (let i = 0; i < 9; i++) {
    const fog = MeshBuilder.CreatePlane(`ground-fog-bank-${i}`, { width: 10 + i, height: 2.4 }, scene);
    fog.position = new Vector3(-30 + i * 7.2, 1.1 + (i % 2) * 0.3, -7 + Math.sin(i) * 14);
    fog.rotation.x = Math.PI / 2;
    fog.rotation.z = Math.sin(i * 1.7) * 0.25;
    fog.material = materials.fog;
  }
}

function setupPostTreatment(scene: Scene, cameras: Camera[]): void {
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.42;
  scene.imageProcessingConfiguration.contrast = 1.22;

  const pipeline = new DefaultRenderingPipeline("sentinel-default-pipeline", true, scene, cameras);
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.33;
  pipeline.bloomWeight = 0.52;
  pipeline.bloomKernel = 64;
  pipeline.imageProcessingEnabled = true;
  pipeline.samples = 4;
}

function createWalkCamera(scene: Scene, canvas: HTMLCanvasElement): UniversalCamera {
  const camera = new UniversalCamera("walk-camera", new Vector3(18, 2.8, -21), scene);
  camera.setTarget(new Vector3(0, 2.2, 0));
  camera.speed = 0.44;
  camera.inertia = 0.55;
  camera.angularSensibility = 3600;
  camera.minZ = 0.08;
  camera.keysUp = [87, 38];
  camera.keysDown = [83, 40];
  camera.keysLeft = [65, 37];
  camera.keysRight = [68, 39];
  camera.attachControl(canvas, true);
  return camera;
}

function createOverviewCamera(scene: Scene, canvas: HTMLCanvasElement): ArcRotateCamera {
  const camera = new ArcRotateCamera(
    "overview-camera",
    -Math.PI / 2.4,
    Math.PI / 3.25,
    48,
    new Vector3(0, 1.8, 2),
    scene,
  );
  camera.lowerRadiusLimit = 18;
  camera.upperRadiusLimit = 70;
  camera.wheelPrecision = 32;
  camera.attachControl(canvas, true);
  return camera;
}

function keepWalkCameraInBounds(camera: UniversalCamera): void {
  camera.position.y = 2.8;
  const max = 36;
  const planar = Math.hypot(camera.position.x, camera.position.z);
  if (planar <= max) return;
  const scale = max / planar;
  camera.position.x *= scale;
  camera.position.z *= scale;
}

function pbrMaterial(scene: Scene, name: string, hex: string, roughness: number, metallic: number): PBRMaterial {
  const material = new PBRMaterial(name, scene);
  material.albedoColor = Color3.FromHexString(hex);
  material.roughness = roughness;
  material.metallic = metallic;
  return material;
}

function emissiveMaterial(scene: Scene, name: string, hex: string, alpha: number): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  const color = Color3.FromHexString(hex);
  material.diffuseColor = color.scale(0.28);
  material.emissiveColor = color;
  material.alpha = alpha;
  material.disableLighting = true;
  return material;
}

function standardMaterial(scene: Scene, name: string, hex: string, alpha = 1): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  const color = Color3.FromHexString(hex);
  material.diffuseColor = color;
  material.emissiveColor = color.scale(0.18);
  material.alpha = alpha;
  material.backFaceCulling = false;
  return material;
}

function noiseTexture(scene: Scene, name: string, base: string, fleck: string, density: number): Texture {
  const size = 512;
  const texture = new DynamicTexture(name, { width: size, height: size }, scene, false);
  const ctx = texture.getContext();
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * size * density * 0.025; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 1 + Math.random() * 6;
    ctx.fillStyle = i % 5 === 0 ? fleck : "rgba(255,255,255,0.035)";
    ctx.fillRect(x, y, w, 1 + Math.random() * 3);
  }
  texture.update(false);
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  return texture;
}

function discTexture(scene: Scene, name: string, color: string): Texture {
  const texture = new DynamicTexture(name, { width: 64, height: 64 }, scene, false);
  const ctx = texture.getContext();
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.45, color);
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  texture.update(false);
  return texture;
}

function createObelisk(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  x: number,
  z: number,
  height: number,
  blueGlyphs: boolean,
): Mesh {
  const obelisk = MeshBuilder.CreateCylinder(
    `obelisk-${x}-${z}`,
    { diameterBottom: 1, diameterTop: 0.58, height, tessellation: 4 },
    scene,
  );
  obelisk.position = new Vector3(x, height / 2, z);
  obelisk.rotation.y = Math.PI / 4 + Math.sin(x + z) * 0.08;
  obelisk.material = materials.blackStone;

  for (let i = 0; i < 4; i++) {
    const glyph = MeshBuilder.CreateBox(`obelisk-glyph-${x}-${z}-${i}`, { width: 0.38, height: 0.045, depth: 0.04 }, scene);
    glyph.position = new Vector3(x, 1.2 + i * 0.72, z - 0.46);
    glyph.material = blueGlyphs ? materials.cyan : materials.gold;
  }
  return obelisk;
}

function createDeadTree(
  scene: Scene,
  materials: ReturnType<typeof createMaterials>,
  shadowGenerator: ShadowGenerator,
  x: number,
  z: number,
  height: number,
): TransformNode {
  const root = new TransformNode(`dead-tree-${x}-${z}`, scene);
  const trunk = MeshBuilder.CreateCylinder(`dead-tree-trunk-${x}-${z}`, {
    diameterBottom: 0.38,
    diameterTop: 0.22,
    height,
    tessellation: 7,
  }, scene);
  trunk.position = new Vector3(x, height / 2, z);
  trunk.rotation.z = Math.sin(x * 1.7) * 0.12;
  trunk.material = materials.bark;
  trunk.parent = root;
  shadowGenerator.addShadowCaster(trunk);

  const base = new Vector3(x, height * 0.62, z);
  const branchEnds = [
    new Vector3(x - 1.2, height * 0.92, z + 0.25),
    new Vector3(x + 1.0, height * 0.82, z - 0.35),
    new Vector3(x - 0.75, height * 1.05, z - 0.55),
  ];
  for (let i = 0; i < branchEnds.length; i++) {
    const branch = createCylinderBetween(scene, `dead-branch-${x}-${z}-${i}`, base, branchEnds[i], 0.06);
    branch.material = materials.bark;
    branch.parent = root;
    shadowGenerator.addShadowCaster(branch);
  }
  return root;
}

function createCylinderBetween(scene: Scene, name: string, start: Vector3, end: Vector3, radius: number): Mesh {
  return MeshBuilder.CreateTube(name, {
    path: [start, end],
    radius,
    tessellation: 8,
    cap: Mesh.CAP_ALL,
  }, scene);
}

function createHoodedFigure(
  scene: Scene,
  robeMaterial: PBRMaterial,
  accentMaterial: StandardMaterial,
  position: Vector3,
  scale: number,
): TransformNode {
  const root = new TransformNode(`hooded-figure-${position.x}-${position.z}`, scene);
  root.position = position;
  root.scaling = new Vector3(scale, scale, scale);

  const body = MeshBuilder.CreateCylinder("hooded-body", {
    diameterBottom: 1.15,
    diameterTop: 0.62,
    height: 2.45,
    tessellation: 8,
  }, scene);
  body.position.y = 1.25;
  body.material = robeMaterial;
  body.parent = root;

  const hood = MeshBuilder.CreateCylinder("hooded-hood", {
    diameterBottom: 0.86,
    diameterTop: 0.18,
    height: 0.92,
    tessellation: 8,
  }, scene);
  hood.position.y = 2.72;
  hood.material = robeMaterial;
  hood.parent = root;

  const eye = MeshBuilder.CreateBox("hooded-eye-glow", { width: 0.34, height: 0.05, depth: 0.05 }, scene);
  eye.position = new Vector3(0, 2.72, -0.42);
  eye.material = accentMaterial;
  eye.parent = root;

  return root;
}

function createFlame(scene: Scene, material: StandardMaterial, position: Vector3, scale: number): Mesh {
  const flame = MeshBuilder.CreateCylinder("temple-flame", {
    diameterBottom: 1.1,
    diameterTop: 0.08,
    height: 1.9,
    tessellation: 9,
  }, scene);
  flame.position = position;
  flame.scaling = new Vector3(scale, scale, scale);
  flame.material = material;
  return flame;
}

function createBottle(scene: Scene, material: StandardMaterial): Mesh {
  const bottle = MeshBuilder.CreateCylinder("alchemy-bottle", {
    diameter: 0.26,
    height: 0.62,
    tessellation: 12,
  }, scene);
  bottle.material = material;
  return bottle;
}

function createSmokeColumn(scene: Scene, position: Vector3, material: StandardMaterial): TransformNode {
  const root = new TransformNode("alchemy-smoke-column", scene);
  root.position = position;
  for (let i = 0; i < 5; i++) {
    const puff = MeshBuilder.CreateSphere(`alchemy-smoke-puff-${i}`, { diameter: 0.9 + i * 0.28, segments: 12 }, scene);
    puff.position = new Vector3(Math.sin(i) * 0.28, i * 0.55, Math.cos(i * 1.4) * 0.18);
    puff.scaling.y = 0.55;
    puff.material = material;
    puff.parent = root;
  }
  return root;
}
