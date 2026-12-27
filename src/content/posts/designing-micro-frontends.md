---
title: "Designing micro-frontends for complex web applications"
description: "Learn practical patterns for building, integrating, and deploying micro‑frontends with real code and trade‑off analysis."
pubDate: 2026-12-16
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - frontend
  - architecture
  - micro-frontends
---

## Component isolation with module federation

**What it is** – Webpack’s Module Federation lets one build expose selected modules and consume remote modules at runtime. It provides true code‑level separation without requiring a separate server per team, because the host can load a remote entry directly from a CDN.

```js
// webpack.config.mjs
import { container } from "webpack";
const { ModuleFederationPlugin } = container;

export default {
  mode: "production",
  output: {
    publicPath: "auto",
    filename: "[name].[contenthash].js",
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "profile",
      filename: "remoteEntry.js",
      exposes: {
        "./UserCard": "./src/components/UserCard.jsx",
      },
      shared: {
        react: { singleton: true, requiredVersion: "^18.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.0.0" },
      },
    }),
  ],
};
```

**Trade‑off** – Federation eliminates the need for a separate npm package per micro‑frontend, which reduces version drift. The downside is a more intricate build graph and the need to coordinate shared dependencies; a duplicated React copy will trigger “Invalid hook call” errors. Using the `singleton` flag and a strict `requiredVersion` mitigates this risk.

## Runtime composition with single‑spa

**What it is** – `single-spa` registers each micro‑frontend as an independent application that mounts or unmounts based on the current URL. It works well when teams use heterogeneous frameworks (React, Vue, Angular) under a common page shell.

```js
// root-config.mjs
import { registerApplication, start } from "single-spa";

registerApplication({
  name: "profile",
  app: () => import("profile/UserCard.js"), // remote module from Module Federation
  activeWhen: ["/profile"],
});

registerApplication({
  name: "dashboard",
  app: () => import("dashboard/Overview.js"),
  activeWhen: ["/dashboard"],
});

start();
```

**Trade‑off** – `single-spa` gives runtime flexibility and lets teams ship independently, but each mount incurs a network request. If many remotes load simultaneously, latency can spike. Providing a lightweight fallback UI while the `import()` promise resolves helps keep the user experience smooth.

## Host configuration for consuming remotes

The host must declare the remote entry so that Webpack can resolve the dynamic import at runtime.

```js
// host.webpack.config.mjs
import { container } from "webpack";
const { ModuleFederationPlugin } = container;

export default {
  mode: "production",
  output: {
    publicPath: "auto",
    filename: "[name].[contenthash].js",
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "shell",
      remotes: {
        profile: "profile@https://cdn.example.com/profile/remoteEntry.js",
        dashboard: "dashboard@https://cdn.example.com/dashboard/remoteEntry.js",
      },
      shared: {
        react: { singleton: true, requiredVersion: "^18.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.0.0" },
      },
    }),
  ],
};
```

## Independent CI/CD pipelines

**What it is** – Each micro‑frontend lives in its own repository with a lightweight GitHub Actions workflow that builds, publishes the remote entry to a CDN, and tags a version.

```yaml
# .github/workflows/deploy.yml
name: Deploy micro‑frontend
on:
  push:
    branches: [main]
jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Install dependencies
        run: npm ci
      - name: Build with webpack
        run: npm run build
      - name: Upload remote entry
        uses: actions/upload-artifact@v3
        with:
          name: remote-entry
          path: dist/remoteEntry.js
```

**Trade‑off** – Isolated pipelines prevent a broken build in one micro‑frontend from blocking others, but they also create version sprawl. Enforcing a compatibility matrix for shared libraries (e.g., React 18.x) and using semantic versioning tags keeps the host from loading an incompatible remote.

## Common failure modes and mitigations

- **Chunk size limits** – Remote entries can become large, hurting first‑paint time. Apply code‑splitting inside each micro‑frontend and enable HTTP/2 or HTTP/3 on the CDN to parallelise transfers.
- **Dependency mismatches** – Different React versions cause hook errors. Always declare shared dependencies as singletons and lock the exact version in `package.json`.
- **Routing race conditions** – `single-spa` may try to mount before the remote entry resolves. Wrap the `app` loader in an async IIFE that returns a fallback component while awaiting the import.
- **Cost creep** – More independent deployments increase CDN request volume. Configure aggressive caching headers (`Cache‑Control: max‑age=31536000, immutable`) for immutable remote entries.

## Closing

Start by extracting a low‑risk widget—such as a user profile card—into its own Module Federation remote and compose it with `single-spa`. Once the integration pattern is proven, scale the approach, adding per‑team CI pipelines and tightening shared‑dependency contracts. Monitoring bundle size, enforcing singleton sharing, and leveraging CDN caching will keep the architecture performant while delivering true independent delivery.
