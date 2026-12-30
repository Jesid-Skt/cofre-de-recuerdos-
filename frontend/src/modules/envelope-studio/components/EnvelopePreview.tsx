import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, OrbitControls } from "@react-three/drei";
import { animated, useSpring } from "@react-spring/three";
import { useReducedMotion } from "motion/react";
import { Mail } from "lucide-react";
import { envelopeDesignSchema, type EnvelopeDesign } from "@cofre/shared";
import {
  createEmblemTexture,
  createSealGeometry,
  type WaxSealWithEmblemColor
} from "../utils/waxSealAssets";

const ENV_W = 2.4;
const ENV_H = 1.55;
const ENV_T = 0.09;

type PreviewPhase = "closed" | "entering" | "open";

function createPocketGeometry(width: number, height: number) {
  const pocket = new THREE.Shape();
  pocket.moveTo(-width / 2, -height / 2);
  pocket.lineTo(width / 2, -height / 2);
  pocket.lineTo(width / 2, height * 0.34);
  pocket.lineTo(0, -height * 0.16);
  pocket.lineTo(-width / 2, height * 0.34);
  pocket.closePath();

  const geo = new THREE.ExtrudeGeometry(pocket, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2
  });
  geo.computeVertexNormals();
  return geo;
}

function createFlapGeometry(shape: EnvelopeDesign["shape"], width: number, height: number, depth = 0.014) {
  const flap = new THREE.Shape();
  flap.moveTo(-width / 2, 0);
  flap.lineTo(width / 2, 0);

  if (shape === "rounded-flap") {
    flap.quadraticCurveTo(width * 0.36, -height * 0.82, 0, -height);
    flap.quadraticCurveTo(-width * 0.36, -height * 0.82, -width / 2, 0);
  } else if (shape === "baronial") {
    flap.bezierCurveTo(width * 0.46, -height * 0.55, width * 0.3, -height, 0, -height);
    flap.bezierCurveTo(-width * 0.3, -height, -width * 0.46, -height * 0.55, -width / 2, 0);
  } else if (shape === "square") {
    flap.lineTo(width / 2, -height * 0.84);
    flap.quadraticCurveTo(0, -height, -width / 2, -height * 0.84);
    flap.lineTo(-width / 2, 0);
  } else {
    flap.lineTo(0, -height);
  }

  flap.closePath();
  const geo = new THREE.ExtrudeGeometry(flap, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.006,
    bevelSegments: 2
  });
  geo.computeVertexNormals();
  return geo;
}

function createCanvasTexture(
  draw: (context: CanvasRenderingContext2D, size: number) => void,
  repeat = 1
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar la textura del sobre.");
  draw(context, canvas.width);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.needsUpdate = true;
  return texture;
}

function createPaperMaps(texture: EnvelopeDesign["paperTexture"]) {
  const strokeTexture = (roughness: boolean) => createCanvasTexture((context, size) => {
    const base = roughness
      ? texture === "pearl-shimmer" ? 205 : 218
      : 128;
    context.fillStyle = `rgb(${base}, ${base}, ${base})`;
    context.fillRect(0, 0, size, size);
    context.lineWidth = roughness ? 1 : 2;
    context.strokeStyle = roughness ? "rgba(255,255,255,.2)" : "rgba(255,255,255,.48)";

    if (texture === "linen") {
      for (let position = 0; position < size; position += 9) {
        context.beginPath();
        context.moveTo(position, 0);
        context.lineTo(position, size);
        context.stroke();
        context.beginPath();
        context.moveTo(0, position);
        context.lineTo(size, position);
        context.stroke();
      }
    } else if (texture === "pearl-shimmer") {
      for (let position = -size; position < size * 2; position += 18) {
        context.beginPath();
        context.moveTo(position, 0);
        context.lineTo(position - size, size);
        context.stroke();
      }
    } else {
      for (let index = 0; index < 110; index += 1) {
        const x = (index * 73 + 29) % size;
        const y = (index * 139 + 47) % size;
        const length = texture === "handmade-deckle" ? 9 : 4;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + length, y + ((index % 3) - 1));
        context.stroke();
      }
    }
  }, texture === "linen" ? 2 : 1);

  return { bumpMap: strokeTexture(false), roughnessMap: strokeTexture(true) };
}

