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
(async () => {
  const fileKey = "YOUR_FIGMA_FILE_KEY";
  const token = process.env.FIGMA_TOKEN!;
  const url = `https://api.figma.com/v1/files/${fileKey}`;

  const res = await fetch(url, {
    headers: { "X-Figma-Token": token },
  });
  if (!res.ok) throw new Error(`Figma request failed: ${res.status}`);

  const { document, components, styles } = await res.json();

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

**Trade‑off** – The API gives you exact geometry, color tokens, and text content, which reduces guesswork for downstream models. You still have to handle pagination for large files, respect the 60 req/min rate limit, and translate Figma’s vector data (e.g., `vectorNetwork`) into CSS‑compatible formats such as `clip-path` or inline SVG. For pagination you can follow the `next_page` cursor returned by the `/images` endpoint and merge results before feeding them to the model.

## Prompt‑driven code synthesis with OpenAI

**What it is** – A “design‑to‑code” prompt that feeds the JSON model from Figma into a chat completion request, asking the model to emit a functional React component that uses Tailwind utilities.

```ts
import OpenAI from "openai";
import { PromptTemplate } from "@langchain/core/prompts";

(async () => {
  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL, // never the default endpoint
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

**Trade‑off** – The model can synthesize syntactically correct JSX in seconds, dramatically cutting prototyping time. However, the output is nondeterministic: the same prompt may produce different class names or layout quirks, and the model can hallucinate utilities that don’t exist in your design system. Adding a system message that lists allowed Tailwind classes or a few example components can improve consistency.

## Component stitching with a UI library

**What it is** – Post‑process the AI‑generated JSX to replace raw Tailwind classes with reusable components from a design system (e.g., `@radix-ui/react-*`). This adds consistency, accessibility, and type safety.

```ts
import { Button } from "@radix-ui/react-button";
import { Card } from "@radix-ui/react-card";

function transform(componentCode: string): string {
  return componentCode
    .replace(/<button([^>]*)>/g, "<Button$1>")
    .replace(/<\/button>/g, "</Button>")
    .replace(/<div className="card"([^>]*)>/g, "<Card$1>");
}

// Example usage
const raw = `function Ui(){return (<div className="card"><button className="bg-blue-500">Click</button></div>);}`;
console.log(transform(raw));
```

**Trade‑off** – Mapping to a library enforces a single source of truth for theming and accessibility, but it introduces a manual transformation step that can become brittle as the AI output evolves. A more robust approach is to generate the component directly against the design‑system API
