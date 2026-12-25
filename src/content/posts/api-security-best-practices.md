---
title: "securing your api endpoints with best practices"
description: "Learn how to harden your Node.js APIs with JWT authentication, role‑based access control, and schema validation following OWASP guidelines."
pubDate: 2026-12-25
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - security
  - api
  - best-practices
---

## Securing your API endpoints with best practices

A missing auth header or an unchecked query parameter can let an attacker read or corrupt data in seconds. In production APIs the cost of a single breach often exceeds the effort of a few extra lines of defensive code. The recipe below follows the three OWASP pillars—authentication, authorization, and input validation—and adds a few complementary measures such as secure headers and rate limiting.

### Use JWT for stateless authentication

**What it is** – JSON Web Tokens let clients prove identity without a server‑side session store, which is ideal for horizontally‑scaled microservices.

```ts
import express from "express";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import helmet from "helmet";

const app = express();
app.use(express.json());
app.use(helmet());

// simple rate limiter to blunt brute‑force attempts
app.use(
  rateLimit({
    windowMs: 60_000,
    max: 100,
    message: { error: "Too many requests" },
  }),
);

const JWT_SECRET = process.env.JWT_SECRET ?? "dev-secret";

// middleware: verify token and attach payload to the request
app.use(async (req, res, next) => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer "))
    return res.status(401).json({ error: "Missing token" });

  const token = auth.slice(7);
  try {
    // jsonwebtoken supports a synchronous verify; we wrap it for consistency
    const payload = jwt.verify(token, JWT_SECRET) as Record<string, unknown>;
    (req as any).user = payload; // downstream handlers can read req.user
    next();
  } catch (err) {
    res.status(401).json({ error: "Invalid or expired token" });
  }
});

app.listen(3000, () => console.log("API listening on :3000"));
```

**Trade‑off** – JWT removes session persistence, simplifying scaling, but revoking a token is harder. Mitigate this by using short `exp` claims (e.g., 15 min) and rotating `JWT_SECRET` regularly; for emergency revocation keep a short‑lived blacklist in a fast store such as Redis.

### Enforce role‑based access control (RBAC)

**What it is** – After authentication, check the user’s role before allowing an operation. This prevents privilege creep.

```ts
import { Router } from "express";
import express from "express";

const app = express();
const router = Router();

// flat permission map – in real projects consider OPA or Casbin for complex policies
const permissions: Record<string, string[]> = {
  admin: ["*"],
  editor: ["GET:/posts", "POST:/posts"],
  viewer: ["GET:/posts"],
};

function authorize(method: string, path: string) {
  return (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const user = (req as any).user as { role?: string };
    const allowed = permissions[user?.role ?? ""] ?? [];
    const key = `${method}:${path}`;
    if (allowed.includes("*") || allowed.includes(key)) return next();
    res.status(403).json({ error: "Forbidden" });
  };
}

router.get("/posts", authorize("GET", "/posts"), (req, res) => {
  res.json({ data: "public list" });
});

router.post("/posts", authorize("POST", "/posts"), (req, res) => {
  res.json({ data: "created" });
});

app.use(router);
```

**Trade‑off** – A flat table is easy to audit, but it can become unwieldy as the number of roles grows. When you need attribute‑based rules (e.g., “edit only own posts”), switch to a policy engine such as Open Policy Agent.

### Validate and sanitize input with Zod

**What it is** – Schema‑first validation rejects malformed payloads before they reach business logic, reducing injection and type‑confusion risks.

```ts
import { z } from "zod";
import express from "express";

const app = express();
app.use(express.json());

const postSchema = z.object({
  title: z.string().min(3).max(100),
  body: z.string().min(10),
  tags: z.array(z.string()).optional(),
});

async function savePost(data: z.infer<typeof postSchema>) {
  // placeholder for a real DB call
  return { id: Date.now(), ...data };
}

app.post("/posts", async (req, res) => {
  const result = postSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.format() });
  }

  const saved = await savePost(result.data);
  res.status(201).json(saved);
});
```

**Trade‑off** – Strong schemas catch errors early, but overly strict rules can reject legitimate client data. Iterate on the schema using real traffic and keep unknown keys out of the model (`.strict()` is the default).

## When it breaks

- Expired or leaked JWTs let attackers act until the token rolls over. Use short `exp` values and rotate secrets.
- Misconfigured RBAC entries grant broader access than intended; unit‑test each role‑path combination.
- Schemas that allow unknown keys (`.passthrough()`) may let unexpected fields reach downstream services.
- Rate‑limiting or DB timeouts can cause the auth middleware to stall; surface the original error with proper logging while returning a generic 500 to the client.

## Closing

Start by adding JWT verification, then layer RBAC, and finally plug in Zod validation. Complement these with secure headers, rate limiting, and observability. Each step raises the security bar without sacrificing performance, and you can retire a layer only after the next one has proven reliable in production.
