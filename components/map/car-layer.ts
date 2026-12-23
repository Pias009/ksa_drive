// Realistic 3D cars drawn inside the map with three.js. The model is built in code (a sedan 4.7 m long), so there
// is no model file to download. Model axes: +z forward, +y up, metres.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { maplibregl } from "@/components/map/maplibre";

export type CarPose = { id: string; lat: number; lng: number; heading: number; color: string };

const LENGTH = 4.7;
type Profile = (s: THREE.Shape) => void;

/** A side view (forward, up) extruded across the car, with rounded edges and sides leaning in towards the top. */
function shell(draw: Profile, width: number, bevel: number, leanFrom: number, lean: number) {
  const shape = new THREE.Shape();
  draw(shape);
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 24 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2); // shape x → forward, extrusion → across
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const z = p.getZ(i);
    let x = p.getX(i) * (1 - Math.max(0, y - leanFrom) * lean);
    x *= 1 - 0.16 * Math.max(0, Math.abs(z) / (LENGTH / 2) - 0.6) ** 1.5 * 2; // nose and tail are narrower
    p.setX(i, x);
  }
  g.computeVertexNormals();
  return g;
}

const body: Profile = (s) => {
  s.moveTo(-2.3, 0.42);
  s.lineTo(-1.82, 0.36);
  s.absarc(-1.38, 0.34, 0.44, Math.PI, 0, true); // rear wheel arch
  s.lineTo(0.96, 0.34);
  s.absarc(1.4, 0.34, 0.44, Math.PI, 0, true); // front wheel arch
  s.lineTo(2.24, 0.38);
  s.quadraticCurveTo(2.37, 0.46, 2.34, 0.66);
  s.quadraticCurveTo(2.3, 0.8, 1.95, 0.85); // nose into bonnet
  s.quadraticCurveTo(1.35, 0.97, 0.9, 1.0);
  s.lineTo(-1.45, 1.05);
  s.quadraticCurveTo(-2.25, 1.08, -2.32, 0.92); // boot
  s.quadraticCurveTo(-2.38, 0.66, -2.3, 0.42);
};

const glass: Profile = (s) => {
  s.moveTo(1.05, 0.96);
  s.quadraticCurveTo(0.45, 1.4, 0.05, 1.47);
  s.quadraticCurveTo(-0.55, 1.53, -0.95, 1.43);
  s.quadraticCurveTo(-1.35, 1.3, -1.75, 1.02);
  s.lineTo(1.05, 0.96);
};

const roof: Profile = (s) => {
  s.moveTo(0.2, 1.435);
  s.quadraticCurveTo(-0.45, 1.56, -1.05, 1.405);
  s.quadraticCurveTo(-0.5, 1.475, 0.2, 1.435);
};

function softShadow() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Builds the car once; each driver gets a clone with its own status ring. */
function buildCar() {
  const paint = new THREE.MeshPhysicalMaterial({ color: "#2a3140", metalness: 0.6, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 });
  const window = new THREE.MeshPhysicalMaterial({ color: "#05080f", metalness: 0.2, roughness: 0.05, clearcoat: 1, envMapIntensity: 0.45 });
  const rubber = new THREE.MeshStandardMaterial({ color: "#0d0d0f", roughness: 0.9 });
  const alloy = new THREE.MeshStandardMaterial({ color: "#c5c9cf", metalness: 1, roughness: 0.28 });
  const trim = new THREE.MeshStandardMaterial({ color: "#141519", metalness: 0.4, roughness: 0.5 });
  const lamp = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#fff6d5", emissiveIntensity: 0.9, roughness: 0.2 });
  const tail = new THREE.MeshStandardMaterial({ color: "#8f0d12", emissive: "#d0121b", emissiveIntensity: 0.7, roughness: 0.25 });

  const car = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    car.add(mesh);
    return mesh;
  };
  add(shell(body, 1.9, 0.2, 0.7, 0.12), paint);
  add(shell(glass, 1.66, 0.12, 1.0, 0.34), window);
  add(shell(roof, 1.36, 0.05, 1.0, 0.16), paint);

  const tyre = new THREE.TorusGeometry(0.265, 0.105, 14, 32).rotateY(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.22, 0.22, 0.2, 28).rotateZ(Math.PI / 2);
  const spoke = new THREE.BoxGeometry(0.03, 0.4, 0.055);
  const hub = new THREE.CylinderGeometry(0.065, 0.065, 0.25, 16).rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    for (const z of [-1.38, 1.4]) {
      add(tyre, rubber, side * 0.84, 0.37, z);
      add(rim, trim, side * 0.83, 0.37, z);
      for (let i = 0; i < 5; i++) add(spoke, alloy, side * 0.935, 0.37, z).rotation.x = (i * Math.PI) / 5;
      add(hub, alloy, side * 0.83, 0.37, z);
    }
    add(new THREE.BoxGeometry(0.24, 0.12, 0.16), paint, side * 0.98, 1.06, 0.82); // mirrors
    add(new THREE.BoxGeometry(0.44, 0.09, 0.08), lamp, side * 0.55, 0.69, 2.3).rotation.y = side * 0.22;
    add(new THREE.BoxGeometry(0.5, 0.11, 0.08), tail, side * 0.52, 0.86, -2.33).rotation.y = -side * 0.18;
  }
  add(new THREE.BoxGeometry(0.62, 0.17, 0.05), trim, 0, 0.56, 2.35); // grille
  add(new THREE.BoxGeometry(0.52, 0.13, 0.03), lamp, 0, 0.66, -2.36); // number plate

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 5.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softShadow(), transparent: true, depthWrite: false }));
  shadow.position.y = 0.02;
  car.add(shadow);
  return car;
}

