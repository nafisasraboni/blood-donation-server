import "dotenv/config";
import { auth } from "../src/auth.js";
import { usersCollection } from "../src/db.js";
import { env } from "../src/env.js";

const email = env.adminEmail.trim().toLowerCase();
const password = env.adminPassword;

try {
  const existing = await usersCollection().findOne({ email });
  if (!existing) {
    await auth.api.signUpEmail({
      body: {
        email,
        password,
        name: "LifeDrop Admin",
        avatar: "",
        bloodGroup: "O+",
        district: "Dhaka",
        upazila: "Savar",
      },
    });
  }

  await usersCollection().updateOne(
    { email },
    {
      $set: {
        role: "admin",
        status: "active",
        emailVerified: true,
        updatedAt: new Date(),
      },
    }
  );

  console.log(existing ? `Admin role/status ensured for ${email}` : `Admin created: ${email}`);
} catch (error) {
  console.error("Failed to seed admin:", error instanceof Error ? error.message : error);
  process.exit(1);
}

process.exit(0);
