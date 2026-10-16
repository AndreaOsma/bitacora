import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type PartStatus = "ok" | "info" | "warn" | "danger";
export type ViewMode = "xray" | "exterior";

export type PlaneShape = { wing: "high" | "low"; gear: "tricycle" | "taildragger" };

type Props = {
  registration: string;
  shape?: PlaneShape;
  statuses: Record<string, PartStatus>;
  selected: string | null;
  dark: boolean;
  reducedMotion: boolean;
  mode: ViewMode;
  onSelect: (id: string | null) => void;
  onWebGLUnavailable: () => void;
};

// Solo las piezas con problemas cambian de color; las sanas conservan su material.
const STATUS_COLOR: Record<Exclude<PartStatus, "ok">, number> = { info: 0x3b82f6, warn: 0xf59e0b, danger: 0xef4444 };

type Mat = { color: number; metalness?: number; roughness?: number };
const PAINT: Mat = { color: 0xf4f6f8, metalness: 0.1, roughness: 0.35 };
const METAL: Mat = { color: 0x9aa1aa, metalness: 0.85, roughness: 0.3 };
const DARK: Mat = { color: 0x2b3038, metalness: 0.4, roughness: 0.55 };
const RUBBER: Mat = { color: 0x15171a, metalness: 0, roughness: 0.9 };
const ACCENT: Mat = { color: 0x1f6fd1, metalness: 0.2, roughness: 0.4 };

type PartDef = { id: string; geom: THREE.BufferGeometry; pos?: [number, number, number]; rot?: [number, number, number]; mat: Mat; skin?: boolean };
type Part = { id: string; mesh: THREE.Mesh; base: Mat; skin: boolean };

/** Perfil alar (tipo NACA de 4 dígitos, simplificado) de cuerda `c` y espesor relativo `t`. */
function airfoil(c: number, t: number) {
  const s = new THREE.Shape();
  const n = 24;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const x = 1 - Math.cos((i / n) * (Math.PI / 2));
    const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
    pts.push([x, yt]);
  }
  // Borde de ataque en x=0 (delante), salida en x=-c (detrás).
  s.moveTo(0, 0);
  pts.forEach(([x, y]) => s.lineTo(-x * c, y * c + 0.02 * c * Math.sin(Math.PI * x)));
  [...pts].reverse().forEach(([x, y]) => s.lineTo(-x * c, -y * c * 0.6));
  return s;
}

