import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { useReducedMotion } from "motion/react";
import { Canvas, useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { animated, useSpring } from "@react-spring/three";
import {
  CanvasTexture,
  DoubleSide,
  RepeatWrapping,
  Shape,
  SRGBColorSpace
} from "three";
import type { EnvelopeSummary } from "./treasureChestApi";
import { getCarouselFanSlots, getCarouselFrontIndex } from "./chestMachine";
import {
  createEmblemTexture,
  createSealGeometry,
  type WaxSealEmblem,
  type WaxSealWithEmblemColor
} from "../envelope-studio/utils/waxSealAssets";
import "./treasureChest.css";

type TreasureChestPhase = "closed" | "opening_chest" | "selecting_envelope" | "opening_envelope";
type SurfaceName = "wood" | "gold" | "velvet" | "paper";
type TextureLayer = "color" | "bump" | "roughness";

interface SurfaceMaps {
  map: CanvasTexture;
  bumpMap: CanvasTexture;
  roughnessMap: CanvasTexture;
}

interface ChestTextures {
  wood: SurfaceMaps;
  gold: SurfaceMaps;
  velvet: SurfaceMaps;
  paper: SurfaceMaps;
}

interface CarouselEnvelope {
  id: string;
  guestName: string;
  createdAt: string;
  color: string;
  sealColor: string;
  emblem: WaxSealEmblem;
  initials?: string;
  emblemColor: string;
  hasSeal: boolean;
  reviewed: boolean;
}

const chestPalette = {
  woodLight: "#BD8550",
  woodMid: "#96613E",
  woodDark: "#714832",
  goldLight: "#F0D08A",
  goldMid: "#C49655",
  goldDark: "#76502F",
  velvet: "#57394B",
  velvetShadow: "#342430",
  paper: "#F5EBDD",
  seal: "#824852"
} as const;

function textureBase(name: SurfaceName, layer: TextureLayer): string {
  if (layer === "bump") return "#808080";
  if (layer === "roughness") return name === "gold" ? "#A0A0A0" : "#B8B8B8";
  switch (name) {
    case "wood": return "#8B5C3C";
    case "gold": return "#C49655";
    case "velvet": return "#513548";
    case "paper": return "#F5EBDD";
  }
}

function createTexture(name: SurfaceName, layer: TextureLayer): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo crear la textura del cofre.");

  context.fillStyle = textureBase(name, layer);
  context.fillRect(0, 0, canvas.width, canvas.height);

  const isColor = layer === "color";
  if (name === "wood") {
    for (let index = 0; index < 24; index += 1) {
      const y = index * 12 + (index % 3) * 2;
      context.strokeStyle = isColor
        ? index % 2 === 0 ? "rgb(62 37 25 / 25%)" : "rgb(232 188 130 / 18%)"
        : index % 2 === 0 ? "rgb(35 35 35 / 26%)" : "rgb(205 205 205 / 20%)";
      context.lineWidth = index % 5 === 0 ? 2 : 1;
      context.beginPath();
      context.moveTo(0, y);
      context.bezierCurveTo(72, y - 5, 164, y + 6, 256, y - 2);
      context.stroke();
    }
    for (let index = 0; index < 4; index += 1) {
      context.beginPath();
      context.ellipse(32 + index * 67, 45 + (index % 2) * 111, 13, 5, 0.1, 0, Math.PI * 2);
      context.strokeStyle = isColor ? "rgb(66 39 26 / 30%)" : "rgb(45 45 45 / 24%)";
      context.stroke();
    }
  } else if (name === "gold") {
    for (let index = 0; index < 180; index += 1) {
      const x = (index * 73) % 256;
      const y = (index * 131) % 256;
      context.fillStyle = isColor
        ? index % 2 ? "rgb(255 235 185 / 20%)" : "rgb(91 58 26 / 15%)"
        : index % 2 ? "rgb(211 211 211 / 28%)" : "rgb(53 53 53 / 16%)";
      context.beginPath();
      context.arc(x, y, index % 4 === 0 ? 1.8 : 1, 0, Math.PI * 2);
      context.fill();
    }
  } else if (name === "velvet") {
    for (let index = -256; index < 512; index += 7) {
      context.strokeStyle = isColor ? "rgb(241 216 218 / 8%)" : "rgb(205 205 205 / 11%)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(index, 0);
      context.lineTo(index + 256, 256);
      context.stroke();
    }
  } else {
    for (let index = 0; index < 92; index += 1) {
      const x = (index * 47) % 256;
      const y = (index * 89) % 256;
      context.strokeStyle = isColor ? "rgb(120 103 83 / 17%)" : "rgb(153 153 153 / 18%)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 5 + index % 7, y + (index % 3) - 1);
      context.stroke();
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(name === "wood" ? 1 : 1.4, name === "wood" ? 1.4 : 1);
  if (layer === "color") texture.colorSpace = SRGBColorSpace;
  return texture;
}

function createSurfaceMaps(name: SurfaceName): SurfaceMaps {
  return {
    map: createTexture(name, "color"),
    bumpMap: createTexture(name, "bump"),
    roughnessMap: createTexture(name, "roughness")
  };
}

function useChestTextures(): ChestTextures {
  const textures = useMemo<ChestTextures>(() => ({
    wood: createSurfaceMaps("wood"),
    gold: createSurfaceMaps("gold"),
    velvet: createSurfaceMaps("velvet"),
    paper: createSurfaceMaps("paper")
  }), []);

  useEffect(() => () => {
    Object.values(textures).forEach(surface => {
      surface.map.dispose();
      surface.bumpMap.dispose();
      surface.roughnessMap.dispose();
    });
  }, [textures]);

  return textures;
}

function getCarouselRadius(count: number): number {
  return Math.max(2.55, Math.min(4.2, 1.85 + count * 0.28));
}

function EnvelopeCarouselCard({
  envelope,
  slot,
  radius,
  width,
  height,
  focused,
  selected,
  textures,
  onSelect,
  onHover
}: {
  envelope: CarouselEnvelope;
  slot: { relativeIndex: number; angle: number };
  radius: number;
  width: number;
  height: number;
  focused: boolean;
  selected: boolean;
  textures: ChestTextures;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const [hovered, setHovered] = useState(false);
  const absSlot = Math.abs(slot.relativeIndex);
  const isPromoted = selected || hovered;

  const { positionX, positionY, positionZ, rotationY, rotationZ, lift, scale } = useSpring({
    positionX: selected
      ? 0
      : Math.sin(slot.angle) * radius + (hovered ? -Math.sin(slot.angle) * 0.22 : 0),
    positionY: selected
      ? 0.55
      : (hovered ? 0.26 : focused ? 0.14 : 0) - (1 - Math.cos(slot.angle)) * 0.42,
    positionZ: selected
      ? 1.75
      : hovered
        ? 1.15
        : 0.35 + (focused ? 0.28 : 0) - absSlot * 0.24,
    rotationY: isPromoted ? 0 : -slot.angle * 0.32,
    rotationZ: isPromoted ? 0 : -slot.angle * 0.14,
    lift: selected ? 0.24 : hovered ? 0.22 : 0,
    scale: selected ? 1.32 : hovered ? 1.22 : focused ? 1.08 : Math.max(0.82, 1 - absSlot * 0.08),
    config: { mass: 1.4, tension: 58, friction: 26 },
    delay: 0,
    immediate: reduceMotion
  });

  const flapShape = useMemo(() => {
    const shape = new Shape();
    shape.moveTo(-width / 2, height / 2 - 0.015);
    shape.lineTo(width / 2, height / 2 - 0.015);
    shape.lineTo(0, height / 2 - height * 0.42);
    shape.closePath();
    return shape;
  }, [height, width]);

  const sealGeo = useMemo(createSealGeometry, []);
  const emblemBumpMap = useMemo(
    () => createEmblemTexture(envelope.emblem, envelope.initials, false),
    [envelope.emblem, envelope.initials]
  );
  const emblemOverlayMap = useMemo(
    () => createEmblemTexture(envelope.emblem, envelope.initials, true, envelope.emblemColor),
    [envelope.emblem, envelope.initials, envelope.emblemColor]
  );

  useEffect(() => () => sealGeo.dispose(), [sealGeo]);
  useEffect(() => () => emblemBumpMap.dispose(), [emblemBumpMap]);
  useEffect(() => () => emblemOverlayMap.dispose(), [emblemOverlayMap]);

  const renderOrder = selected ? 30 : hovered ? 25 : Math.max(1, 20 - absSlot * 3);

  return (
    <animated.group
      position-x={positionX}
      position-y={positionY}
      position-z={positionZ}
      rotation-y={rotationY}
      rotation-z={rotationZ}
      scale={scale}
      onPointerOver={event => {
        event.stopPropagation();
        setHovered(true);
        onHover(envelope.id);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={event => {
        event.stopPropagation();
        setHovered(false);
        onHover(null);
        document.body.style.cursor = "";
      }}
      onClick={event => {
        event.stopPropagation();
        onSelect(envelope.id);
      }}
    >
      <animated.group position-y={lift}>
        <RoundedBox
          args={[width, height, 0.075]}
          radius={0.035}
          smoothness={3}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={envelope.color}
            map={textures.paper.map}
            bumpMap={textures.paper.bumpMap}
            bumpScale={0.025}
            roughnessMap={textures.paper.roughnessMap}
            roughness={0.72}
          />
        </RoundedBox>
        <mesh position={[0, 0, 0.041]} renderOrder={renderOrder}>
          <shapeGeometry args={[flapShape]} />
          <meshStandardMaterial
            color={envelope.color}
            map={textures.paper.map}
            bumpMap={textures.paper.bumpMap}
            bumpScale={0.02}
            roughnessMap={textures.paper.roughnessMap}
            roughness={0.72}
            side={DoubleSide}
          />
        </mesh>
        {envelope.hasSeal && (
          <group position={[0, -height * 0.08, 0.056]} scale={0.48}>
            <mesh geometry={sealGeo} renderOrder={renderOrder + 1} castShadow receiveShadow>
              <meshStandardMaterial
                color={envelope.sealColor}
                bumpMap={emblemBumpMap}
                bumpScale={0.06}
                roughness={0.58}
                metalness={0.015}
              />
            </mesh>
            <mesh position={[0, 0, 0.058]} renderOrder={renderOrder + 10}>
              <planeGeometry args={[0.29, 0.29]} />
              <meshBasicMaterial
                map={emblemOverlayMap}
                transparent
                depthWrite={false}
              />
            </mesh>
          </group>
        )}
        {envelope.reviewed && (
          <mesh position={[width * 0.39, height * 0.39, 0.05]} renderOrder={renderOrder + 1}>
            <sphereGeometry args={[0.055, 12, 10]} />
            <meshStandardMaterial
              color={chestPalette.goldLight}
              emissive={chestPalette.goldDark}
              emissiveIntensity={0.4}
            />
          </mesh>
        )}
      </animated.group>
    </animated.group>
  );
}

function ChestCarousel({
  envelopes,
  carouselRotation,
  selectedEnvelopeId,
  textures,
  onSelect,
  onHover
}: {
  envelopes: CarouselEnvelope[];
  carouselRotation: number;
  selectedEnvelopeId?: string;
  textures: ChestTextures;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const frontIndex = getCarouselFrontIndex(envelopes.length, carouselRotation) ?? 0;
  const fanSlots = getCarouselFanSlots(envelopes.length, frontIndex);
  const radius = getCarouselRadius(envelopes.length);
  const width = Math.max(0.58, Math.min(0.96, 1.02 - Math.max(0, envelopes.length - 3) * 0.05));
  const height = width * 0.7;

  return (
    <group position={[0, 1.12, 1.9]}>
      {fanSlots.map(slot => {
        const envelope = envelopes[slot.index];
        return (
          <EnvelopeCarouselCard
            key={envelope.id}
            envelope={envelope}
            slot={slot}
            radius={radius}
            width={width}
            height={height}
            focused={slot.relativeIndex === 0}
            selected={envelope.id === selectedEnvelopeId}
            textures={textures}
            onSelect={onSelect}
            onHover={onHover}
          />
        );
      })}
    </group>
  );
}

function ChestScene({
  phase,
  envelopes,
  carouselRotation,
  selectedEnvelopeId,
  onSelect,
  onHover
}: {
  phase: TreasureChestPhase;
  envelopes: CarouselEnvelope[];
  carouselRotation: number;
  selectedEnvelopeId?: string;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const opened = phase === "selecting_envelope" || phase === "opening_envelope";
  const [lidOpen, setLidOpen] = useState(opened);
  const textures = useChestTextures();
  const carouselRadius = getCarouselRadius(envelopes.length);

  useEffect(() => {
    if (phase === "opening_chest" && !reduceMotion) {
      const timer = window.setTimeout(() => setLidOpen(true), 1050);
      return () => window.clearTimeout(timer);
    }
    setLidOpen(opened);
  }, [opened, phase, reduceMotion]);

  const {
    lidRotation,
    lightIntensity,
    sceneScale,
    cameraX,
    cameraY,
    cameraZ,
    targetY
  } = useSpring({
    lidRotation: lidOpen ? -1.55 : 0,
    lightIntensity: phase === "closed" ? 0.12 : phase === "opening_chest" ? 3.2 : 1.15,
    sceneScale: phase === "selecting_envelope" ? 0.96 : phase === "opening_envelope" ? 1.02 : 1.14,
    cameraX: phase === "selecting_envelope" ? 0 : 0.45,
    cameraY: phase === "selecting_envelope" ? 2.15 : 2.05,
    cameraZ: phase === "selecting_envelope" ? Math.max(5.4, carouselRadius + 2.8) : 5.2,
    targetY: phase === "selecting_envelope" ? 0.75 : 0,
    config: { mass: 2.2, tension: 26, friction: 34 },
    immediate: reduceMotion
  });

  useFrame(({ camera }) => {
    camera.position.set(cameraX.get(), cameraY.get(), cameraZ.get());
    camera.lookAt(0, targetY.get(), 0);
  });

  return (
    <>
      <ambientLight intensity={1.05} />
      <directionalLight position={[2.5, 4.2, 5.5]} intensity={1.85} />
      <directionalLight position={[-3, 2, -2]} intensity={0.75} color={chestPalette.goldLight} />
      <animated.pointLight
        position={[0, 0.65, 0]}
        color={chestPalette.goldLight}
        intensity={lightIntensity}
        distance={5.5}
        decay={1.8}
      />
      <animated.group scale={sceneScale}>
        <RoundedBox
          args={[2.72, 0.18, 1.55]}
          radius={0.06}
          smoothness={3}
          position={[0, -0.67, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={chestPalette.woodDark}
            map={textures.wood.map}
            bumpMap={textures.wood.bumpMap}
            bumpScale={0.09}
            roughnessMap={textures.wood.roughnessMap}
            roughness={0.72}
          />
        </RoundedBox>
        <RoundedBox
          args={[2.68, 1.12, 0.2]}
          radius={0.08}
          smoothness={3}
          position={[0, -0.08, 0.69]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={chestPalette.woodMid}
            map={textures.wood.map}
            bumpMap={textures.wood.bumpMap}
            bumpScale={0.08}
            roughnessMap={textures.wood.roughnessMap}
            roughness={0.66}
          />
        </RoundedBox>
        <RoundedBox
          args={[2.68, 1.12, 0.2]}
          radius={0.08}
          smoothness={3}
          position={[0, -0.08, -0.69]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={chestPalette.woodDark}
            map={textures.wood.map}
            bumpMap={textures.wood.bumpMap}
            bumpScale={0.08}
            roughnessMap={textures.wood.roughnessMap}
            roughness={0.69}
          />
        </RoundedBox>
        {[-1, 1].map(side => (
          <RoundedBox
            key={`chest-side-${side}`}
            args={[0.2, 1.12, 1.2]}
            radius={0.06}
            smoothness={3}
            position={[side * 1.24, -0.08, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color={side < 0 ? chestPalette.woodMid : chestPalette.woodDark}
              map={textures.wood.map}
              bumpMap={textures.wood.bumpMap}
              bumpScale={0.08}
              roughnessMap={textures.wood.roughnessMap}
              roughness={0.68}
            />
          </RoundedBox>
        ))}

        <mesh position={[0, -0.565, 0]} receiveShadow>
          <boxGeometry args={[2.28, 0.035, 1.12]} />
          <meshStandardMaterial
            color={chestPalette.velvet}
            map={textures.velvet.map}
            bumpMap={textures.velvet.bumpMap}
            bumpScale={0.05}
            roughnessMap={textures.velvet.roughnessMap}
            roughness={0.88}
            emissive={chestPalette.velvetShadow}
            emissiveIntensity={0.16}
          />
        </mesh>
        <mesh position={[0, -0.08, -0.565]} receiveShadow>
          <boxGeometry args={[2.26, 0.92, 0.035]} />
          <meshStandardMaterial
            color={chestPalette.velvet}
            map={textures.velvet.map}
            bumpMap={textures.velvet.bumpMap}
            bumpScale={0.04}
            roughnessMap={textures.velvet.roughnessMap}
            roughness={0.9}
          />
        </mesh>
        {[-1, 1].map(side => (
          <mesh key={`velvet-liner-${side}`} position={[side * 1.12, -0.08, 0]}>
            <boxGeometry args={[0.035, 0.88, 1.08]} />
            <meshStandardMaterial
              color={chestPalette.velvet}
              map={textures.velvet.map}
              bumpMap={textures.velvet.bumpMap}
              bumpScale={0.04}
              roughnessMap={textures.velvet.roughnessMap}
              roughness={0.9}
            />
          </mesh>
        ))}

        <mesh position={[0, -0.13, 0.805]} castShadow>
          <boxGeometry args={[0.2, 1.18, 0.035]} />
          <meshStandardMaterial
            color={chestPalette.goldMid}
            map={textures.gold.map}
            bumpMap={textures.gold.bumpMap}
            bumpScale={0.035}
            roughnessMap={textures.gold.roughnessMap}
            metalness={0.72}
            roughness={0.28}
          />
        </mesh>
        <mesh position={[0, -0.47, 0.81]} castShadow>
          <boxGeometry args={[2.72, 0.12, 0.045]} />
          <meshStandardMaterial
            color={chestPalette.goldMid}
            map={textures.gold.map}
            bumpMap={textures.gold.bumpMap}
            bumpScale={0.03}
            roughnessMap={textures.gold.roughnessMap}
            metalness={0.7}
            roughness={0.3}
          />
        </mesh>
        <RoundedBox
          args={[1.18, 0.14, 0.035]}
          radius={0.035}
          smoothness={3}
          position={[0, 0.46, 0.805]}
          castShadow
        >
          <meshStandardMaterial
            color={chestPalette.paper}
            map={textures.paper.map}
            bumpMap={textures.paper.bumpMap}
            bumpScale={0.018}
            roughnessMap={textures.paper.roughnessMap}
            roughness={0.58}
          />
        </RoundedBox>
        {[-1, 1].flatMap(side => [-1, 1].map(vertical => (
          <RoundedBox
            key={`corner-${side}-${vertical}`}
            args={[0.3, 0.26, 0.06]}
            radius={0.045}
            smoothness={3}
            position={[side * 1.16, vertical * 0.43, 0.81]}
            castShadow
          >
            <meshStandardMaterial
              color={chestPalette.goldMid}
              map={textures.gold.map}
              bumpMap={textures.gold.bumpMap}
              bumpScale={0.03}
              roughnessMap={textures.gold.roughnessMap}
              metalness={0.72}
              roughness={0.28}
            />
          </RoundedBox>
        )))}

        <RoundedBox
          args={[0.42, 0.48, 0.13]}
          radius={0.09}
          smoothness={5}
          position={[0, -0.02, 0.86]}
          castShadow
        >
          <meshStandardMaterial
            color={chestPalette.goldLight}
            map={textures.gold.map}
            bumpMap={textures.gold.bumpMap}
            bumpScale={0.022}
            roughnessMap={textures.gold.roughnessMap}
            metalness={0.58}
            roughness={0.27}
          />
        </RoundedBox>
        <mesh position={[0, 0.01, 0.94]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.105, 0.023, 8, 24]} />
          <meshStandardMaterial
            color={chestPalette.goldDark}
            map={textures.gold.map}
            roughnessMap={textures.gold.roughnessMap}
            metalness={0.62}
            roughness={0.26}
          />
        </mesh>
        <mesh position={[0, 0.01, 0.955]}>
          <sphereGeometry args={[0.052, 16, 12]} />
          <meshStandardMaterial color={chestPalette.seal} roughness={0.4} />
        </mesh>

        {[-0.86, 0.86].map(x => (
          <group key={`hinge-${x}`}>
            <RoundedBox
              args={[0.34, 0.13, 0.065]}
              radius={0.025}
              smoothness={3}
              position={[x, 0.52, -0.76]}
            >
              <meshStandardMaterial
                color={chestPalette.goldMid}
                map={textures.gold.map}
                bumpMap={textures.gold.bumpMap}
                roughnessMap={textures.gold.roughnessMap}
                metalness={0.74}
                roughness={0.29}
              />
            </RoundedBox>
            <mesh position={[x, 0.51, -0.8]} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[0.048, 0.048, 0.08, 14]} />
              <meshStandardMaterial
                color={chestPalette.goldLight}
                map={textures.gold.map}
                roughnessMap={textures.gold.roughnessMap}
                metalness={0.68}
                roughness={0.28}
              />
            </mesh>
          </group>
        ))}

        <animated.group position={[0, 0.48, -0.68]} rotation-x={lidRotation}>
          <RoundedBox
            args={[2.9, 0.68, 1.72]}
            radius={0.2}
            smoothness={6}
            position={[0, 0.28, 0.79]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color={chestPalette.woodLight}
              map={textures.wood.map}
              bumpMap={textures.wood.bumpMap}
              bumpScale={0.075}
              roughnessMap={textures.wood.roughnessMap}
              roughness={0.62}
            />
          </RoundedBox>
          <RoundedBox
            args={[2.52, 0.035, 1.34]}
            radius={0.1}
            smoothness={4}
            position={[0, -0.075, 0.79]}
            receiveShadow
          >
            <meshStandardMaterial
              color={chestPalette.velvet}
              map={textures.velvet.map}
              bumpMap={textures.velvet.bumpMap}
              bumpScale={0.04}
              roughnessMap={textures.velvet.roughnessMap}
              roughness={0.88}
            />
          </RoundedBox>
          <mesh position={[0, 0.16, 0.79]} castShadow>
            <boxGeometry args={[0.22, 0.7, 0.045]} />
            <meshStandardMaterial
              color={chestPalette.goldMid}
              map={textures.gold.map}
              bumpMap={textures.gold.bumpMap}
              roughnessMap={textures.gold.roughnessMap}
              metalness={0.68}
              roughness={0.31}
            />
          </mesh>
          {[-1, 1].map(side => (
            <RoundedBox
              key={`lid-corner-${side}`}
              args={[0.28, 0.22, 0.06]}
              radius={0.04}
              smoothness={3}
              position={[side * 1.23, 0.28, 1.59]}
            >
              <meshStandardMaterial
                color={chestPalette.goldMid}
                map={textures.gold.map}
                bumpMap={textures.gold.bumpMap}
                roughnessMap={textures.gold.roughnessMap}
                metalness={0.7}
                roughness={0.3}
              />
            </RoundedBox>
          ))}
        </animated.group>
      </animated.group>

      {opened && (
        <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.8, 0.75]} />
          <meshBasicMaterial color={chestPalette.goldLight} transparent opacity={0.14} />
        </mesh>
      )}

      {(phase === "selecting_envelope" || phase === "opening_envelope") && envelopes.length > 0 && (
        <ChestCarousel
          envelopes={envelopes}
          carouselRotation={carouselRotation}
          selectedEnvelopeId={phase === "opening_envelope" ? selectedEnvelopeId : undefined}
          textures={textures}
          onSelect={onSelect}
          onHover={onHover}
        />
      )}
    </>
  );
}

function getCarouselEnvelopes(
  envelopes: EnvelopeSummary[],
  reviewedEnvelopeIds: string[]
): CarouselEnvelope[] {
  const reviewedIds = new Set(reviewedEnvelopeIds);
  return envelopes.map(envelope => {
    const waxSeal = envelope.design.waxSeal as WaxSealWithEmblemColor | undefined;
    return {
      id: envelope._id,
      guestName: envelope.guestName.trim() || "Un invitado especial",
      createdAt: envelope.createdAt,
      color: envelope.design.baseColor || envelope.design.body.color || chestPalette.paper,
      sealColor: waxSeal?.color || chestPalette.seal,
      emblem: waxSeal?.emblem ?? "monogram",
      initials: waxSeal?.initials,
      emblemColor: waxSeal?.emblemColor?.trim() || "#F5E4D2",
      hasSeal: waxSeal?.enabled ?? true,
      reviewed: reviewedIds.has(envelope._id)
    };
  });
}

function LostContextFallback({
  phase,
  envelopes,
  onSelect
}: {
  phase: TreasureChestPhase;
  envelopes: CarouselEnvelope[];
  onSelect: (id: string) => void;
}) {
  if (phase === "selecting_envelope") {
    return (
      <div className="chest-webgl-fallback-list" role="list" aria-label="Sobres disponibles en vista simplificada">
        {envelopes.map(envelope => (
          <button
            className="chest-webgl-fallback-envelope"
            type="button"
            key={envelope.id}
            style={{ backgroundColor: envelope.color }}
            onClick={() => onSelect(envelope.id)}
          >
            {envelope.guestName}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="chest-webgl-fallback-art" role="img" aria-label="Cofre en vista simplificada">
      <span className="chest-webgl-fallback-lid" />
      <span className="chest-webgl-fallback-lock">✦</span>
    </div>
  );
}

export default function TreasureChest3D({
  phase,
  envelopes = [],
  carouselRotation = 0,
  reviewedEnvelopeIds = [],
  selectedEnvelopeId,
  onOpen,
  onSelectEnvelope,
  onRotateCarousel
}: {
  phase: TreasureChestPhase;
  envelopes?: EnvelopeSummary[];
  carouselRotation?: number;
  reviewedEnvelopeIds?: string[];
  selectedEnvelopeId?: string;
  onOpen?: () => void;
  onSelectEnvelope?: (id: string) => void;
  onRotateCarousel?: (deltaRadians: number) => void;
}) {
  const accessibleName = phase === "closed"
    ? "Cofre cerrado. Presiona para abrirlo."
    : phase === "opening_chest" ? "Abriendo el cofre"
      : phase === "selecting_envelope" ? "Abanico 3D de sobres"
        : "Preparando la apertura del sobre";
  const carouselEnvelopes = useMemo(
    () => getCarouselEnvelopes(envelopes, reviewedEnvelopeIds),
    [envelopes, reviewedEnvelopeIds]
  );
  const frontIndex = getCarouselFrontIndex(carouselEnvelopes.length, carouselRotation);
  const currentEnvelope = frontIndex === null ? undefined : carouselEnvelopes[frontIndex];
  const [hoveredEnvelopeId, setHoveredEnvelopeId] = useState<string | null>(null);
  const hoveredEnvelope = carouselEnvelopes.find(envelope => envelope.id === hoveredEnvelopeId);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; lastX: number; dragged: boolean } | null>(null);
  const ignoreClickUntilRef = useRef(0);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const reduceMotion = useReducedMotion() ?? false;
  const rotationStep = carouselEnvelopes.length > 0
    ? (Math.PI * 2) / carouselEnvelopes.length
    : Math.PI / 6;

  useEffect(() => {
    if (phase === "selecting_envelope") return;
    setHoveredEnvelopeId(null);
    document.body.style.cursor = "";
  }, [phase]);

  useEffect(() => {
    const canvas = containerRef.current?.querySelector("canvas");
    if (!canvas || webglUnavailable) return;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setWebglUnavailable(true);
    };
    canvas.addEventListener("webglcontextlost", handleContextLost, false);
    return () => canvas.removeEventListener("webglcontextlost", handleContextLost, false);
  }, [phase, webglUnavailable]);

  function selectEnvelope(id: string): void {
    if (performance.now() < ignoreClickUntilRef.current) return;
    onSelectEnvelope?.(id);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (phase !== "selecting_envelope" || event.button !== 0) return;
    dragRef.current = { startX: event.clientX, lastX: event.clientX, dragged: false };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || !onRotateCarousel) return;

    const deltaX = event.clientX - drag.lastX;
    if (Math.abs(event.clientX - drag.startX) > 5) drag.dragged = true;
    if (drag.dragged && deltaX !== 0) {
      onRotateCarousel(-deltaX * 0.008);
    }
    drag.lastX = event.clientX;
  }

  function handlePointerUp(): void {
    if (dragRef.current?.dragged) ignoreClickUntilRef.current = performance.now() + 260;
    dragRef.current = null;
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    if (phase !== "selecting_envelope") return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      onRotateCarousel?.(rotationStep);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      onRotateCarousel?.(-rotationStep);
    } else if (event.key === "Enter" && currentEnvelope) {
      event.preventDefault();
      selectEnvelope(currentEnvelope.id);
    }
  }

  const fallback = (
    <LostContextFallback
      phase={phase}
      envelopes={carouselEnvelopes}
      onSelect={selectEnvelope}
    />
  );

  return (
    <div
      ref={containerRef}
      className={`treasure-chest-3d treasure-chest-phase-${phase}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      {webglUnavailable ? (
        fallback
      ) : (
        <Canvas
          camera={{ position: [0.45, 2.05, 5.2], fov: 34 }}
          dpr={[1, 1.5]}
          gl={{ powerPreference: "low-power" }}
          shadows
          fallback={fallback}
        >
          <ChestScene
            phase={phase}
            envelopes={carouselEnvelopes}
            carouselRotation={carouselRotation}
            selectedEnvelopeId={selectedEnvelopeId}
            onSelect={selectEnvelope}
            onHover={setHoveredEnvelopeId}
          />
        </Canvas>
      )}

      {phase === "closed" && (
        <button
          className="treasure-chest-3d-cta"
          type="button"
          aria-label={accessibleName}
          onClick={onOpen}
          disabled={!onOpen}
        >
          {onOpen ? "Presiona para abrir" : "El cofre está vacío"}
        </button>
      )}

      {phase === "selecting_envelope" && hoveredEnvelope && (
        <div className="chest-carousel-hover-meta" aria-live="polite">
          <strong>{hoveredEnvelope.guestName}</strong>
          <span>{new Date(hoveredEnvelope.createdAt).toLocaleDateString("es-CO", { dateStyle: "medium" })}</span>
        </div>
      )}

      {phase === "selecting_envelope" && (
        <div
          className="chest-carousel-a11y"
          role="group"
          aria-label={`${accessibleName}. Usa las flechas para girar y Enter para abrir.`}
          tabIndex={0}
          onKeyDown={handleKeyDown}
        >
          <span className="sr-only">
            {currentEnvelope ? `Sobre al frente: ${currentEnvelope.guestName}` : "No hay sobres"}
          </span>
        </div>
      )}
      {reduceMotion && <span className="sr-only">Movimiento reducido activado</span>}
    </div>
  );
}