/** `cars` is asked on every frame; `lengthPx` is how long a car looks on screen at any zoom. */
export function createCarLayer(cars: () => CarPose[], lengthPx: number): maplibregl.CustomLayerInterface {
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const template = buildCar();
  const ringShape = new THREE.RingGeometry(2.75, 3.05, 64).rotateX(-Math.PI / 2);
  const shown = new Map<string, { car: THREE.Group; ring: THREE.MeshBasicMaterial }>();
  let renderer: THREE.WebGLRenderer | null = null;
  let map: maplibregl.Map;

  const sun = new THREE.DirectionalLight("#ffffff", 1.1);
  sun.position.set(-4, 8, 3);
  scene.add(sun, new THREE.HemisphereLight("#ffffff", "#6b7280", 0.3));

  return {
    id: "cars-3d",
    type: "custom",
    renderingMode: "3d",
    onAdd(m, gl) {
      map = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
      renderer.autoClear = false;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // gives the paint its reflections
      scene.environmentIntensity = 0.4;
      pmrem.dispose();
    },
    render(_gl, args) {
      if (!renderer) return;
      const list = cars();
      for (const [id, s] of shown) {
        if (!list.some((c) => c.id === id)) {
          scene.remove(s.car);
          s.ring.dispose();
          shown.delete(id);
        }
      }
      if (!list.length) return;
      const centre = map.getCenter();
      const origin = maplibregl.MercatorCoordinate.fromLngLat(centre, 0);
      const unit = origin.meterInMercatorCoordinateUnits();
      const metresPerPx = (78271.517 * Math.cos((centre.lat * Math.PI) / 180)) / 2 ** map.getZoom();
      const scale = Math.max(1, (lengthPx * metresPerPx) / LENGTH);
      for (const c of list) {
        let s = shown.get(c.id);
        if (!s) {
          const car = template.clone();
          const ring = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false });
          const mesh = new THREE.Mesh(ringShape, ring);
          mesh.position.y = 0.04;
          car.add(mesh);
          scene.add(car);
          s = { car, ring };
          shown.set(c.id, s);
        }
        const at = maplibregl.MercatorCoordinate.fromLngLat([c.lng, c.lat], 0);
        s.car.position.set((at.x - origin.x) / unit, 0, (at.y - origin.y) / unit);
        s.car.rotation.y = Math.PI - (c.heading * Math.PI) / 180;
        s.car.scale.setScalar(scale);
        s.ring.color.set(c.color);
      }
      // model space (x east, y up, z south, metres) → map space
      const local = new THREE.Matrix4()
        .makeTranslation(origin.x, origin.y, origin.z)
        .scale(new THREE.Vector3(unit, -unit, unit))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(local);
      renderer.resetState();
      renderer.render(scene, camera);
    },
    onRemove() {
      renderer?.dispose();
      renderer = null;
    },
  };
}
