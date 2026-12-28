---
title: "Designing micro-frontends for complex web applications"
description: "Learn practical patterns for building, integrating, and deploying micro‑frontends in complex web applications."
pubDate: 2026-12-28
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - frontend
  - architecture
  - micro-frontends
---

A monolithic UI that grew to a 200 KB bundle caused noticeable lag on low‑end devices. Splitting the UI into independently owned pieces removed the performance bottleneck, but the team soon ran into integration friction. The three patterns below show how to compose, ship, and evolve micro‑frontends while keeping the browser from turning into a patchwork of hacks.

## Module federation for component isolation

**What it is** – Webpack’s Module Federation lets a remote application expose any module (React component, utility, or style) that a host can load at runtime. It shines when teams own distinct business domains and need to share UI without a shared repository.

```ts
// remote-app/webpack.config.mjs
import { defineConfig } from "webpack";
import { ModuleFederationPlugin } from "webpack";

export default defineConfig({
  name: "remote",
  mode: "production",
  entry: "./src/index.ts",
  output: {
    filename: "remoteEntry.js",
    publicPath: "auto",
    library: { type: "module" },
  },
  experiments: { outputModule: true },
  plugins: [
    new ModuleFederationPlugin({
      name: "remote",
      filename: "remoteEntry.js",
      exposes: { "./Header": "./src/components/Header.tsx" },
      shared: {
        react: { singleton: true, requiredVersion: "^18.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.0.0" },
      },
    }),
  ],
});
```

```ts
// host-app/src/App.tsx
import React from 'react';
import { createRoot } from 'react-dom/client';

// Minimal stubs for the globals that webpack injects at runtime.
// In a real build these are provided by the webpack bootstrap script.
const __webpack_init_sharing__ = async (scope: string) => {
  // No‑op placeholder – the real implementation registers shared modules.
};
const __webpack_share_scopes__: { default: Record<string, unknown> } = {
  default: {},
};

(async () => {
  // Initialise the shared‑module scope before loading any remote.
  await __webpack_init_sharing__('default');

  // Load the remote container as an ES module.
  const container = await import(
    'https://cdn.example.com/remote/remoteEntry.js'
  );

  // Initialise the container with the host’s share scope.
  await container.init(__webpack_share_scopes__.default);

  // Resolve the exposed component.
  const HeaderFactory = await container.get('./Header');
  const { default: Header } = await HeaderFactory();

  const App = () => (
    <div>
      <Header />
      <p>Host content continues here.</p>
    </div>
  );

  const root = createRoot(document.getElementById('root')!);
  root.render(<App />);
})();
```

**Trade‑off** – Federation removes duplicate bundles and enables true runtime versioning, but it introduces a contract (exposed module names) and requires careful shared‑dependency management to avoid loading multiple React instances.

## Single‑spa for runtime orchestration

**What it is** – `single-spa` registers each micro‑frontend as a lifecycle module (`bootstrap`, `mount`, `unmount`). It activates the appropriate app based on the URL, letting you compose SPAs without a monolithic router.

```ts
// root-config/src/index.ts
import { registerApplication, start } from "single-spa";

registerApplication({
  name: "dashboard",
  app: async () => {
    const remote =
      await import("https://cdn.example.com/dashboard/remoteEntry.js");
    // The remote must export a single‑spa root config.
    return remote.dashboardRoot;
  },
  activeWhen: ["/dashboard"],
});

registerApplication({
  name: "profile",
  app: async () => {
    const remote =
      await import("https://cdn.example.com/profile/remoteEntry.js");
    return remote.profileRoot;
  },
  activeWhen: ["/profile"],
});

start();
```

**Trade‑off** – `single-spa` gives granular loading and independent lifecycles, but the global event bus can become a hidden coupling point. Defining explicit TypeScript interfaces for shared events (e.g., `interface GlobalEvent { type: string; payload: unknown }`) mitigates this risk.

## Independent CI/CD pipelines with Vite builds

**What it is** – Each micro‑frontend is built as an ES‑module library with Vite. The host consumes the library from a private npm registry, allowing teams to publish updates without touching the host repo.

```bash
# micro‑frontend repo
npm run build   # runs `vite build --config vite.config.ts`
npm publish --registry https://npm.mycompany.com
```

```ts
// host-app/src/main.ts
import { initProfile } from "@myorg/profile";

(async () => {
  await initProfile("#profile-root");
})();
```

```ts
// profile/vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    lib: {
      entry: "src/index.ts",
      name: "Profile",
      fileName: "profile",
      formats: ["es"],
    },
    rollupOptions: {
      external: ["react", "react-dom"],
    },
  },
});
```

**Trade‑off** – Publishing isolates versioning and enables rollbacks, yet it creates a latency window between a new package version and the host’s next deployment unless you combine it with runtime loading (as shown in the Module Federation section).

## When it breaks

- **Version skew** – Different React versions across remotes trigger “Invalid hook call” errors. Pin shared libraries to a single version and mark them `singleton: true` in the federation config.
- **Network spikes** – Loading many `remoteEntry.js` files in parallel can exceed the browser’s connection limit. Use HTTP/2, preload critical remotes, and batch low‑traffic ones.
- **Cache fragmentation** – Each micro‑frontend may cause its own CDN cache miss, raising bandwidth costs. Consolidate static assets or enable a shared edge cache.
- **Non‑deterministic URLs** – Hard‑coding remote URLs makes dev and prod behave differently. Store URLs in environment variables or fetch them from a manifest service.

## Closing

Start by extracting a low‑risk widget into its own federation module and register it with `single-spa`. Once the pattern proves stable, add CI pipelines and additional domains. Keep the integration surface small, and let complexity grow only when a concrete business need demands it
