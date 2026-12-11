import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

globalThis.crypto ??= webcrypto;

const { default: worker } = await import("../src/index.js");

const DB = {
  prepare() {
    return {
      bind() { return this; },
      async first() { return null; },
      async run() { return {}; }
    };
  }
};

async function call(path, method="GET", body) {
  const request = new Request("https://oldtendo.test" + path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : body
  });
  return worker.fetch(request, { DB }, {});
}

test("unknown API endpoint returns 404 JSON", async () => {
  const response = await call("/api/no-such-endpoint");
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("registration rejects methods other than POST", async () => {
  const response = await call("/api/auth/register");
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "POST");
});

test("registration rejects JSON null instead of throwing", async () => {
  const response = await call("/api/auth/register", "POST", "null");
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_json" });
});

test("API rejects request bodies larger than 8 KiB", async () => {
  const body = JSON.stringify({ username: "test", password: "x".repeat(9000) });
  const response = await call("/api/auth/register", "POST", body);
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: "body_too_large" });
});

test("session endpoint returns an unauthenticated state without a cookie", async () => {
  const response = await call("/api/auth/me");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { user: null });
  assert.equal(response.headers.get("cache-control"), "no-store");
});