/** Superficie sustentadora: perfil extruido a lo largo de la envergadura (eje z). */
function wingGeom(chord: number, span: number, t = 0.13) {
  const g = new THREE.ExtrudeGeometry(airfoil(chord, t), { depth: span, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -span / 2);
  g.computeVertexNormals();
  return g;
}

function cyl(r1: number, r2: number, len: number) {
  return new THREE.CylinderGeometry(r1, r2, len, 20);
}

/** Barra entre dos puntos (montantes, patas del tren). */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const g = cyl(r, r, a.distanceTo(b));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const dir = b.clone().sub(a).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

function fuselageGeom() {
  // Radio del fuselaje a lo largo del eje (x: morro +, cola −), torneado y achatado.
  const prof: Array<[number, number]> = [
    [2.9, 0.08], [2.75, 0.3], [2.4, 0.46], [1.8, 0.58], [1.0, 0.64], [0.2, 0.62], [-0.6, 0.48],
    [-1.4, 0.32], [-2.2, 0.2], [-2.9, 0.13], [-3.2, 0.06],
  ];
  const pts = prof.map(([x, r]) => new THREE.Vector2(r, x));
  const g = new THREE.LatheGeometry(pts, 36);
  g.rotateZ(-Math.PI / 2);
  g.scale(1, 1.05, 0.82);
  return g;
}

function registrationDecal(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#1f3a5f";
  ctx.font = "bold 96px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text || "EC-XXX", 256, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
}

// Geometría del tren: ruedas principales (centro) y, en patín de cola, rueda de cola.
const MAIN_WHEEL_R = 0.24; // radio exterior del neumático (toro 0.17 + 0.07)
const TAIL_WHEEL = { x: -3.0, y: -0.52, r: 0.12 };

function partsDefs(shape: PlaneShape): PartDef[] {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const low = shape.wing === "low";
  const wy = low ? -0.42 : 0.72; // altura del ala
  const defs: PartDef[] = [
    // Célula: fuselaje (piel) y asientos.
    { id: "airframe", geom: fuselageGeom(), mat: PAINT, skin: true },
    { id: "airframe", geom: new THREE.BoxGeometry(0.5, 0.1, 0.45), pos: [0.55, -0.32, 0.27], mat: DARK },
    { id: "airframe", geom: new THREE.BoxGeometry(0.1, 0.6, 0.45), pos: [0.27, -0.02, 0.27], rot: [0, 0, -0.15], mat: DARK },
    { id: "airframe", geom: new THREE.BoxGeometry(0.5, 0.1, 0.45), pos: [0.55, -0.32, -0.27], mat: DARK },
    { id: "airframe", geom: new THREE.BoxGeometry(0.1, 0.6, 0.45), pos: [0.27, -0.02, -0.27], rot: [0, 0, -0.15], mat: DARK },
    // Alas (alta con montantes, o baja en voladizo); alerones y flaps son «mandos».
    { id: "wings", geom: wingGeom(1.4, 9.4), pos: [1.05, wy, 0], mat: PAINT, skin: true },
    ...[1, -1].flatMap<PartDef>((s) => [
      ...(low ? [] : [{ id: "wings", geom: rod(v(0.4, -0.45, 0.48 * s), v(0.55, 0.7, 2.6 * s), 0.035), mat: METAL } as PartDef]),
      { id: "controls", geom: wingGeom(0.32, 2.4, 0.06), pos: [-0.36, wy, 3.4 * s], mat: ACCENT },
      { id: "controls", geom: wingGeom(0.32, 2.2, 0.06), pos: [-0.36, wy, 1.2 * s], mat: METAL },
      // Depósitos en el encastre del ala.
      { id: "fuel", geom: new THREE.BoxGeometry(0.7, 0.1, 0.9), pos: [0.45, wy + 0.02, 1.15 * s], mat: { color: 0xd1d5db, metalness: 0.6, roughness: 0.4 } },
    ]),
    // Empenaje: estabilizador y deriva (célula) + profundidad y timón (mandos).
    { id: "airframe", geom: wingGeom(0.7, 2.7, 0.09), pos: [-2.55, 0.05, 0], mat: PAINT, skin: true },
    { id: "controls", geom: wingGeom(0.3, 2.6, 0.06), pos: [-3.25, 0.05, 0], mat: ACCENT },
    { id: "airframe", geom: wingGeom(0.9, 1.0, 0.09), pos: [-2.4, 0.6, 0], rot: [Math.PI / 2, 0, 0], mat: PAINT, skin: true },
    { id: "controls", geom: wingGeom(0.32, 1.05, 0.06), pos: [-3.3, 0.62, 0], rot: [Math.PI / 2, 0, 0], mat: ACCENT },
    { id: "controls", geom: rod(v(1.05, -0.35, 0.27), v(1.05, 0.0, 0.27), 0.02), mat: DARK },
    // Motor (Rotax bajo el capó), batería, panel y pitot.
    { id: "engine", geom: new THREE.BoxGeometry(0.55, 0.42, 0.55), pos: [2.3, -0.02, 0], mat: METAL },
    { id: "engine", geom: cyl(0.06, 0.06, 0.6), pos: [2.3, 0.0, 0], rot: [Math.PI / 2, 0, 0], mat: DARK },
    { id: "engine", geom: cyl(0.04, 0.04, 0.5), pos: [2.0, -0.38, 0.12], rot: [0, 0, Math.PI / 2], mat: METAL },
    { id: "electrical", geom: new THREE.BoxGeometry(0.18, 0.16, 0.12), pos: [1.82, -0.15, 0.32], mat: DARK },
    { id: "instruments", geom: new THREE.BoxGeometry(0.08, 0.32, 0.9), pos: [1.5, 0.12, 0], rot: [0, 0, 0.2], mat: DARK },
    { id: "instruments", geom: cyl(0.012, 0.012, 0.5), pos: [1.15, wy - 0.1, -3.0], rot: [0, 0, Math.PI / 2], mat: METAL },
    // Paracaídas balístico tras los asientos.
    { id: "parachute", geom: new THREE.BoxGeometry(0.35, 0.3, 0.4), pos: [-0.2, 0.28, 0], mat: { color: 0xdc2626, metalness: 0.2, roughness: 0.5 } },
    // Hélice: buje/cono y dos palas (gira).
    { id: "propeller", geom: new THREE.ConeGeometry(0.16, 0.32, 24).rotateZ(-Math.PI / 2), pos: [3.05, 0, 0], mat: PAINT },
  ];
  // Tren: patas de ballesta, ruedas y frenos en las principales. En triciclo van detrás
  // del centro de gravedad y hay rueda de morro; en patín de cola, delante, con rueda de cola.
  const mx = shape.gear === "taildragger" ? 1.45 : 0.25;
  const mains: Array<[number, number]> = [[mx, 1], [mx, -1]];
  for (const [x, s] of mains) {
    defs.push(
      { id: "gear", geom: rod(v(x, -0.5, 0.3 * s), v(x, -1.0, 0.95 * s), 0.035), mat: METAL },
      { id: "gear", geom: new THREE.TorusGeometry(0.17, 0.07, 12, 28), pos: [x, -1.02, 1.02 * s], mat: RUBBER },
      { id: "gear", geom: cyl(0.13, 0.13, 0.08).rotateX(Math.PI / 2), pos: [x, -1.02, 1.02 * s], mat: METAL },
    );
  }
  if (shape.gear === "taildragger") {
    defs.push(
      { id: "gear", geom: rod(v(-2.85, -0.12, 0), v(TAIL_WHEEL.x, TAIL_WHEEL.y, 0), 0.03), mat: METAL },
      { id: "gear", geom: new THREE.TorusGeometry(TAIL_WHEEL.r - 0.04, 0.04, 10, 24), pos: [TAIL_WHEEL.x, TAIL_WHEEL.y, 0], mat: RUBBER },
    );
  } else {
    defs.push(
      { id: "gear", geom: rod(v(2.35, -0.4, 0), v(2.45, -1.0, 0), 0.04), mat: METAL },
      { id: "gear", geom: new THREE.TorusGeometry(0.15, 0.06, 12, 28), pos: [2.45, -1.04, 0], mat: RUBBER },
    );
  }
  return defs;
}

/** Escena three.js del gemelo digital de la aeronave (chunk bajo demanda). */
export default function PlaneScene({
  registration,
  shape = { wing: "high", gear: "tricycle" },
  statuses,
  selected,
  dark,
  reducedMotion,
  mode,
  onSelect,
  onWebGLUnavailable,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ statuses, selected, dark, reducedMotion, mode });
  stateRef.current = { statuses, selected, dark, reducedMotion, mode };
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const mount = mountRef.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      onWebGLUnavailable();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(8.5, 4.2, 9.5);
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(4, 9, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    sun.shadow.radius = 6;
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x334455, 0.35));

    const plane = new THREE.Group();
    scene.add(plane);
    const parts: Part[] = [];
    for (const def of partsDefs(shape)) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: def.mat.color, metalness: def.mat.metalness ?? 0.2, roughness: def.mat.roughness ?? 0.5,
        clearcoat: def.skin ? 0.8 : 0, transparent: true, side: def.skin ? THREE.DoubleSide : THREE.FrontSide,
      });
      const mesh = new THREE.Mesh(def.geom, mat);
      if (def.pos) mesh.position.set(...def.pos);
      if (def.rot) mesh.rotation.set(...def.rot);
      mesh.castShadow = true;
      plane.add(mesh);
      parts.push({ id: def.id, mesh, base: def.mat, skin: Boolean(def.skin) });
    }
    // Palas de la hélice en un grupo propio para girarlas.
    const prop = new THREE.Group();
    prop.position.set(2.95, 0, 0);
    for (const s of [1, -1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.85, 0.12), new THREE.MeshPhysicalMaterial({ color: 0x3a2a1a, roughness: 0.5, transparent: true }));
      blade.position.y = 0.45 * s;
      blade.rotation.y = 0.3 * s;
      blade.castShadow = true;
      prop.add(blade);
      parts.push({ id: "propeller", mesh: blade, base: { color: 0x3a2a1a, roughness: 0.5 }, skin: false });
    }
    plane.add(prop);
    // Cúpula de la cabina y matrícula en los costados.
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.5, 0.75, 0.82),
      new THREE.MeshPhysicalMaterial({ color: 0x1e293b, metalness: 0.3, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.6, depthWrite: false })
    );
    canopy.position.set(0.9, 0.18, 0);
    plane.add(canopy);
    if (shape.gear === "taildragger") {
      // Morro arriba sobre la rueda de cola: girar alrededor del apoyo de las principales.
      const pivot = new THREE.Vector3(1.45, -1.02 - MAIN_WHEEL_R, 0);
      const drop = TAIL_WHEEL.y - TAIL_WHEEL.r - pivot.y; // cuánto le falta a la cola para tocar el suelo (+)
      const angle = Math.atan2(drop, pivot.x - TAIL_WHEEL.x);
      plane.rotation.z = angle;
      const moved = pivot.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), angle);
      plane.position.sub(moved.sub(pivot));
    }
    const decalMat = registrationDecal(registration);
    for (const s of [1, -1]) {
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.32), decalMat);
      decal.position.set(-1.15, 0.02, 0.3 * s + 0.02 * s);
      decal.rotation.y = s > 0 ? 0 : Math.PI;
      plane.add(decal);
    }

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.2 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.11;
    ground.receiveShadow = true;
    scene.add(ground);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 6;
    controls.maxDistance = 22;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.target.set(0, -0.1, 0);
    controls.autoRotateSpeed = 0.4;

    const resize = () => {
      renderer.setSize(mount.clientWidth, mount.clientHeight, false);
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downAt: { x: number; y: number } | null = null;
    const pick = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      // En rayos X la piel no tapa lo de dentro.
      const pickable = parts.filter((p) => p.mesh.visible && !(stateRef.current.mode === "xray" && p.skin));
      const hit = raycaster.intersectObjects(pickable.map((p) => p.mesh))[0];
      return hit ? pickable.find((p) => p.mesh === hit.object)?.id ?? null : null;
    };
    const onDown = (ev: PointerEvent) => (downAt = { x: ev.clientX, y: ev.clientY });
    const onUp = (ev: PointerEvent) => {
      if (downAt && Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) < 6) onSelectRef.current(pick(ev));
      downAt = null;
    };
    const onMove = (ev: PointerEvent) => {
      renderer.domElement.style.cursor = pick(ev) ? "pointer" : "grab";
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("pointermove", onMove);

    let visible = true;
    const io = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
    io.observe(mount);

    const clock = new THREE.Clock();
    const inside = new Set(["engine", "electrical", "instruments", "parachute", "fuel"]);
    renderer.setAnimationLoop(() => {
      if (!visible) return;
      const { statuses: st, selected: sel, dark: dk, reducedMotion: rm, mode: md } = stateRef.current;
      const t = clock.getElapsedTime();
      const xray = md === "xray";
      controls.autoRotate = !rm && !sel;
      if (!rm) prop.rotation.x = t * 1.5;

      for (const { id, mesh, base, skin } of parts) {
        const status = st[id] ?? "ok";
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        mesh.visible = xray || !inside.has(id);
        if (status === "ok") {
          mat.color.setHex(skin && xray ? (dk ? 0x9fdcff : 0x1f6fd1) : base.color);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        } else {
          const c = STATUS_COLOR[status];
          mat.color.setHex(c);
          mat.emissive.setHex(c);
          mat.emissiveIntensity = status === "info" ? 0.25 : rm ? 0.45 : 0.3 + 0.25 * Math.sin(t * (status === "danger" ? 5 : 3));
        }
        const isSel = sel === id;
        if (isSel) {
          mat.emissive.setHex(status === "ok" ? 0x38bdf8 : STATUS_COLOR[status]);
          mat.emissiveIntensity = 0.6;
        }
        const baseOpacity = skin && xray ? (status === "ok" ? 0.16 : 0.4) : 1;
        mat.opacity = sel && !isSel ? Math.min(baseOpacity, 0.2) : baseOpacity;
        mat.depthWrite = !(skin && xray);
      }
      canopy.visible = !xray;
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      io.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointermove", onMove);
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
          (x as THREE.MeshBasicMaterial).map?.dispose();
          x.dispose();
        });
      });
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
    // Se reconstruye solo si cambia la matrícula o la forma del avión; el resto se lee en cada frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registration, shape.wing, shape.gear]);

  return <div ref={mountRef} className="plane-scene" />;
}
