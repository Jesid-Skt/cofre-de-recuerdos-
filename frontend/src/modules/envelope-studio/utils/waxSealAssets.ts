import * as THREE from "three";
import type { EnvelopeDesign } from "@cofre/shared";

export type WaxSealEmblem = EnvelopeDesign["waxSeal"]["emblem"];

export type WaxSealWithEmblemColor = EnvelopeDesign["waxSeal"] & {
  emblemColor?: string;
};

export function createSealGeometry() {
  const shape = new THREE.Shape();
  const count = 64;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const radius = 0.205 + Math.sin(angle * 7) * 0.009 + Math.cos(angle * 11) * 0.005;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.006,
    bevelSegments: 3
  });
  geo.computeVertexNormals();
  return geo;
}

export function createEmblemTexture(
  emblem: WaxSealEmblem,
  initials: string | undefined,
  overlay = false,
  emblemColor = "rgb(245, 228, 210)"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar la textura del sello.");

  const size = canvas.width;
  const center = size / 2;

  if (!overlay) {
    context.fillStyle = "rgb(128,128,128)";
    context.fillRect(0, 0, size, size);
  }

  context.strokeStyle = overlay ? emblemColor : "rgb(244,244,244)";
  context.fillStyle = context.strokeStyle;
  context.lineWidth = 8;
  context.lineCap = "round";
  context.lineJoin = "round";

  if (emblem === "monogram") {
    context.font = "bold 116px Georgia, serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(initials?.trim().toLocaleUpperCase() || "♡", center, center + 4, size * 0.78);
  } else if (emblem === "rings") {
    context.beginPath();
    context.arc(center - 24, center, 48, 0, Math.PI * 2);
    context.arc(center + 24, center, 48, 0, Math.PI * 2);
    context.stroke();
  } else if (emblem === "star") {
    context.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const angle = -Math.PI / 2 + (point * Math.PI) / 5;
      const radius = point % 2 === 0 ? 75 : 32;
      const x = center + Math.cos(angle) * radius;
      const y = center + Math.sin(angle) * radius;
      if (point === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.stroke();
  } else if (emblem === "heart-crest") {
    context.beginPath();
    context.moveTo(center, center + 68);
    context.bezierCurveTo(center - 104, center + 6, center - 60, center - 80, center, center - 30);
    context.bezierCurveTo(center + 60, center - 80, center + 104, center + 6, center, center + 68);
    context.stroke();
    context.beginPath();
    context.moveTo(center, center + 96);
    context.lineTo(center - 78, center + 50);
    context.lineTo(center - 60, center + 122);
    context.lineTo(center, center + 156);
    context.lineTo(center + 60, center + 122);
    context.lineTo(center + 78, center + 50);
    context.closePath();
    context.stroke();
  } else {
    context.beginPath();
    context.moveTo(center, center + 82);
    context.bezierCurveTo(center - 52, center + 8, center - 28, center - 80, center, center - 94);
    context.bezierCurveTo(center + 28, center - 80, center + 52, center + 8, center, center + 82);
    context.stroke();
    for (const side of [-1, 1]) {
      for (let leaf = 0; leaf < 3; leaf += 1) {
        const y = center + 32 - leaf * 48;
        context.beginPath();
        context.ellipse(center + side * (18 + leaf * 8), y, 14, 30, side * -0.55, 0, Math.PI * 2);
        context.stroke();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = overlay ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}
