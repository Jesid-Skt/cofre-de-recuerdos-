import bcrypt from "bcryptjs";
import { connectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { User } from "../modules/models.js";

if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
  throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set to create the initial administrator");
}

await connectDatabase();
const email = env.ADMIN_EMAIL.toLowerCase();
const existing = await User.findOne({ email });
if (existing) {
  console.log(`Administrator ${email} already exists`);
} else {
  await User.create({
    email,
    passwordHash: await bcrypt.hash(env.ADMIN_PASSWORD, 12),
    memberships: []
  });
  console.log(`Created administrator ${email}`);
}
process.exit(0);
