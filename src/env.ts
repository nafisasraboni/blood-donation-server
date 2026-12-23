import "dotenv/config";

const required = ["MONGODB_URI", "BETTER_AUTH_SECRET", "SSLCOMMERZ_STORE_ID", "SSLCOMMERZ_STORE_PASSWORD", "DEEPSEEK_API_KEY"];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

export const env = {
  port: Number(process.env.PORT || 5000),
  mongodbUri: process.env.MONGODB_URI as string,
  betterAuthSecret: process.env.BETTER_AUTH_SECRET as string,
  serverBaseUrl: process.env.SERVER_BASE_URL || "http://localhost:5000",
  corsOrigin: (process.env.CORS_ORIGIN || "http://localhost:3000").split(",").map((s) => s.trim()),
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",
  sslcommerzStoreId: process.env.SSLCOMMERZ_STORE_ID as string,
  sslcommerzStorePassword: process.env.SSLCOMMERZ_STORE_PASSWORD as string,
  sslcommerzSandbox: process.env.SSLCOMMERZ_IS_SANDBOX !== "false",
  deepseekApiKey: process.env.DEEPSEEK_API_KEY as string,
  adminEmail: process.env.ADMIN_EMAIL || "admin@blooddonation.dev",
  adminPassword: process.env.ADMIN_PASSWORD || "Admin@2026",
};
