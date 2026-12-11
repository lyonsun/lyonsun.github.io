---
title: "securing your api endpoints with best practices"
description: "Learn how to lock down Node.js API endpoints with authentication, authorization, and input validation following OWASP recommendations."
pubDate: 2026-12-11
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - security
  - api
  - best-practices
---

### Opening hook

A mis‑configured public route can expose user data in seconds, and the breach often goes unnoticed until it’s too late. Most teams add a token check and call it secure, ignoring the layered defenses that OWASP recommends. The following guide shows how to harden every public endpoint with pragmatic, testable steps that avoid over‑engineering.

## Authentication – verify who is calling

Signed JWTs are the de‑facto standard for stateless authentication. The **jsonwebtoken** library validates the signature, expiration, and algorithm in a single call. Load the public key once at startup, then reuse it in the middleware.

```ts
import express from "express";
import jwt from "jsonwebtoken";
import { readFile } from "node:fs/promises";

(async () => {
  const PUBLIC_KEY = await readFile("./keys/jwt.pub.pem", "utf8");

  const app = express();
  app.use(express.json());

  const authenticate = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Missing token" });
    }

    const token = auth.slice(7);
    try {
      const payload = jwt.verify(token, PUBLIC_KEY, {
        algorithms: ["RS256"],
      }) as Record<string, unknown>;
      // Attach the decoded payload for downstream checks
      (req as any).user = payload;
      next();
    } catch (err) {
      return res.status(401).json({ error: "Invalid token" });
    }
  };

  app.use(authenticate);

  // …register other routes here…

  app.listen(3000, () => console.log("Server listening on :3000"));
})();
```

**Trade‑off** – Stateless JWTs eliminate a session store, but revoking a compromised token requires short lifetimes, a rotating‑key strategy, or a server‑side blocklist, each of which adds operational complexity.

## Authorization – enforce what the caller can do

After authentication, map roles or permissions to routes. A small higher‑order middleware keeps the policy explicit and testable.

```ts
import express from "express";

function authorize(allowedRoles: string[]) {
  return (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const user = (req as any).user as { role?: string };
    if (!user?.role || !allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    next();
  };
}

// Example: only admins may delete users
app.delete("/users/:id", authorize(["admin"]), async (req, res) => {
  // deletion logic …
  res.json({ status: "deleted" });
});
```

**Trade‑off** – Role‑based access control (RBAC) is easy to audit, but it can become overly coarse. Attribute‑based access control (ABAC) offers fine‑grained decisions at the cost of a more complex policy engine.

## Input validation – reject malformed or dangerous data

OWASP’s “Validate All Inputs” rule stops injection attacks before they reach business logic. **zod** provides a declarative, type‑safe schema that can be run synchronously after the JSON body parser.

```ts
import { z } from "zod";
import express from "express";

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(12),
  age: z.number().int().positive().optional(),
});

app.post("/users", async (req, res) => {
  const result = createUserSchema.safeParse(req.body);
  if (!result.success) {
    return res
      .status(400)
      .json({ error: "Invalid payload", details: result.error.errors });
  }

  const data = result.data;
  // proceed with sanitized data …
  res.status(201).json({ id: "new-id", ...data });
});
```

**Trade‑off** – Validation adds CPU overhead proportional to payload size, but the cost is negligible compared with the risk of processing malicious input. Keep schemas close to the OpenAPI contract to avoid “schema drift.”

## Additional hardening measures

- **Helmet** – sets security‑focused HTTP headers (`app.use(import('helmet').default());`).
- **Rate limiting** – mitigates brute‑force and denial‑of‑service attacks (`express-rate-limit`).
- **Content‑type enforcement** – reject non‑JSON bodies early (`app.use((req, _, next) => { if (req.is('application/json')) next(); else res.status(415).end(); });`).

## When it breaks

- Expired or malformed JWTs → 401; rotating keys without updating the verifier locks out users.
- Missing or mismatched role claim → 403; ensure the token includes a `role` claim that matches your policy.
- Validation schema out of sync with the API → legitimate requests are rejected; generate schemas from the same source of truth (e.g., OpenAPI).
- Heavy payloads → CPU spikes; monitor request size and enforce limits.

### Closing

Start by adding robust JWT authentication, then layer explicit RBAC/ABAC, and finally wrap each handler with a strict `zod` schema. Complement these with helmet, rate limiting, and content‑type checks. Each layer adds measurable security while preserving developer velocity, and you can retire a layer only when a proven alternative offers equal or greater protection.
