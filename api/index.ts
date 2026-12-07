import { createExpressMiddleware } from "@trpc/server/adapters/express";
import express, { type ErrorRequestHandler } from "express";
import type { AppRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";

// Vercel's standalone TypeScript runtime does not resolve tsconfig path aliases.
// vercel.json bundles the unchanged backend modules, resolving @shared imports.
// The variable import plus includeFiles avoids tracing the original TS modules.
const backendDirectory = "../dist/vercel/";
function loadBackend<T>(modulePath: string): Promise<T> {
  return import(backendDirectory + modulePath) as Promise<T>;
}

export function createVercelApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  // Mathematics requests are small; platform upload limits still apply.
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));

  const authConfigured = [
    "VITE_APP_ID",
    "JWT_SECRET",
    "OAUTH_SERVER_URL",
    "DATABASE_URL",
  ].every(key => Boolean(process.env[key]?.trim()));
  const storageConfigured = [
    "BUILT_IN_FORGE_API_URL",
    "BUILT_IN_FORGE_API_KEY",
  ].every(key => Boolean(process.env[key]?.trim()));

  async function initializeBackend() {
    const backend = express();
    const { appRouter } = await loadBackend<{ appRouter: AppRouter }>(
      "routers.js"
    );
    let createContext = ({
      req,
      res,
    }: Parameters<
      typeof import("../server/_core/context").createContext
    >[0]): Promise<TrpcContext> => Promise.resolve({ req, res, user: null });

    if (authConfigured) {
      const context =
        await loadBackend<typeof import("../server/_core/context")>(
          "_core/context.js"
        );
      const oauth =
        await loadBackend<typeof import("../server/_core/oauth")>(
          "_core/oauth.js"
        );
      createContext = context.createContext;
      oauth.registerOAuthRoutes(backend);
    }
    if (storageConfigured) {
      const storage = await loadBackend<
        typeof import("../server/_core/storageProxy")
      >("_core/storageProxy.js");
      storage.registerStorageProxy(backend);
    }
    backend.use(
      "/api/trpc",
      createExpressMiddleware({ router: appRouter, createContext })
    );
    backend.use((_req, res) => {
      res.status(404).json({ error: "NOT_FOUND" });
    });
    return backend;
  }

  // A single initialization promise is shared by concurrent cold-start requests.
  // No listener, Vite bridge, dotenv loader, or SPA fallback belongs in this entry.
  let backend: ReturnType<typeof initializeBackend> | undefined;
  app.use((req, res, next) => {
    backend ??= initializeBackend();
    void backend.then(handler => handler(req, res, next)).catch(next);
  });
  const handleError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status =
      error?.type === "entity.too.large"
        ? 413
        : error?.type === "entity.parse.failed"
          ? 400
          : 500;
    res.status(status).json({
      error:
        status === 400
          ? "INVALID_JSON"
          : status === 413
            ? "PAYLOAD_TOO_LARGE"
            : "INTERNAL_SERVER_ERROR",
    });
  };
  app.use(handleError);
  return app;
}

export default createVercelApp();
