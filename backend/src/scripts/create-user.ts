import bcrypt from "bcryptjs";
import { z } from "zod";
import { connectDatabase } from "../config/database.js";
import { User } from "../modules/models.js";

const credentials = z.object({
  NEW_USER_EMAIL: z.string().email(),
  NEW_USER_PASSWORD: z.string().min(12)
}).parse(process.env);

await connectDatabase();
const email = credentials.NEW_USER_EMAIL.toLowerCase();
if (await User.exists({ email })) {
  throw new Error(`An account already exists for ${email}`);
}
await User.create({
  email,
  passwordHash: await bcrypt.hash(credentials.NEW_USER_PASSWORD, 12),
  memberships: []
});
console.log(`Created account ${email}`);
process.exit(0);
