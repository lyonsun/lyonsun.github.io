---
title: "Designing micro-frontends for complex web applications"
description: "Practical strategies guide engineers through componentization, integration, and deployment of micro‑frontends."
pubDate: 2026-12-30
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - frontend
  - architecture
  - micro-frontends
---

Designing micro‑frontends for complex web applications

## Opening hook

A monolithic UI quickly becomes a tangled web of feature flags, long build times, and merge conflicts. Splitting the UI into independently owned fragments restores team autonomy, but without a concrete blueprint the effort stalls. The following patterns show how to break a large app into composable micro‑frontends while keeping runtime performance predictable.

## Module federation – share components at build time

**What it is**: Webpack’s Module Federation lets one build expose modules that other builds can consume at runtime, avoiding a separate package registry.

**When to use it**: Teams already on Webpack that need zero‑runtime overhead for shared UI pieces.

```ts
// host-app/webpack.config.mjs
import { defineConfig } from "webpack";
import { ModuleFederationPlugin } from "webpack/container/ModuleFederationPlugin";

export default defineConfig({
  mode: "production",
  target: "web",
  experiments: { outputModule: true },
  output: {
    publicPath: "auto",
    library: { type: "module" },
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "host",
      remotes: {
        dashboard: "dashboard@http://localhost:3001/remoteEntry.js",
      },
      shared: {
        react: { singleton: true, requiredVersion: "^18.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.0.0" },
      },
    }),
  ],
});
```

```tsx
// host-app/src/App.tsx
import React, { Suspense, lazy } from "react";

const Dashboard = lazy(() => import("dashboard/Dashboard"));

export default function App() {
  return (
    <Suspense fallback={<div>loading…</div>}>
      <Dashboard />
    </Suspense>
  );
}
```

**Trade‑off**: You gain instant component sharing without version bumps, but the host now depends on the remote server being reachable and on compatible React versions. Misaligned peer dependencies can cause duplicate React copies, inflating bundle size.

## Runtime orchestration with single‑spa – glue fragments together

**What it is**: `single-spa` is a lightweight orchestrator that mounts and unmounts micro‑frontends based on the URL or custom events.

**When to use it**: When multiple frameworks (React, Vue, Angular) must coexist, or when each fragment lives in its own repository.

```ts
// root-config/src/index.ts
import { registerApplication, start } from "single-spa";

registerApplication({
  name: "@team/dashboard",
  app: () => System.import("http://localhost:3001/dashboard.js"),
  activeWhen: ["/dashboard"],
});

registerApplication({
  name: "@team/profile",
  app: () => System.import("http://localhost:3002/profile.js"),
  activeWhen: ["/profile"],
});

start();
```

**Trade‑off**: The orchestrator adds a small runtime (~5 KB) and introduces a global lifecycle contract that every fragment must obey. Debugging across framework boundaries can be harder, and shared state must be managed explicitly (e.g., via a global event bus or a lightweight store).

## Independent CI/CD pipelines – deploy fragments in isolation

**What it is**: Each micro‑frontend lives in its own repo with a Vite build that outputs a self‑contained ES module bundle.

**When to use it**: When you want true independent releases without coordinating version bumps across teams.

```ts
// dashboard/vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    lib: {
      entry: "src/main.tsx",
      name: "Dashboard",
      formats: ["es"],
      fileName: () => "dashboard.js",
    },
    rollupOptions: {
      external: ["react", "react-dom"],
      output: {
        globals: { react: "React", "react-dom": "ReactDOM" },
      },
    },
  },
});
```

```bash
# CI step
npm ci && npm run build && npx vercel deploy --prod --confirm
```

**Trade‑off**: Full independence reduces coordination overhead, but you now need a reliable CDN or edge cache to serve bundles quickly. Cache‑invalidation and versioning of shared utilities become separate concerns.

## When it breaks

- **Version drift** – mismatched React peers trigger “Invalid hook call” errors. Pin shared libraries to exact versions or enforce `singleton: true`.
- **Network latency** – failure to fetch `remoteEntry.js` stalls the host; provide a fallback UI or graceful degradation.
- **Bundle duplication** – utilities duplicated across fragments increase payload size; audit shared chunks with Webpack’s `splitChunks` or Vite’s manual chunking.
- **Non‑deterministic loading** – race conditions when two fragments import the same module at slightly different times can create duplicate instances. Use an import‑map in the root HTML to force a single source.

## Closing

Start by extracting a low‑risk widget with Module Federation, register it in a single‑spa root config, and ship it through an independent CI/CD pipeline. Add additional patterns only when the business need justifies the added complexity. This incremental approach gives you the autonomy of micro‑frontends without sacrificing stability.
