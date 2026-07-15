"use client";

import {
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Expand,
  Footprints,
  Gauge,
  LocateFixed,
  MapPin,
  Mountain,
  Plane,
  RotateCcw,
  ShipWheel,
  Waves,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

type TravelMode = "walk" | "swim" | "drive" | "fly";

type Landmark = {
  name: string;
  eyebrow: string;
  description: string;
  position: [number, number, number];
};

type PlacementType = "tree1" | "tree2" | "tree3" | "windmill" | "fountain";

type Placement = {
  type: PlacementType;
  matrix: number[];
};

type VertexColorMap = Record<string, number[]>;

const MODEL_FILES = {
  terrain: "models/wuhu-island.glb",
  sea: "models/wuhu-sea.glb",
  sky: "models/wuhu-sky.glb",
  tree1: "models/wuhu-tree1.glb",
  tree2: "models/wuhu-tree2.glb",
  tree3: "models/wuhu-tree3.glb",
  windmill: "models/wuhu-windmill.glb",
  fountain: "models/wuhu-fountain.glb",
} as const;

const HIDDEN_LOD_MESHES = new Set([
  "polygon162", "polygon163", "polygon164", "polygon165", "polygon166",
  "polygon167", "polygon168", "polygon169", "polygon170", "polygon171",
  "polygon172", "polygon173", "polygon228", "polygon246", "polygon257",
  "polygon262", "polygon270", "polygon280", "polygon281", "polygon288",
]);

const MODE_DATA = {
  walk: {
    label: "Walk",
    icon: Footprints,
    speed: 5.2,
    boost: 1.75,
    eyeHeight: 1.7,
    detail: "Trail pace",
  },
  swim: {
    label: "Swim",
    icon: Waves,
    speed: 7.5,
    boost: 1.6,
    eyeHeight: 0.8,
    detail: "Open water",
  },
  drive: {
    label: "Drive",
    icon: CarFront,
    speed: 24,
    boost: 1.45,
    eyeHeight: 1.35,
    detail: "Island roads",
  },
  fly: {
    label: "Fly",
    icon: Plane,
    speed: 36,
    boost: 1.8,
    eyeHeight: 0,
    detail: "Free flight",
  },
} satisfies Record<TravelMode, object>;

const LANDMARKS: Landmark[] = [
  {
    name: "Wuhu Town",
    eyebrow: "South coast",
    description: "A bright waterfront district wrapped around the marina.",
    position: [74, 18, 34],
  },
  {
    name: "Mt. Tenganamanga",
    eyebrow: "Island summit",
    description: "The island's highest ridge and best aerial lookout.",
    position: [-48, 62, -28],
  },
  {
    name: "Red Iron Bridge",
    eyebrow: "Western inlet",
    description: "A long span connecting the coastal road over blue water.",
    position: [-128, 16, 62],
  },
  {
    name: "Cliffside Ruins",
    eyebrow: "Eastern headland",
    description: "Weathered stonework perched above the open sea.",
    position: [122, 24, -56],
  },
];

const CARDINALS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

function cardinalFor(degrees: number) {
  return CARDINALS[Math.round(degrees / 45) % 8];
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export default function WuhuExplorer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shellRef = useRef<HTMLElement>(null);
  const keysRef = useRef(new Set<string>());
  const modeRef = useRef<TravelMode>("walk");
  const enteredRef = useRef(false);
  const yawRef = useRef(Math.PI);
  const pitchRef = useRef(-0.08);
  const teleportRef = useRef<(position: [number, number, number]) => void>(() => {});
  const resetRef = useRef<() => void>(() => {});

  const [mode, setMode] = useState<TravelMode>("walk");
  const [modelReady, setModelReady] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [entered, setEntered] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [speed, setSpeed] = useState(0);
  const [altitude, setAltitude] = useState(0);
  const [heading, setHeading] = useState(180);
  const [coordinates, setCoordinates] = useState({ x: 0, z: 0 });
  const [landmarkIndex, setLandmarkIndex] = useState(0);
  const [landmarksOpen, setLandmarksOpen] = useState(true);
  const [hudVisible, setHudVisible] = useState(true);

  const landmark = LANDMARKS[landmarkIndex];
  const activeMode = MODE_DATA[mode];
  const SpeedIcon = mode === "swim" ? ShipWheel : Gauge;

  const setTravelMode = useCallback((nextMode: TravelMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
  }, []);

  const begin = useCallback(() => {
    if (!modelReady) return;
    enteredRef.current = true;
    setEntered(true);
    canvasRef.current?.requestPointerLock?.();
  }, [modelReady]);

  const pressKey = useCallback((key: string, pressed: boolean) => {
    if (pressed) keysRef.current.add(key);
    else keysRef.current.delete(key);
  }, []);

  const modeButtons = useMemo(
    () =>
      (Object.keys(MODE_DATA) as TravelMode[]).map((modeName, index) => {
        const item = MODE_DATA[modeName];
        return { modeName, index, ...item };
      }),
    [],
  );

  useEffect(() => {
    enteredRef.current = entered;
  }, [entered]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const shell = shellRef.current;
    if (!canvas || !shell) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x83cde0);
    scene.fog = new THREE.FogExp2(0xa5d9df, 0.00125);

    const camera = new THREE.PerspectiveCamera(69, 1, 0.08, 2600);
    camera.rotation.order = "YXZ";

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const hemi = new THREE.HemisphereLight(0xd6f4ff, 0x356333, 2.35);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2cc, 3.2);
    sun.position.set(-150, 240, 90);
    scene.add(sun);

    const velocity = new THREE.Vector3();
    const desiredVelocity = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    const nextPosition = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const modelMeshes: THREE.Mesh[] = [];
    const animatedSeaTextures = new Set<THREE.Texture>();
    const materialReplacements = new Map<THREE.Material, THREE.Material>();
    let animationFrame = 0;
    let lastTime = performance.now();
    let telemetryTimer = 0;
    let groundTimer = 0;
    let currentGroundY = 0;
    let disposed = false;

    const castGround = (x: number, z: number) => {
      if (!modelMeshes.length) return null;
      raycaster.set(new THREE.Vector3(x, 180, z), down);
      raycaster.far = 220;
      const hits = raycaster.intersectObjects(modelMeshes, false);
      return hits.length ? hits[0].point.y : null;
    };

    const placeAt = (position: [number, number, number]) => {
      camera.position.set(...position);
      velocity.set(0, 0, 0);
      if (modeRef.current !== "fly") {
        const ground = castGround(position[0], position[2]);
        if (ground !== null) camera.position.y = ground + MODE_DATA[modeRef.current].eyeHeight;
      }
    };

    teleportRef.current = placeAt;
    resetRef.current = () => {
      yawRef.current = Math.PI;
      pitchRef.current = -0.08;
      placeAt([0, 24, 24]);
    };

    const loadingManager = new THREE.LoadingManager();
    loadingManager.onProgress = (_url, loaded, total) => {
      if (!disposed) setLoadingProgress(Math.min(94, Math.round((loaded / Math.max(total, 1)) * 94)));
    };
    const loader = new GLTFLoader(loadingManager);
    const assetUrl = (path: string) => new URL(path, document.baseURI).href;

    const colorMapFor = (material: THREE.Material) =>
      "map" in material && material.map instanceof THREE.Texture ? material.map : null;

    const replacementMaterial = (
      material: THREE.Material,
      kind: "terrain" | "sea" | "sky" | "foliage" | "object",
    ) => {
      const existing = materialReplacements.get(material);
      if (existing) return existing;

      const sourceMap = colorMapFor(material);
      let replacement = material;

      if (kind === "sea" && material.name.startsWith("mt_za_water")) {
        if (sourceMap) {
          sourceMap.colorSpace = THREE.NoColorSpace;
          sourceMap.wrapS = THREE.RepeatWrapping;
          sourceMap.wrapT = THREE.RepeatWrapping;
          sourceMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
          animatedSeaTextures.add(sourceMap);
        }
        replacement = new THREE.MeshPhysicalMaterial({
          color: 0x168eaa,
          bumpMap: sourceMap,
          bumpScale: 0.22,
          roughness: 0.28,
          metalness: 0.03,
          clearcoat: 0.3,
          clearcoatRoughness: 0.34,
          side: THREE.DoubleSide,
        });
        replacement.name = material.name;
      } else if (kind === "sea") {
        if (sourceMap) {
          sourceMap.colorSpace = THREE.NoColorSpace;
          sourceMap.wrapS = THREE.RepeatWrapping;
          sourceMap.wrapT = THREE.RepeatWrapping;
          sourceMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
          animatedSeaTextures.add(sourceMap);
        }
        const isFlowingWater = material.name.includes("nagare");
        replacement = new THREE.MeshBasicMaterial({
          color: isFlowingWater ? 0x91dfeb : 0xc6f0f4,
          alphaMap: sourceMap,
          opacity: isFlowingWater ? 0.68 : 0.48,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        replacement.name = material.name;
      } else if (kind === "terrain" && material.name === "mt_toudai") {
        if (sourceMap) sourceMap.colorSpace = THREE.SRGBColorSpace;
        replacement = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          map: sourceMap,
          vertexColors: true,
          side: THREE.DoubleSide,
        });
        replacement.name = material.name;
      }

      materialReplacements.set(material, replacement);
      return replacement;
    };

    const prepareMaterials = (
      root: THREE.Object3D,
      kind: "terrain" | "sea" | "sky" | "foliage" | "object",
    ) => {
      root.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.frustumCulled = true;
        const usesMaterialArray = Array.isArray(child.material);
        const sourceMaterials = usesMaterialArray ? child.material : [child.material];
        const materials = sourceMaterials.map((material) => replacementMaterial(material, kind));
        child.material = usesMaterialArray ? materials : materials[0];
        materials.forEach((material) => {
          material.side = THREE.DoubleSide;
          if (kind === "sky") {
            material.depthWrite = false;
            if ("fog" in material) material.fog = false;
          }
          if (kind === "foliage") {
            material.transparent = true;
            material.alphaTest = 0.28;
            material.depthWrite = true;
          }
          if ("map" in material && material.map instanceof THREE.Texture) {
            material.map.colorSpace = THREE.SRGBColorSpace;
            material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
          }
          material.needsUpdate = true;
        });
      });
    };

    const addInstances = (world: THREE.Group, template: THREE.Object3D, placements: Placement[]) => {
      if (!placements.length) return;
      template.updateMatrixWorld(true);
      const placementMatrix = new THREE.Matrix4();
      const instanceMatrix = new THREE.Matrix4();
      template.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const instances = new THREE.InstancedMesh(child.geometry, child.material, placements.length);
        placements.forEach((placement, index) => {
          placementMatrix.fromArray(placement.matrix);
          instanceMatrix.multiplyMatrices(placementMatrix, child.matrixWorld);
          instances.setMatrixAt(index, instanceMatrix);
        });
        instances.instanceMatrix.needsUpdate = true;
        instances.name = `${placements[0].type}-${child.name}`;
        world.add(instances);
      });
    };

    const loadScene = async () => {
      try {
        const entries = Object.entries(MODEL_FILES) as [keyof typeof MODEL_FILES, string][];
        const [loadedModels, placementResponse, vertexColorResponse] = await Promise.all([
          Promise.all(entries.map(async ([key, path]) => [key, (await loader.loadAsync(assetUrl(path))).scene] as const)),
          fetch(assetUrl("models/wuhu-placements.json")),
          fetch(assetUrl("models/wuhu-vertex-colors.json")),
        ]);
        if (!placementResponse.ok) throw new Error(`Placement request failed: ${placementResponse.status}`);
        if (!vertexColorResponse.ok) throw new Error(`Vertex-color request failed: ${vertexColorResponse.status}`);
        const placements = await placementResponse.json() as Placement[];
        const vertexColors = await vertexColorResponse.json() as VertexColorMap;
        if (disposed) return;

        const models = Object.fromEntries(loadedModels) as Record<keyof typeof MODEL_FILES, THREE.Group>;
        const world = new THREE.Group();
        const terrain = models.terrain;

        terrain.traverse((child) => {
          if (HIDDEN_LOD_MESHES.has(child.name)) child.visible = false;
          if (!(child instanceof THREE.Mesh) || !vertexColors[child.name]) return;
          const geometry = child.geometry.toNonIndexed();
          const colors = vertexColors[child.name];
          if (geometry.getAttribute("position").count !== colors.length / 3) {
            throw new Error(`Vertex-color count mismatch for ${child.name}`);
          }
          geometry.setAttribute("color", new THREE.Uint8BufferAttribute(colors, 3, true));
          child.geometry = geometry;
        });
        prepareMaterials(terrain, "terrain");
        prepareMaterials(models.sea, "sea");
        prepareMaterials(models.sky, "sky");
        prepareMaterials(models.tree1, "foliage");
        prepareMaterials(models.tree2, "foliage");
        prepareMaterials(models.tree3, "foliage");
        prepareMaterials(models.windmill, "object");
        prepareMaterials(models.fountain, "object");

        world.add(terrain, models.sea, models.sky);
        const byType = new Map<PlacementType, Placement[]>();
        placements.forEach((placement) => {
          const group = byType.get(placement.type) ?? [];
          group.push(placement);
          byType.set(placement.type, group);
        });
        byType.forEach((group, type) => {
          addInstances(world, models[type], group);
        });

        scene.add(world);
        world.scale.setScalar(0.01);
        world.updateMatrixWorld(true);
        const center = new THREE.Box3().setFromObject(terrain).getCenter(new THREE.Vector3());
        world.position.set(-center.x, 0, -center.z);
        world.updateMatrixWorld(true);

        terrain.traverse((child) => {
          if (child instanceof THREE.Mesh && child.visible) modelMeshes.push(child);
        });
        currentGroundY = castGround(0, 24) ?? 4;
        camera.position.set(0, currentGroundY + MODE_DATA.walk.eyeHeight, 24);
        setLoadingProgress(100);
        setModelReady(true);
      } catch (error) {
        console.error(error);
        if (!disposed) setLoadError("The corrected island scene could not be loaded. Refresh to try again.");
      }
    };
    void loadScene();

    const resize = () => {
      const { clientWidth, clientHeight } = shell;
      renderer.setSize(clientWidth, clientHeight, false);
      camera.aspect = clientWidth / Math.max(clientHeight, 1);
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(shell);
    resize();

    const onKeyDown = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
        event.preventDefault();
      }
      keysRef.current.add(event.code);
      if (event.repeat) return;
      if (event.code === "Digit1") setTravelMode("walk");
      if (event.code === "Digit2") setTravelMode("swim");
      if (event.code === "Digit3") setTravelMode("drive");
      if (event.code === "Digit4") setTravelMode("fly");
      if (event.code === "KeyR") resetRef.current();
      if (event.code === "KeyH") setHudVisible((visible) => !visible);
    };
    const onKeyUp = (event: KeyboardEvent) => keysRef.current.delete(event.code);
    const onMouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      yawRef.current -= event.movementX * 0.00215;
      pitchRef.current = clamp(pitchRef.current - event.movementY * 0.00185, -1.45, 1.45);
    };
    const onPointerLock = () => setPointerLocked(document.pointerLockElement === canvas);
    const requestLook = () => {
      if (enteredRef.current && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    };

    let dragPointer: number | null = null;
    let dragX = 0;
    let dragY = 0;
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse") return;
      dragPointer = event.pointerId;
      dragX = event.clientX;
      dragY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (dragPointer !== event.pointerId) return;
      const dx = event.clientX - dragX;
      const dy = event.clientY - dragY;
      dragX = event.clientX;
      dragY = event.clientY;
      yawRef.current -= dx * 0.006;
      pitchRef.current = clamp(pitchRef.current - dy * 0.005, -1.45, 1.45);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (dragPointer === event.pointerId) dragPointer = null;
    };

    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("pointerlockchange", onPointerLock);
    canvas.addEventListener("click", requestLook);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    const animate = (now: number) => {
      animationFrame = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.045);
      lastTime = now;
      const travelMode = modeRef.current;
      const config = MODE_DATA[travelMode];
      const keys = keysRef.current;

      camera.rotation.set(pitchRef.current, yawRef.current, 0, "YXZ");
      camera.getWorldDirection(forward);
      if (travelMode !== "fly") {
        forward.y = 0;
        forward.normalize();
      }
      right.crossVectors(forward, camera.up).normalize();

      const forwardInput = Number(keys.has("KeyW") || keys.has("ArrowUp")) - Number(keys.has("KeyS") || keys.has("ArrowDown"));
      const sideInput = Number(keys.has("KeyD") || keys.has("ArrowRight")) - Number(keys.has("KeyA") || keys.has("ArrowLeft"));
      const verticalInput = Number(keys.has("Space") || keys.has("KeyE")) - Number(keys.has("KeyC") || keys.has("KeyQ"));
      const isBoosting = keys.has("ShiftLeft") || keys.has("ShiftRight");
      const targetSpeed = config.speed * (isBoosting ? config.boost : 1);

      desiredVelocity.set(0, 0, 0);
      desiredVelocity.addScaledVector(forward, forwardInput);
      desiredVelocity.addScaledVector(right, sideInput);
      if (travelMode === "fly") desiredVelocity.y += verticalInput;
      if (desiredVelocity.lengthSq() > 1) desiredVelocity.normalize();
      desiredVelocity.multiplyScalar(targetSpeed);

      const acceleration = travelMode === "drive" ? 2.2 : travelMode === "swim" ? 3.1 : 7.5;
      velocity.lerp(desiredVelocity, 1 - Math.exp(-acceleration * dt));
      nextPosition.copy(camera.position).addScaledVector(velocity, dt);

      groundTimer += dt;
      if (travelMode === "walk" || travelMode === "drive") {
        if (groundTimer > 0.07) {
          const ground = castGround(nextPosition.x, nextPosition.z);
          if (ground !== null) currentGroundY = ground;
          groundTimer = 0;
        }
        nextPosition.y = THREE.MathUtils.lerp(nextPosition.y, currentGroundY + config.eyeHeight, 1 - Math.exp(-14 * dt));
      } else if (travelMode === "swim") {
        nextPosition.y = 0.68 + Math.sin(now * 0.0018) * 0.12;
      } else {
        nextPosition.y = clamp(nextPosition.y, 1.2, 260);
      }

      const boundary = 520;
      nextPosition.x = clamp(nextPosition.x, -boundary, boundary);
      nextPosition.z = clamp(nextPosition.z, -boundary, boundary);
      camera.position.copy(nextPosition);
      animatedSeaTextures.forEach((texture, index) => {
        texture.offset.x = now * 0.000002 * (index % 2 ? -1 : 1);
        texture.offset.y = now * 0.0000014;
      });

      telemetryTimer += dt;
      if (telemetryTimer > 0.12) {
        const horizontalSpeed = Math.hypot(velocity.x, velocity.z);
        setSpeed(travelMode === "drive" || travelMode === "fly" ? horizontalSpeed * 3.6 : horizontalSpeed);
        setAltitude(Math.max(0, camera.position.y));
        const degrees = ((-yawRef.current * 180) / Math.PI + 360) % 360;
        setHeading(degrees);
        setCoordinates({ x: camera.position.x, z: camera.position.z });
        telemetryTimer = 0;
      }

      renderer.render(scene, camera);
    };
    animationFrame = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("pointerlockchange", onPointerLock);
      canvas.removeEventListener("click", requestLook);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      renderer.dispose();
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      });
    };
  }, [setTravelMode]);

  const teleportToLandmark = () => {
    teleportRef.current(landmark.position);
    setLandmarksOpen(false);
  };

  const goFullscreen = () => shellRef.current?.requestFullscreen?.();

  return (
    <main ref={shellRef} className="explorer-shell" data-mode={mode}>
      <canvas ref={canvasRef} className="world-canvas" aria-label="Interactive 3D view of Wuhu Island" />
      <div className="world-vignette" aria-hidden="true" />
      <div className="scan-lines" aria-hidden="true" />

      {!entered && (
        <section className="welcome-screen" aria-labelledby="welcome-title">
          <div className="welcome-kicker"><Compass size={16} /> Field expedition 01</div>
          <h1 id="welcome-title">Wuhu Island<br /><em>Explorer</em></h1>
          <p>Cross every trail, coastline, road, and cloud layer on the original island model.</p>
          <button className="enter-button" onClick={begin} disabled={!modelReady || !!loadError}>
            {loadError ? "Model unavailable" : modelReady ? "Enter the island" : `Charting island ${loadingProgress}%`}
            {!loadError && <ChevronRight size={20} />}
          </button>
          {loadError && <span className="load-error">{loadError}</span>}
          <div className="welcome-modes" aria-label="Available travel modes">
            {modeButtons.map(({ modeName, label, icon: Icon }) => (
              <span key={modeName}><Icon size={15} /> {label}</span>
            ))}
          </div>
        </section>
      )}

      {entered && (
        <>
          <div className={`hud ${hudVisible ? "is-visible" : "is-hidden"}`}>
            <header className="topbar">
              <div className="brand-lockup">
                <span className="brand-mark"><Compass size={21} /></span>
                <span><strong>Wuhu Island</strong><small>Explorer / Expedition 01</small></span>
              </div>
              <div className="compass-strip" aria-label={`Heading ${Math.round(heading)} degrees ${cardinalFor(heading)}`}>
                <span>{cardinalFor((heading + 315) % 360)}</span>
                <strong>{cardinalFor(heading)}</strong>
                <span>{cardinalFor((heading + 45) % 360)}</span>
                <i style={{ transform: `translateX(${((heading % 45) / 45) * 28 - 14}px)` }} />
              </div>
              <div className="top-actions">
                <span className={`look-status ${pointerLocked ? "active" : ""}`}>
                  <LocateFixed size={14} /> {pointerLocked ? "Look active" : "Click to look"}
                </span>
                <button onClick={goFullscreen} aria-label="Enter fullscreen"><Expand size={18} /></button>
                <button onClick={() => setHudVisible(false)} aria-label="Hide interface"><X size={18} /></button>
              </div>
            </header>

            <section className="telemetry-card" aria-label="Movement telemetry">
              <div className="telemetry-heading"><SpeedIcon size={18} /><span>{activeMode.detail}</span></div>
              <div className="speed-row"><strong>{speed.toFixed(mode === "walk" || mode === "swim" ? 1 : 0)}</strong><span>{mode === "drive" || mode === "fly" ? "km/h" : "m/s"}</span></div>
              <div className="telemetry-rule"><i style={{ width: `${Math.min(100, (speed / (mode === "drive" || mode === "fly" ? 150 : 12)) * 100)}%` }} /></div>
              <dl>
                <div><dt>Altitude</dt><dd>{altitude.toFixed(1)} m</dd></div>
                <div><dt>Position</dt><dd>{coordinates.x.toFixed(0)} / {coordinates.z.toFixed(0)}</dd></div>
              </dl>
            </section>

            <aside className={`landmark-card ${landmarksOpen ? "open" : "closed"}`}>
              <button className="landmark-toggle" onClick={() => setLandmarksOpen((open) => !open)} aria-expanded={landmarksOpen}>
                <MapPin size={17} /><span>Landmark log</span><ChevronDown size={16} />
              </button>
              <div className="landmark-body">
                <span className="landmark-count">0{landmarkIndex + 1} / 0{LANDMARKS.length}</span>
                <Mountain size={34} strokeWidth={1.2} />
                <small>{landmark.eyebrow}</small>
                <h2>{landmark.name}</h2>
                <p>{landmark.description}</p>
                <button className="navigate-button" onClick={teleportToLandmark}>Explore here <LocateFixed size={15} /></button>
                <div className="landmark-dots" aria-label="Choose landmark">
                  {LANDMARKS.map((item, index) => (
                    <button key={item.name} className={index === landmarkIndex ? "active" : ""} onClick={() => setLandmarkIndex(index)} aria-label={item.name} />
                  ))}
                </div>
              </div>
            </aside>

            <section className="mode-dock" aria-label="Travel mode">
              <span className="dock-label">Travel mode</span>
              <div>
                {modeButtons.map(({ modeName, index, label, icon: Icon }) => (
                  <button
                    key={modeName}
                    className={mode === modeName ? "active" : ""}
                    onClick={() => setTravelMode(modeName)}
                    aria-pressed={mode === modeName}
                  >
                    <small>{index + 1}</small><Icon size={19} /><span>{label}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="control-hint" aria-label="Keyboard controls">
              <span><kbd>WASD</kbd> Move</span>
              <span><kbd>Mouse</kbd> Look</span>
              <span><kbd>Shift</kbd> Boost</span>
              {mode === "fly" && <span><kbd>Space / C</kbd> Rise / fall</span>}
              <button onClick={() => resetRef.current()}><RotateCcw size={14} /> Reset</button>
            </section>
          </div>

          {!hudVisible && <button className="show-hud" onClick={() => setHudVisible(true)}><Compass size={17} /> Show HUD</button>}

          <div className="touch-controls" aria-label="Touch movement controls">
            <div className="touch-pad">
              <button onPointerDown={() => pressKey("KeyW", true)} onPointerUp={() => pressKey("KeyW", false)} onPointerCancel={() => pressKey("KeyW", false)} aria-label="Move forward"><ChevronUp /></button>
              <button onPointerDown={() => pressKey("KeyA", true)} onPointerUp={() => pressKey("KeyA", false)} onPointerCancel={() => pressKey("KeyA", false)} aria-label="Move left"><ChevronLeft /></button>
              <button onPointerDown={() => pressKey("KeyS", true)} onPointerUp={() => pressKey("KeyS", false)} onPointerCancel={() => pressKey("KeyS", false)} aria-label="Move backward"><ChevronDown /></button>
              <button onPointerDown={() => pressKey("KeyD", true)} onPointerUp={() => pressKey("KeyD", false)} onPointerCancel={() => pressKey("KeyD", false)} aria-label="Move right"><ChevronRight /></button>
            </div>
            {mode === "fly" && (
              <div className="touch-altitude">
                <button onPointerDown={() => pressKey("Space", true)} onPointerUp={() => pressKey("Space", false)} aria-label="Fly upward"><ChevronUp /></button>
                <button onPointerDown={() => pressKey("KeyC", true)} onPointerUp={() => pressKey("KeyC", false)} aria-label="Fly downward"><ChevronDown /></button>
              </div>
            )}
          </div>
          <span className="sr-only" aria-live="polite">{activeMode.label} mode active</span>
        </>
      )}
    </main>
  );
}
