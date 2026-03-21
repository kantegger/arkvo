import { build } from "esbuild";
import { cpSync, rmSync } from "fs";
import { resolve } from "path";

await build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outdir: "dist",
  sourcemap: true,
  external: [
    "electron",
    "electron-store",
    "embedded-postgres",
    "better-sqlite3",
    "pg-native",
    "lightningcss",
    "vite",
    "esbuild",
    "@swc/*",
    "fsevents",
    "pg-cloudflare",
    // pino uses worker_threads to load transports dynamically — must stay external
    "pino",
    "pino-pretty",
    "pino-http",
    "pino-abstract-transport",
    "sonic-boom",
    "thread-stream",
  ],
  loader: { ".node": "empty" },
  banner: {
    js: [
      // Only provide `require` — needed by esbuild's __require helper for dynamic CJS requires.
      // Do NOT add __dirname/__filename shims: they conflict with bundled packages (e.g. open@11).
      // import.meta.dirname/url are available natively in Node.js 22 (Electron 35).
      `import { createRequire as __cr } from 'module';`,
      `var require = __cr(import.meta.url);`,
      // Prevent @arkvo/server's top-level auto-start side effect from firing
      // when bundled into the desktop entry point (double-start race condition).
      `process.env.ARKVO_EMBEDDED = "1";`,
    ].join("\n"),
  },
});

// Preload must be CommonJS to work reliably across Electron versions.
await build({
  entryPoints: ["src/preload.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  external: ["electron"],
});

// Copy DB migrations next to the bundle so that
// `new URL("./migrations", import.meta.url)` resolves correctly.
rmSync(resolve("dist/migrations"), { recursive: true, force: true });
cpSync(
  resolve("../packages/db/dist/migrations"),
  resolve("dist/migrations"),
  { recursive: true },
);

console.log("Desktop build complete");
