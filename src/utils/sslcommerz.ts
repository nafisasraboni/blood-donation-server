import { env } from "../env.js";

const gatewayUrl = () =>
  env.sslcommerzSandbox
    ? "https://sandbox.sslcommerz.com/gwprocess/v4/api.php"
    : "https://securepay.sslcommerz.com/gwprocess/v4/api.php";

const validationUrl = () =>
  env.sslcommerzSandbox
    ? "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php";

function assertConfigured() {
  if (!env.sslcommerzStoreId || !env.sslcommerzStorePassword) {
    throw new Error("SSLCommerz credentials are not configured");
  }
}

async function parseJsonResponse(response: Response, label: string) {
  const raw = await response.text();
  try {
    return JSON.parse(raw) as Record<string, any>;
  } catch {
    throw new Error(`${label} returned an unexpected response (HTTP ${response.status})`);
  }
}

export async function initiateSslcommerz(params: Record<string, string>) {
  assertConfigured();
  const body = new URLSearchParams({
    store_id: env.sslcommerzStoreId,
    store_passwd: env.sslcommerzStorePassword,
    ...params,
  });
  const response = await fetch(gatewayUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  return parseJsonResponse(response, "Payment gateway");
}

export async function validateSslcommerz(valId: string) {
  assertConfigured();
  const url = new URL(validationUrl());
  url.searchParams.set("val_id", valId);
  url.searchParams.set("store_id", env.sslcommerzStoreId);
  url.searchParams.set("store_passwd", env.sslcommerzStorePassword);
  url.searchParams.set("format", "json");
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  return parseJsonResponse(response, "Payment validator");
}
