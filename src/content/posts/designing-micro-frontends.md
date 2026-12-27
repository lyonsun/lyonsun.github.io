---
title: "Designing micro-frontends for complex web applications"
description: "Learn practical patterns for building, integrating, and deploying micro-frontends in large web apps."
pubDate: 2026-12-18
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - frontend
  - architecture
  - micro-frontends
---

## Designing micro‑frontends for complex web applications

A monolithic UI team often hits long build times, merge conflicts, and deployment bottlenecks when a single repository owns the entire dashboard. Splitting the UI into independently owned micro‑frontends removes those constraints, but only if the boundaries, contracts, and deployment pipelines are deliberately engineered.

### Component boundaries and shared contracts

**What it is** – A minimal, versioned contract (TypeScript interface, JSON schema, or PropTypes) that every micro‑frontend must satisfy. The contract lives in a private npm scope so that each team imports the exact same type definitions, guaranteeing compile‑time compatibility and preventing runtime mismatches.

**Code** – A shared contract published as `@myorg/ui-contracts`.

```ts
// packages/ui-contracts/src/dashboard.ts
export interface DashboardWidgetProps {
  title: string;
  dataUrl: string;
}
```

```ts
// packages/widget-a/src/index.tsx
import type { DashboardWidgetProps } from '@myorg/ui-contracts/dashboard';
import React from 'react';

export const WidgetA: React.FC<DashboardWidgetProps> = ({ title, dataUrl }) => (
  <section>
    <h2>{title}</h2>
    {/* In a real widget you would fetch dataUrl here */}
  </section>
);
```

**Trade‑off** – Publishing a contract adds a small coordination step (npm publish and version bump) but yields strong type safety across repo boundaries and dramatically reduces integration bugs.

### Runtime integration with single‑spa

**What it is** – `single-spa` treats each micro‑frontend as a parcel that can be mounted, unmounted, or lazy‑loaded based on the URL. This lets teams keep independent build pipelines while the user experiences a single‑page application.

**Code** – Root configuration that registers a React micro‑frontend.

```ts
// root/src/root-config.ts
import { registerApplication, start } from "single-spa";

registerApplication({
  name: "@myorg/widget-a",
  app: () => import("@myorg/widget-a"),
  activeWhen: ["/dashboard"],
});

start();
```

Each micro‑frontend exports the three lifecycle functions expected by `single-spa`.

```ts
// widget-a/src/single-spa.ts
import React from 'react';
import { createRoot } from 'react-dom/client';
import { WidgetA } from './index';
import type { DashboardWidgetProps } from '@myorg/ui-contracts/dashboard';

export async function bootstrap() {
  // One‑time initialization, e.g., analytics
}

export async function mount(props: DashboardWidgetProps) {
  const container = document.getElementById('widget-a-root')!;
  const root = createRoot(container);
  root.render(<WidgetA {...props} />);
  // Store root for later unmount
  (container as any)._root = root;
}

export async function unmount() {
  const container = document.getElementById('widget-a-root')!;
  const root = (container as any)._root;
  if (root) {
    root.unmount();
  }
}
```

**Trade‑off** – `single-spa` introduces a thin runtime layer and requires every team to expose lifecycle hooks. The benefit is true independence: each parcel can be version‑skewed and hot‑replaced without a full page reload.

### Independent deployment via webpack module federation

**What it is** – Module Federation turns a build artifact into a remotely loadable module. The host (shell) consumes the remote at runtime, so a team can ship a new bundle without rebuilding the shell.

**Code** – Remote (widget) webpack configuration.

```ts
// widget-a/webpack.config.mjs
import { defineConfig, container } from "webpack";
import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "path";
const { ModuleFederationPlugin } = container;

export default defineConfig({
  entry: "./src/single-spa.ts",
  mode: "production",
  output: {
    publicPath: "auto",
    uniqueName: "widgetA",
    filename: "[name].js",
    path: path.resolve("dist"),
  },
  resolve: { extensions: [".ts", ".tsx", ".js"] },
  module: {
    rules: [{ test: /\.[jt]sx?$/, use: "babel-loader" }],
  },
  plugins: [
    new HtmlWebpackPlugin({ template: "./public/index.html" }),
    new ModuleFederationPlugin({
      name: "widgetA",
      filename: "remoteEntry.js",
      exposes: { "./Widget": "./src/single-spa.ts" },
      shared: {
        react: { singleton: true, requiredVersion: "^18.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.0.0" },
      },
    }),
  ],
  devServer: { port: 3001, static: "./dist" },
});
```

Host (shell) webpack configuration that consumes the remote.

```ts
// root/webpack.config.mjs
import { defineConfig, container } from "webpack";
import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "path";
const { ModuleFederationPlugin } = container;

export default defineConfig({
  entry: "./src/root-config.ts",
  mode: "production",
  output: {
    publicPath: "/",
    filename: "[name].js",
    path: path.resolve("dist"),
  },
  resolve: { extensions: [".ts", ".tsx", ".js"] },
  plugins: [
    new HtmlWebpackPlugin({ template: "./public/index.html" }),
    new ModuleFederationPlugin({
      name: "host",
      remotes: {
        widgetA: "widgetA@http://localhost:3001/remoteEntry.js",
      },
      shared: {
        react: { singleton: true, requiredVersion: "^18.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.0.0" },
      },
    }),
  ],
  devServer: { port: 3000, static: "./dist" },
});
```

**Trade‑off** – Federation demands strict version alignment of shared libraries and a reliable delivery mechanism (CDN, service mesh). In exchange, each team can push a new bundle with a simple Docker image update; the host remains untouched.

### When it breaks

- **Version drift** – Incompatible React versions cause singleton conflicts. Pin versions in the federation config and enforce checks in CI.
- **Network latency** – Remote bundles load over HTTP; a slow connection stalls the page. Mitigate with HTTP/2, aggressive caching, and skeleton UI placeholders.
- **Contract mismatch** – Updating a contract without a version bump breaks consumers. Use semantic versioning and contract‑testing pipelines.
- **Lifecycle leaks** – Forgetting to clean up timers or subscriptions in `unmount` leads to memory bloat. Pair every side‑effect with a cleanup routine.

### Closing

Start by extracting a single, well‑typed widget and wiring it through `single-spa`. Once the integration proves stable, adopt Module Federation for truly independent deployments. Incremental adoption keeps build times short, reduces coordination overhead, and preserves the flexibility that micro‑frontends promise.
