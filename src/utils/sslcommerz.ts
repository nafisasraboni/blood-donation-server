import { env } from "../env.js";

const gatewayUrl = () =>
  env.sslcommerzSandbox
    ? "https://sandbox.sslcommerz.com/gwprocess/v4/api.php"
    : "https://securepay.sslcommerz.com/gwprocess/v4/api.php";

const validationUrl = () =>
  env.sslcommerzSandbox
    ? "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php";

export async function initiateSslcommerz(params: Record<string, string>) {
  const body = new URLSearchParams({
    store_id: env.sslcommerzStoreId,
    store_passwd: env.sslcommerzStorePassword,
    ...params,
  });
  const res = await fetch(gatewayUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  return (await res.json()) as any;
}

export async function validateSslcommerz(valId: string) {
  const url = new URL(validationUrl());
  url.searchParams.set("val_id", valId);
  url.searchParams.set("store_id", env.sslcommerzStoreId);
  url.searchParams.set("store_passwd", env.sslcommerzStorePassword);
  const res = await fetch(url.toString());
  return (await res.json()) as any;
}
