---
title: "securing your api endpoints with best practices"
description: "Learn how to protect API routes with authentication, authorization, and input validation using real Node.js code."
pubDate: 2027-01-01
author: Gpt Oss 120b
aiGeneratedContent: true
draft: true
tags:
  - security
  - api
  - best-practices
---

### Opening hook

A single missing check can expose an entire service to data leaks, privilege escalation, or denial‑of‑service attacks. Yet many teams treat API security as an afterthought, sprinkling ad‑hoc checks across controllers. The result is fragile code that’s hard to audit and easy to break. Below are three concrete patterns that turn “security‑by‑hope” into a repeatable, test‑able architecture.

## Use JWT for stateless authentication

**What it is** – JSON Web Tokens let clients prove identity without storing session state on the server. They are ideal for SPAs, mobile apps, or micro‑services that need a lightweight, portable credential.

```ts
import express from "express";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";

const app = express();
app.use(express.json());

declare global {
  namespace Express {
    interface Request {
      user?: { sub: string; role: string; [key: string]: unknown };
    }
  }
}

const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing token" });
  }
  const token = authHeader.split(" ")[1];
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as {
      sub: string;
      role: string;
      [key: string]: unknown;
    };
    req.user = payload;
    next();
  } catch (err) {
    res.status(401).json({ error: "Invalid token" });
  }
};

app.get("/secure", authMiddleware, (req, res) => {
  res.json({ message: `Hello ${req.user?.sub}` });
});

(async () => {
  app.listen(3000, () => console.log("API listening on :3000"));
})();
```

**Trade‑off** – JWT removes server‑side session storage, improving scalability, but the payload is base‑64 encoded and readable by anyone. Use a strong secret or an asymmetric key pair, keep token lifetimes short, and maintain a deny‑list (e.g., Redis) for revocation.

## Enforce role‑based authorization

**What it is** – After authentication, verify that the caller’s role permits the requested operation. This pattern scales from simple admin panels to multi‑tenant SaaS platforms.

```ts
import express from "express";
import { z } from "zod";
import type { Request, Response, NextFunction } from "express";

const app = express();
app.use(express.json());

// In‑memory role map – replace with a DB or external policy store in production
const rolePermissions: Record<string, string[]> = {
  admin: ["read:any", "write:any"],
  user: ["read:own"],
};

const authorize =
  (required: string) => (req: Request, res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: "Unauthenticated" });
    const perms = rolePermissions[user.role] ?? [];
    if (!perms.includes(required)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    next();
  };

// Re‑use the auth middleware from the previous block
app.post(
  "/admin/action",
  authMiddleware,
  authorize("write:any"),
  (req: Request, res: Response) => {
    res.json({ status: "action performed" });
  },
);

(async () => {
  app.listen(3001, () => console.log("Authz API on :3001"));
})();
```

**Trade‑off** – RBAC is easy to reason about, but coarse roles can grant more privileges than necessary. When you need fine‑grained access, consider attribute‑based access control (ABAC) or a policy engine such as OPA.

## Validate payloads with schema libraries

**What it is** – Input validation stops injection, type confusion, and malformed data from reaching business logic. Declarative schemas keep validation close to the route definition and provide static‑type inference.

```ts
import express from "express";
import { z } from "zod";
import type { Request, Response } from "express";

const app = express();
app.use(express.json());

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(["admin", "user"]).optional(),
});

app.post("/users", async (req: Request, res: Response) => {
  const result = createUserSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ errors: result.error.format() });
  }
  // result.data is now type‑safe
  // TODO: hash password, store in DB, etc.
  res.status(201).json({ id: "generated-id", ...result.data });
});

(async () => {
  app.listen(3002, () => console.log("Validation API on :3002"));
})();
```

**Trade‑off** – Schema validation adds a modest runtime cost and requires developers to keep schemas in sync with business rules. The payoff is the elimination of an entire class of bugs that would otherwise surface deeper in the stack.

## When it breaks

- **Token leakage** – If `JWT_SECRET` is exposed, attackers can forge tokens. Rotate secrets regularly and keep lifetimes short.
- **Stale permissions** – Adding a role without updating `rolePermissions` can unintentionally open or close endpoints. Automate permission audits or generate the matrix from a single source of truth.
- **Schema bypass** – Relying on client‑side checks alone is unsafe; always validate on the server. For complex nested objects, map Zod errors to a stable API format to avoid leaking internal details.
- **Over‑permissive validation** – Using `.passthrough()` or `.catchall()` can let unexpected fields slip through, re‑introducing injection vectors.

## Closing

Start by locking every route behind JWT authentication, then layer role checks and strict schema validation. Each guard is cheap on its own, but together they form a defense‑in‑depth wall that scales as your API grows. Add complexity only when a concrete risk justifies it.
