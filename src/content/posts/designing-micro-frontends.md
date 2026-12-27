---
title: "Designing micro-frontends for complex web applications"
description: "Learn practical patterns for building, integrating, and deploying micro-frontends in large web applications."
pubDate: 2026-12-14
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - frontend
  - architecture
  - micro-frontends
---

A monolithic UI that swells to hundreds of kilobytes, a tangled Webpack config, and a deployment pipeline that blocks every change is a recipe for slow iteration. Micro‑frontends let teams ship features independently, but they also raise questions about composition, versioning, and runtime loading. The following guide shows a production‑ready way to build a micro‑frontend ecosystem with React, Webpack 5 Module Federation, and single‑spa.

## Component boundaries – isolate by domain

Each business domain (checkout, search, profile, …) should be a separate npm package that exports **exactly one** public React component. The package’s entry point must be a plain ES module so the host can import it without pulling internal utilities.

```ts
// packages/checkout/src/index.ts
import React from 'react';

export const CheckoutApp = () => (
  <h2>Checkout – version {process.env.VERSION}</h2>
);
```

The package is built with Module Federation. The `exposes` field maps a logical name (`./App`) to the component file, and shared libraries are declared as singletons to guarantee a single runtime copy.

```ts
// packages/checkout/webpack.config.mjs
import { defineConfig } from "webpack";
import { ModuleFederationPlugin } from "webpack/lib/container/ModuleFederationPlugin";
import path from "path";

export default defineConfig({
  mode: "production",
  entry: "./src/index.ts",
  output: {
    path: path.resolve("dist"),
    filename: "[name].js",
    publicPath: "auto",
    clean: true,
  },
  resolve: { extensions: [".ts", ".tsx", ".js"] },
  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        loader: "ts-loader",
        options: { transpileOnly: true },
      },
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "checkout",
      filename: "remoteEntry.js",
      exposes: { "./App": "./src/index.ts" },
      shared: {
        react: { singleton: true, requiredVersion: "^18.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.0.0" },
      },
    }),
  ],
});
```

**Trade‑off** – Clear ownership and independent version bumps, but every remote must respect the singleton contract; otherwise bundle size balloons and hook errors appear.

## Runtime integration – single‑spa orchestration

The host (or “root‑config”) registers each remote with `single‑spa`. Because the remote is loaded via Module Federation, we must initialise the shared scope before pulling the exposed component.

```ts
// src/root-config.ts
import { registerApplication, start } from 'single-spa';
import singleSpaReact from 'single-spa-react';
import React from 'react';

async function loadRemoteComponent(scope: string, module: string) {
  // Initialise sharing with the host’s scope
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (window as any).__webpack_init_sharing__('default');

  // Load the remote container
  const container = await import(`${scope}/remoteEntry.js`);

  // Initialise the container’s own share scope
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await container.init((window as any).__webpack_share_scopes__.default);

  const factory = await container.get(module);
  return factory();
}

(async () => {
  const { CheckoutApp } = await loadRemoteComponent('checkout', './App');

  const lifecycles = singleSpaReact({
    React,
    rootComponent: CheckoutApp,
    errorBoundary: (err, info, props) => <div>Something went wrong</div>,
  });

  registerApplication({
    name: 'checkout',
    app: () => Promise.resolve(lifecycles),
    activeWhen: ['/checkout'],
  });

  start();
})();
```

**Trade‑off** – Lazy loading keeps the initial payload tiny, but the first navigation incurs a network round‑trip and a brief spinner. A reliable CDN and graceful fallback UI are essential.

## Independent deployment – CI per team

Each micro‑frontend lives in its own repository with a GitHub Actions workflow that builds the bundle and publishes `remoteEntry.js` to a static CDN (e.g., S3). The host reads a JSON manifest at runtime, allowing the URL to be swapped without a new host deploy.

```yaml
# .github/workflows/deploy.yml
name: Deploy checkout
on:
  push:
    branches: [main]
jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: "20"
```
