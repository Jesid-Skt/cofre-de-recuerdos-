import { existsSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export function resolveFfmpegBinary(): string | null {
  const envPath = process.env.FFMPEG_PATH?.trim();
  if (envPath && existsSync(envPath)) {
    return envPath;
  }

  try {
    const staticPath = require("ffmpeg-static") as unknown;
    if (typeof staticPath === "string" && staticPath.length > 0 && existsSync(staticPath)) {
      return staticPath;
    }
  } catch {
    // Fallback al ejecutable del sistema si no resuelve
  }

  return "ffmpeg";
}
