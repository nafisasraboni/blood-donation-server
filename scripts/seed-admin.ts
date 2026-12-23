import { auth } from "../src/auth.js";
import { usersCollection } from "../src/db.js";
import { env } from "../src/env.js";

const email = env.adminEmail;
const password = env.adminPassword;

const existing = await usersCollection().findOne({ email });
if (existing) {
  await usersCollection().updateOne({ email }, { $set: { role: "admin", status: "active" } });
  console.log(`Admin already exists; role/status ensured for ${email}`);
} else {
  const result = await auth.api.signUpEmail({
    body: {
      email,
      password,
      name: "Admin",
      bloodGroup: "O+",
      district: "Dhaka",
      upazila: "Dhaka Sadar",
    },
  });
  const error = (result as any).error;
  if (error) {
    console.error("Failed to create admin:", error);
    process.exit(1);
  }
  await usersCollection().updateOne({ email }, { $set: { role: "admin", status: "active" } });
  console.log(`Admin created: ${email}`);
}

process.exit(0);
