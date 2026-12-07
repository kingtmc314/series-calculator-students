import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import superjson from "superjson";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createVercelApp } from "../api/index";
import type { AppRouter } from "./routers";

const root = fileURLToPath(new URL("../", import.meta.url));
const config = JSON.parse(
  readFileSync(new URL("../vercel.json", import.meta.url), "utf8")
);
type Inputs = inferRouterInputs<AppRouter>["series"];
type Outputs = inferRouterOutputs<AppRouter>["series"];
const optionalEnv = [
  "VITE_APP_ID",
  "JWT_SECRET",
  "OAUTH_SERVER_URL",
  "DATABASE_URL",
  "BUILT_IN_FORGE_API_URL",
  "BUILT_IN_FORGE_API_KEY",
  "OWNER_OPEN_ID",
];
const savedEnv = new Map(optionalEnv.map(key => [key, process.env[key]]));
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  // Exercise the same alias-resolving bundle used by the Vercel build, not a
  // Vitest mock or appRouter.createCaller. Vite itself is tested by the build.
  const bundleCommand = config.buildCommand.split(" && ")[1] as string;
  execFileSync("sh", ["-c", bundleCommand], { cwd: root, stdio: "pipe" });
  for (const key of optionalEnv) delete process.env[key];
  server = createServer(createVercelApp());
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 30_000);

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close(error => (error ? reject(error) : resolve()));
      server.closeAllConnections();
    });
  }
  savedEnv.forEach((value, key) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  });
});

async function mutation<Name extends keyof Inputs>(
  name: Name,
  input: Inputs[Name]
): Promise<Outputs[Name]> {
  const response = await fetch(`${baseUrl}/api/trpc/series.${name}?batch=1`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ 0: superjson.serialize(input) }),
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  expect(body).toHaveLength(1);
  expect(body[0].error).toBeUndefined();
  return superjson.deserialize(body[0].result.data);
}

