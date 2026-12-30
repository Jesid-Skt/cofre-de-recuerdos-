import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({
  path: fileURLToPath(new URL("../../../.env", import.meta.url)),
  override: true
});

const optionalValue = z.preprocess(
  value => (value === "" ? undefined : value),
  z.string().optional()
);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  MONGODB_DB_NAME: optionalValue,
  JWT_SECRET: z.string().min(32, "JWT_SECRET must contain at least 32 characters"),
  FRONTEND_ORIGIN: z.string().url(),
  ADMIN_EMAIL: z.preprocess(value => (value === "" ? undefined : value), z.string().email().optional()),
  ADMIN_PASSWORD: z.preprocess(value => (value === "" ? undefined : value), z.string().min(12).optional()),
  CLOUDINARY_CLOUD_NAME: optionalValue,
  CLOUDINARY_API_KEY: optionalValue,
  CLOUDINARY_API_SECRET: optionalValue
}).superRefine((env, ctx) => {
  const cloudinaryValues = [
    env.CLOUDINARY_CLOUD_NAME,
    env.CLOUDINARY_API_KEY,
    env.CLOUDINARY_API_SECRET
  ];
  if (cloudinaryValues.some(Boolean) && !cloudinaryValues.every(Boolean)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Configure all three Cloudinary variables or leave all three empty"
    });
  }
});

export const env = schema.parse(process.env);
export const cloudinaryConfigured = Boolean(
  env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
);