function VelvetBow({ color }: { color: string }) {
  return (
    <group position={[0, 0.02, 0.02]}>
      <mesh position={[-0.105, 0.035, 0]} rotation={[0, 0, -0.38]} castShadow>
        <torusGeometry args={[0.115, 0.04, 10, 28, Math.PI * 1.7]} />
        <meshStandardMaterial color={color} roughness={0.88} />
      </mesh>
      <mesh position={[0.105, 0.035, 0]} rotation={[0, 0, Math.PI + 0.38]} castShadow>
        <torusGeometry args={[0.115, 0.04, 10, 28, Math.PI * 1.7]} />
        <meshStandardMaterial color={color} roughness={0.88} />
      </mesh>
      <mesh position={[0, 0, 0.025]} castShadow>
        <sphereGeometry args={[0.075, 18, 14]} />
        <meshStandardMaterial color={color} roughness={0.82} />
      </mesh>
      <mesh position={[-0.065, -0.16, -0.005]} rotation={[0, 0, 0.12]} castShadow>
        <boxGeometry args={[0.075, 0.31, 0.025]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      <mesh position={[0.065, -0.16, -0.005]} rotation={[0, 0, -0.12]} castShadow>
        <boxGeometry args={[0.075, 0.31, 0.025]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
    </group>
  );
}

function Envelope({
  design,
  phase,
  onOpen
}: {
  design: EnvelopeDesign;
  phase: PreviewPhase;
  onOpen: () => void;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const sizeScale = design.size === "compact" ? 0.82 : design.size === "grand" ? 1.12 : 1;
  const exteriorColor = design.baseColor || design.body.color;
  const flapColor = exteriorColor;
  const innerColor = design.innerLinerColor || design.card.color;
  const waxSeal = design.waxSeal as WaxSealWithEmblemColor;
  const emblemColor = waxSeal.emblemColor?.trim() || "#F5E4D2";

  const flapGeo = useMemo(
    () => createFlapGeometry(design.shape, ENV_W, ENV_H * 0.58),
    [design.shape]
  );
  const pocketGeo = useMemo(() => createPocketGeometry(ENV_W, ENV_H), []);
  const sealGeo = useMemo(createSealGeometry, []);
  const paperMaps = useMemo(() => createPaperMaps(design.paperTexture), [design.paperTexture]);
  const emblemTexture = useMemo(
    () => createEmblemTexture(waxSeal.emblem, waxSeal.initials, false),
    [waxSeal.emblem, waxSeal.initials]
  );
  const emblemOverlay = useMemo(
    () => createEmblemTexture(waxSeal.emblem, waxSeal.initials, true, emblemColor),
    [waxSeal.emblem, waxSeal.initials, emblemColor]
  );

  useEffect(() => () => flapGeo.dispose(), [flapGeo]);
  useEffect(() => () => pocketGeo.dispose(), [pocketGeo]);
  useEffect(() => () => sealGeo.dispose(), [sealGeo]);
  useEffect(() => () => {
    paperMaps.bumpMap.dispose();
    paperMaps.roughnessMap.dispose();
  }, [paperMaps]);
  useEffect(() => () => emblemTexture.dispose(), [emblemTexture]);
  useEffect(() => () => emblemOverlay.dispose(), [emblemOverlay]);

  useEffect(() => () => {
    document.body.style.cursor = "";
  }, []);

  const halfT = ENV_T / 2;
  const flapPivotY = ENV_H / 2;
  const ribbonStyle = design.ribbon.enabled ? design.ribbon.style : "none";
  const isClosed = phase === "closed";

  const { flapRotation, sealScale, cardLift } = useSpring({
    flapRotation: isClosed ? 0 : -Math.PI * 0.78,
    sealScale: isClosed ? 1 : 0,
    cardLift: isClosed ? 0 : 0.34,
    config: { mass: 1.4, tension: 75, friction: 24 },
    immediate: reduceMotion
  });

  const ribbonThickness = ENV_T + 0.095;

  return (
    <Float
      speed={1.1}
      rotationIntensity={reduceMotion ? 0 : 0.06}
      floatIntensity={reduceMotion ? 0 : 0.12}
    >
      <group
        rotation={[0.03, -0.14, 0]}
        scale={sizeScale}
        onClick={event => {
          event.stopPropagation();
          if (isClosed) onOpen();
        }}
        onPointerOver={() => {
          if (isClosed) document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => { document.body.style.cursor = ""; }}
      >
        <mesh castShadow receiveShadow>
          <boxGeometry args={[ENV_W, ENV_H, ENV_T]} />
          <meshStandardMaterial
            color={exteriorColor}
            roughness={0.78}
            metalness={0.015}
            bumpMap={paperMaps.bumpMap}
            bumpScale={0.012}
            roughnessMap={paperMaps.roughnessMap}
          />
        </mesh>

        <animated.mesh
          position-y={cardLift}
          position-z={halfT * 0.15}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[ENV_W * 0.9, ENV_H * 0.72, 0.016]} />
          <meshStandardMaterial
            color={innerColor}
            roughness={0.74}
            bumpMap={paperMaps.bumpMap}
            bumpScale={0.008}
          />
        </animated.mesh>

        <mesh
          geometry={pocketGeo}
          position={[0, 0, halfT + 0.004]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={exteriorColor}
            roughness={0.74}
            bumpMap={paperMaps.bumpMap}
            bumpScale={0.01}
          />
        </mesh>

        <animated.group
          position={[0, flapPivotY, halfT + 0.022]}
          rotation-x={flapRotation}
        >
          <mesh geometry={flapGeo} castShadow receiveShadow>
            <meshStandardMaterial
              color={flapColor}
              roughness={0.72}
              metalness={0.02}
              bumpMap={paperMaps.bumpMap}
              bumpScale={0.01}
            />
          </mesh>
        </animated.group>

        {ribbonStyle !== "none" && isClosed && (
          <group>
            {ribbonStyle !== "velvet-bow" && (
              <mesh position={[0, 0, 0.012]} castShadow receiveShadow>
                <boxGeometry args={[0.19, ENV_H + 0.03, ribbonThickness]} />
                <meshStandardMaterial
                  color={design.ribbon.color}
                  metalness={0.1}
                  roughness={0.48}
                />
              </mesh>
            )}
            {ribbonStyle === "cross-wrap" && (
              <mesh position={[0, 0, 0.012]} castShadow receiveShadow>
                <boxGeometry args={[ENV_W + 0.03, 0.18, ribbonThickness + 0.008]} />
                <meshStandardMaterial
                  color={design.ribbon.color}
                  metalness={0.1}
                  roughness={0.48}
                />
              </mesh>
            )}
            {ribbonStyle === "velvet-bow" && (
              <group>
                <mesh position={[0, 0, 0.012]} castShadow receiveShadow>
                  <boxGeometry args={[0.17, ENV_H + 0.03, ribbonThickness]} />
                  <meshStandardMaterial color={design.ribbon.color} roughness={0.9} />
                </mesh>
                <group position={[0, 0, halfT + 0.068]}>
                  <VelvetBow color={design.ribbon.color} />
                </group>
              </group>
            )}
          </group>
        )}

        {waxSeal.enabled && (
          <animated.group
            position={[0, -0.18, halfT + 0.066]}
            scale={sealScale}
          >
            <mesh geometry={sealGeo} castShadow receiveShadow>
              <meshStandardMaterial
                color={waxSeal.color}
                roughness={0.58}
                metalness={0.015}
                bumpMap={emblemTexture}
                bumpScale={0.06}
              />
            </mesh>
            <mesh position={[0, 0, 0.058]} renderOrder={10}>
              <planeGeometry args={[0.29, 0.29]} />
              <meshBasicMaterial
                map={emblemOverlay}
                transparent
                depthWrite={false}
              />
            </mesh>
          </animated.group>
        )}
      </group>
    </Float>
  );
}

function PreviewScene({
  design,
  phase,
  onPhaseChange,
  onStartOpening,
  onWebglLost,
  interactive
}: {
  design: EnvelopeDesign;
  phase: PreviewPhase;
  onPhaseChange: (phase: PreviewPhase) => void;
  onStartOpening: () => void;
  onWebglLost: () => void;
  interactive: boolean;
}) {
  const { camera, gl } = useThree();
  const reduceMotion = useReducedMotion() ?? false;
  const finishedCameraEntry = useRef(false);
  const initialPosition = useMemo(() => new THREE.Vector3(0, 0.1, 4.8), []);
  const immersivePosition = useMemo(() => new THREE.Vector3(0, 0.22, 3.85), []);
  const initialLookAt = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const immersiveLookAt = useMemo(() => new THREE.Vector3(0, 0.12, 0), []);

  useEffect(() => {
    const canvas = gl.domElement;
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      onWebglLost();
    };
    canvas.addEventListener("webglcontextlost", handleContextLost, false);
    return () => canvas.removeEventListener("webglcontextlost", handleContextLost, false);
  }, [gl, onWebglLost]);

  useEffect(() => {
    if (phase === "entering") finishedCameraEntry.current = false;
  }, [phase]);

  useFrame((_, delta) => {
    const targetPosition = phase === "closed" ? initialPosition : immersivePosition;
    const targetLookAt = phase === "closed" ? initialLookAt : immersiveLookAt;
    const targetFov = phase === "closed" ? 36 : 42;
    const frameDelta = Math.min(delta, 0.05);
    const factor = reduceMotion ? 1 : 1 - Math.exp(-frameDelta * 3);

    camera.position.lerp(targetPosition, factor);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov += (targetFov - camera.fov) * factor;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(targetLookAt);

    if (
      phase === "entering" &&
      !finishedCameraEntry.current &&
      (reduceMotion || camera.position.distanceTo(immersivePosition) < 0.055)
    ) {
      finishedCameraEntry.current = true;
      onPhaseChange("open");
    }
  });

  return (
    <Suspense fallback={null}>
      <ambientLight intensity={0.85} />
      <directionalLight position={[2.5, 3.5, 5]} intensity={1.45} />
      <directionalLight position={[-3, -1, 2]} intensity={0.45} />
      <Environment preset="studio" />
      <Envelope
        design={design}
        phase={phase}
        onOpen={onStartOpening}
      />
      {interactive && phase === "closed" && (
        <OrbitControls
          target={[0, 0, 0]}
          enablePan={false}
          minPolarAngle={Math.PI * 0.32}
          maxPolarAngle={Math.PI * 0.68}
          minAzimuthAngle={-0.65}
          maxAzimuthAngle={0.65}
          minDistance={3.6}
          maxDistance={6.5}
        />
      )}
    </Suspense>
  );
}

export default function EnvelopePreview({
  design,
  open = false,
  interactive = true,
  onOpenChange
}: {
  design: EnvelopeDesign;
  open?: boolean;
  interactive?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const normalizedDesign = useMemo(() => envelopeDesignSchema.parse(design), [design]);
  const [phase, setPhase] = useState<PreviewPhase>(open ? "entering" : "closed");
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    if (open) {
      setPhase(current => current === "closed" ? "entering" : current);
      return;
    }
    setPhase("closed");
  }, [open]);

  const startOpening = useCallback(() => {
    setPhase("entering");
    onOpenChange?.(true);
  }, [onOpenChange]);

  const handleWebglLost = useCallback(() => setWebglUnavailable(true), []);

  const fallbackContent = (
    <>
      <Mail size={48} strokeWidth={1.5} aria-hidden="true" />
      <p>La vista 3D no está disponible en este dispositivo.</p>
    </>
  );

  return (
    <div className="preview-canvas" aria-label="Vista previa 3D interactiva del sobre">
      {webglUnavailable ? (
        <div className="canvas-fallback" role="status" aria-label="Vista previa simplificada">
          {fallbackContent}
        </div>
      ) : (
        <Canvas
          camera={{ position: [0, 0.1, 4.8], fov: 36 }}
          dpr={[1, 1.5]}
          fallback={
            <div className="canvas-fallback" aria-label="Vista previa 2D">
              {fallbackContent}
            </div>
          }
        >
          <PreviewScene
            design={normalizedDesign}
            phase={phase}
            onPhaseChange={setPhase}
            onStartOpening={startOpening}
            onWebglLost={handleWebglLost}
            interactive={interactive}
          />
        </Canvas>
      )}
      {phase !== "closed" && !webglUnavailable && (
        <div className="envelope-preview-sequence" aria-live="polite">
          <p className="envelope-preview-status">
            {phase === "entering"
              ? "Abriendo la solapa y acercándonos al interior…"
              : "Sobre abierto. Explora el forro y sus detalles."}
          </p>
        </div>
      )}
    </div>
  );
}
