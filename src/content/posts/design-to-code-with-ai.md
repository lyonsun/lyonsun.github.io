---
title: "From design to code: AI-powered UI generation"
description: "Explore how AI translates Figma designs into React code, the tools that make it possible, and the pitfalls to watch."
pubDate: 2026-12-07
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - ai
  - frontend
  - design
---

Designers hand off pixel‑perfect frames, but developers still spend hours converting them into JSX, CSS, and assets. Modern AI services promise to bridge that gap automatically—turning Figma nodes, screenshots, or hand‑drawn sketches into production‑ready code. The promise is alluring, yet the reality is a mix of impressive shortcuts and hard limits.

## Design extraction via the Figma REST API

**What it is** – A thin wrapper around Figma’s REST endpoint that returns a structured component tree, style definitions, and image URLs. Use it when you need a machine‑readable source instead of a flat screenshot.

```ts
import fetch from "node-fetch";
import type { DocumentNode, ComponentNode, Style } from "@figma/plugin-typings";

(async () => {
  const fileKey = "YOUR_FIGMA_FILE_KEY";
  const token = process.env.FIGMA_TOKEN!;
  const url = `https://api.figma.com/v1/files/${fileKey}`;

  const res = await fetch(url, {
    headers: { "X-Figma-Token": token },
  });
  if (!res.ok) throw new Error(`Figma request failed: ${res.status}`);

  const {
    document,
    components,
    styles,
  }: {
    document: DocumentNode;
    components: Record<string, ComponentNode>;
    styles: Record<string, Style>;
  } = await res.json();

  // Find the first top‑level frame; a real pipeline would filter by name or ID
  const frame = (document.children as any[]).find((c) => c.type === "FRAME");
  if (!frame) throw new Error("No frame found in the file");

  // Minimal JSON model that keeps geometry, fills and text
  const model =
    frame.children?.map((node: any) => ({
      id: node.id,
      type: node.type,
      name: node.name,
      absoluteBoundingBox: node.absoluteBoundingBox,
      fills: node.fills,
      characters: node.characters,
      children: node.children?.map((c: any) => c.id) ?? [],
    })) ?? [];

  console.log(JSON.stringify(model, null, 2));
})();
```

**Trade‑off** – The API gives you exact geometry, color tokens, and text content, which reduces guesswork for downstream models. You still have to handle pagination for large files (e.g., the `/images` endpoint returns a `next_page` cursor), respect the 60 req/min rate limit, and translate Figma’s vector data (`vectorNetwork`) into CSS‑compatible formats such as `clip-path` or inline SVG. Caching the raw JSON and normalising IDs across pages is essential for a stable pipeline.

## Prompt‑driven code synthesis with OpenAI

**What it is** – A “design‑to‑code” prompt that feeds the JSON model from Figma into a chat completion request, asking the model to emit a functional React component that uses Tailwind utilities.

```ts
import OpenAI from "openai";
import { PromptTemplate } from "@langchain/core/prompts";

(async () => {
  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL, // custom endpoint, never the default
  });

  // In a real pipeline this would be the JSON extracted above
  const figmaJson = {/* … */};

  const template = PromptTemplate.fromTemplate(`
You are a front‑end engineer. Convert the following Figma node description into a functional React component that uses Tailwind CSS.
Figma JSON:
{figma_json}
Only output the component code, no explanations.
`);

  const prompt = await template.format({
    figma_json: JSON.stringify(figmaJson, null, 2),
  });

  const completion = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: prompt }],
    temperature: 0,
  });

  console.log(completion.choices[0].message.content);
})();
```

**Trade‑off** – The model can synthesize syntactically correct JSX in seconds, dramatically cutting prototyping time. However, the output is nondeterministic: the same prompt may produce different class names or layout quirks, and the model can hallucinate utilities that don’t exist in your design system. Supplying a system message that enumerates allowed Tailwind classes or a few example components improves consistency, but you still need a validation step (e.g., linting with `eslint-plugin-tailwindcss`) before committing the code.

## Component stitching with a UI library

**What it is** – Post‑process the AI‑generated JSX to replace raw Tailwind classes with reusable components from a design system (e.g., `@radix-ui/react-*`). This adds consistency, accessibility, and type safety.

```ts
import { parse } from "@babel/parser";
import generate from "@babel/generator";
import * as t from "@babel/types";
import traverse from "@babel/traverse";

function transformJsx(source: string): string {
  const ast = parse(source, { sourceType: "module", plugins: ["jsx"] });

  traverse(ast, {
    JSXOpeningElement(path) {
      const name = path.node.name;
      if (t.isJSXIdentifier(name) && name.name === "button") {
        name.name = "Button";
        // Optionally strip Tailwind classes that are now handled by the component
        path.node.attributes = path.node.attributes.filter(
          (attr) => !(t.isJSXAttribute(attr) && attr.name.name === "className"),
        );
      }
      if (t.isJSXIdentifier(name) && name.name === "div") {
        const classAttr = path.node.attributes.find(
          (a) => t.isJSXAttribute(a) && a.name.name === "className",
        ) as t.JSXAttribute | undefined;
        if (
          classAttr &&
          t.isStringLiteral(classAttr.value) &&
          classAttr.value.value.includes("card")
        ) {
          name.name = "Card";
          // Remove the original className
          path.node.attributes = path.node.attributes.filter(
            (a) => a !== classAttr,
          );
        }
      }
    },
  });

  return generate(ast).code;
}

// Example usage
const raw = `function Ui(){return (<div className="card"><button className="bg-blue-500">Click</button></div>);}`;
console.log(transformJsx(raw));
```

**Trade‑off** – Mapping to a library enforces a single source of truth for theming and accessibility, but it introduces a transformation step that can become brittle as the AI output evolves. A more robust approach is to generate the component directly against the design‑system API (e.g., by prompting the model to use `<Button>` and `<Card>` from the start), which eliminates the need for regex‑based rewrites and keeps the AST clean.
