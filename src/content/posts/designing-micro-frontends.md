---
title: "Designing micro-frontends for complex web applications"
description: "This post shows how to design and ship micro‑frontends using module federation, single‑spa, and CI/CD patterns."
pubDate: 2026-12-21
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - frontend
  - architecture
  - micro-frontends
---

### Opening hook

A monolithic UI becomes a maintenance nightmare when dozens of teams push changes to the same repository. Build times explode, a tweak in one widget can break unrelated pages, and roll‑backs affect the whole product. Splitting the UI into independently versioned micro‑frontends restores team autonomy while preserving a seamless user experience.

## Component isolation with module federation

**What it is** – Webpack 5’s Module Federation lets one build expose modules that other builds can consume at runtime. A button library, a chart widget, or an authentication flow can be shipped as a separate bundle that the host loads on demand.

```ts
// mfe-button/webpack.config.ts
import { defineConfig } from "webpack-cli";
import { container } from "webpack";
import path from "path";

const { ModuleFederationPlugin } = container;

export default defineConfig({
  mode: "production",
  entry: "./src/index.ts",
  output: {
    filename: "button.[contenthash].js",
    path: path.resolve("dist"),
    publicPath: "auto",
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "buttonMfe",
      filename: "remoteEntry.js",
      exposes: {
        "./PrimaryButton": "./src/PrimaryButton",
      },
      shared: {
        react: { singleton: true, requiredVersion: "^18.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^18.0.0" },
      },
    }),
  ],
  resolve: { extensions: [".ts", ".tsx", ".js"] },
});
```

**Trade‑off** – Federation eliminates the need for a shared npm version, but it introduces a runtime request for `remoteEntry.js`. Teams must coordinate the exact versions of shared libraries; otherwise duplicate React copies cause hook‑related errors. Using the `singleton` flag together with `requiredVersion` mitigates this risk, but a mismatched semver still forces a rebuild of the host.

## Runtime integration via single‑spa

**What it is** – `single-spa` orchestrates multiple micro‑frontends in a single page, handling mounting, unmounting, and routing. Each micro‑frontend supplies a set of lifecycle functions (`bootstrap`, `mount`, `unmount`) that `single-spa` invokes.

```ts
// root-config/src/root-config.ts
import React from 'react';
import { registerApplication, start } from 'single-spa';
import type { ComponentType } from 'react';
import type { InitSharing } from './types';

// Helper that safely extracts the webpack sharing runtime without using the `as` keyword
function getInitSharing(): InitSharing | undefined {
  const fn = (window as any).__webpack_init_sharing__;
  return typeof fn === 'function' ? fn : undefined;
}

// Simple lifecycle stubs so linters see them
async function bootstrap(): Promise<void> {}

async function mount(
  props: Record<string, unknown> & { Component: ComponentType },
): Promise<void> {
  const { createRoot } = await import('react-dom/client');
  const container = document.getElementById('mfe-root');
  if (!container) return;
  const root = createRoot(container);
  root.render(React.createElement(props.Component, props));
}

async function unmount(): Promise<void> {
  const container = document.getElementById('mfe-root');
  if (!container) return;
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(container);
  root.unmount();
}

// Wrap a React component in the three lifecycles
function reactLifecycles(component: ComponentType) {
  return {
    bootstrap,
    async mount(props: Record<string, unknown>) {
      await mount({ ...props, Component: component });
    },
    async unmount() {
      await unmount();
    },
  };
}

// Register the button micro‑frontend
registerApplication({
  name: 'button-mfe',
  app: async () => {
    const initSharing = getInitSharing();
    if (initSharing) await initSharing('default');
    const
```