describe("Vercel bundled API over real HTTP without Manus secrets", () => {
  it("computes the exact r² formula with the frontend's batch/SuperJSON transport", async () => {
    const result = await mutation("compute", {
      lower: "1",
      upper: "n",
      term: "r^2",
      lang: "en",
    });
    expect(result).toMatchObject({
      isValid: true,
      verification: "deterministic",
      simplifiedLatex: "\\frac{n(n+1)(2n+1)}{6}",
      sampleExactLatex: ["1", "5", "14", "30", "55", "140", "385", "819"],
    });
    expect(result.errorMsg).toBeUndefined();
  });

  it.each(["en", "zh"])("serves verified induction in %s", async lang => {
    const proof = await mutation("induction", {
      lower: "1",
      upper: "n",
      term: "r^2",
      closedForm: "\\frac{n(n+1)(2n+1)}{6}",
      lang,
    });
    expect(proof.baseCaseVerified).toBe(true);
    expect(proof.baseCaseLHSLatex).toMatch(/=1$/);
    expect(proof.baseCaseRHSLatex).toMatch(/=1$/);
    expect(proof.baseCaseLHSLatex).toContain(lang === "zh" ? "當" : "When");
    expect(proof.errorMsg).toBeUndefined();
    expect(proof.inductiveStepWorkingLines).toHaveLength(1);
    expect(proof.inductiveStepWorkingLines[0]).toContain("\\begin{aligned}");
  });

  it("evaluates the actual moving-bound G(5) block as exactly 330", async () => {
    const computed = await mutation("compute", {
      lower: "n+1",
      upper: "2n",
      term: "r^2",
      lang: "zh",
    });
    expect(computed.isValid).toBe(true);
    const result = await mutation("evaluate", {
      lower: 6,
      upper: 10,
      term: "r^2",
      part1Term: "r^2",
      part1Lower: "n+1",
      part1Upper: "2n",
      simplifiedLatex: computed.simplifiedLatex,
      lang: "zh",
    });
    expect(result).toMatchObject({
      supported: true,
      exactLatex: "330",
      decimalValue: 330,
      usedClosedForm: true,
      method: "direct_substitution",
      decomposition: [{ n: 5, coefficient: 1, lower: 6, upper: 10 }],
    });
    const working = result.stepsLatex.join(" ");
    expect(working).toContain("G(5)");
    expect(working).toContain("5\\cdot 11\\cdot 36");
    expect(working).toContain("1980");
  });

  it("preserves an integer beyond Number.MAX_SAFE_INTEGER through JSON", async () => {
    const result = await mutation("evaluate", {
      lower: 0,
      upper: 53,
      term: "2^r",
    });
    expect(result.supported).toBe(true);
    expect(result.exactLatex).toBe("18014398509481983");
  });

  it("returns the existing explicit unsupported-range result, not HTML or invented working", async () => {
    const result = await mutation("evaluate", {
      lower: 1,
      upper: 1,
      term: "r",
      simplifiedLatex: "\\frac{n(3n+1)}{2}",
      part1Lower: "n+1",
      part1Upper: "2n",
    });
    expect(result).toMatchObject({
      supported: false,
      errorMsg: "unsupported_range",
      exactLatex: "",
      decimalValue: null,
      stepsLatex: [],
    });
  });

  it("fails closed for an unsupported AI family without provider credentials", async () => {
    const result = await mutation("compute", {
      lower: "1",
      upper: "n",
      term: "r^7",
    });
    expect(result).toMatchObject({
      isValid: false,
      errorMsg: "computation_failed",
      simplifiedLatex: "",
    });
  });

  it("handles a multi-procedure batch and an unauthenticated query", async () => {
    const input = { lower: 1, upper: 4, term: "r" };
    const response = await fetch(
      `${baseUrl}/api/trpc/series.evaluate,series.evaluate?batch=1`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          0: superjson.serialize(input),
          1: superjson.serialize(input),
        }),
      }
    );
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toHaveLength(2);
    for (const item of data) {
      expect(superjson.deserialize(item.result.data)).toMatchObject({
        exactLatex: "10",
        supported: true,
      });
    }
    const auth = await fetch(`${baseUrl}/api/trpc/auth.me`);
    expect(auth.status).toBe(200);
    expect(superjson.deserialize((await auth.json()).result.data)).toBeNull();
  });

  it.each([
    "/api",
    "/api/unknown",
    "/api/index",
    "/api/oauth/callback",
    "/manus-storage/file.png",
  ])("returns JSON 404 for unavailable or unknown endpoint %s", async path => {
    const response = await fetch(baseUrl + path);
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ error: "NOT_FOUND" });
  });

  it("returns tRPC JSON 404 for an unknown procedure", async () => {
    const response = await fetch(`${baseUrl}/api/trpc/unknown`);
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
    const body = await response.json();
    expect(body.error.json.data.code).toBe("NOT_FOUND");
  });

  it("returns JSON 400 for malformed JSON rather than an Express HTML error page", async () => {
    const response = await fetch(`${baseUrl}/api/trpc/series.compute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "INVALID_JSON" });
  });
});

describe("Vercel configuration regressions", () => {
  it("builds Vite plus the unchanged backend instead of deploying only static files", () => {
    expect(config.framework).toBeNull();
    expect(config.outputDirectory).toBe("dist/public");
    expect(config.buildCommand).toContain("pnpm vite build && pnpm esbuild");
    expect(config.buildCommand.length).toBeLessThanOrEqual(256);
    expect(config.buildCommand).toContain("--target=node22");
    expect(config.buildCommand).not.toContain("server/_core/index.ts");
    expect(config.functions["api/index.ts"].includeFiles).toBe(
      "dist/vercel/**"
    );
    expect(config.functions["api/index.ts"].runtime).toBeUndefined();
    expect(config.builds).toBeUndefined();
    expect(config.env).toBeUndefined();
  });

  it("routes every API and optional storage path to the function before the SPA", () => {
    expect(config.rewrites.slice(0, 2)).toEqual([
      { source: "/api/:path*", destination: "/api/index" },
      { source: "/manus-storage/:path*", destination: "/api/index" },
    ]);
    const spa = config.rewrites[2];
    expect(spa.destination).toBe("/index.html");
    expect(spa.source.startsWith("/:path(")).toBe(true);
    const regex = new RegExp(`^/${spa.source.slice("/:path(".length, -1)}$`);
    for (const path of [
      "/api",
      "/api/",
      "/api/trpc/series.compute",
      "/api/unknown",
      "/manus-storage/a.png",
    ])
      expect(regex.test(path), path).toBe(false);
    for (const path of ["/", "/404", "/students/deep/link", "/apiary"])
      expect(regex.test(path), path).toBe(true);
  });

  it("keeps server startup, Vite, unresolved aliases, and SDK imports out of the public router bundle", () => {
    const bundled = readdirSync(`${root}dist/vercel`)
      .filter(name => name.endsWith(".js"))
      .map(name => readFileSync(`${root}dist/vercel/${name}`, "utf8"))
      .join("\n");
    expect(bundled).not.toMatch(/(?:from|import\()\s*["']@shared\//);
    expect(bundled).not.toContain("setupVite");
    expect(bundled).not.toContain("startServer");
    expect(bundled).not.toMatch(/\.listen\(/);
    const publicRouter = readFileSync(`${root}dist/vercel/routers.js`, "utf8");
    expect(publicRouter).not.toContain("SDKServer");
    const adapter = readFileSync(`${root}api/index.ts`, "utf8");
    expect(adapter).not.toMatch(
      /\.listen\(|express\.static|dotenv\/config|setupVite/
    );
  });
});
