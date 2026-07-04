# Distributed Rate Limiter

A production-style, distributed rate limiter built with Node.js, TypeScript, Express, and Redis. Supports multiple algorithms, atomic multi-instance coordination, circuit breaking, and a live monitoring dashboard.

## Why this exists

Rate limiters are trivial on a single server — keep a counter in memory. They become genuinely hard once you run multiple server instances behind a load balancer, since each instance's in-memory counter is blind to requests hitting other instances. This project solves that using Redis as shared, atomic state, so the limit holds true regardless of which instance serves a given request.

## Features

- **Two algorithms**, implemented from scratch:
  - **Token Bucket** — allows short bursts up to a capacity, refills continuously at a fixed rate
  - **Sliding Window** — precise rolling-window request counting using Redis sorted sets
- **Atomicity via Lua scripting** — every check-and-update operation runs as a single atomic script inside Redis, eliminating race conditions between concurrent requests across instances
- **Circuit breaker** — if Redis becomes unavailable, the breaker opens after repeated failures and fails fast instead of piling up slow/timeout requests; the middleware fails open (lets traffic through) so a Redis outage doesn't take down the entire API
- **Pluggable Express middleware** — drop `rateLimiter()` in front of any route with a config object
- **Live dashboard** — real-time view of allowed/blocked requests, error counts, and circuit breaker state

## Architecture
Both instances check and update the *same* Redis key for a given user, so the total request budget is enforced globally — not per-instance.

## Tech stack

- Node.js, TypeScript, Express
- Redis (via ioredis), hosted on Upstash
- Vanilla HTML/CSS/JS dashboard (no frontend framework, polling `/api/stats`)

## Setup

```bash
npm install
cp .env.example .env   # fill in your Redis URL
npx ts-node-dev src/server.ts
```

Visit `http://localhost:3000` for the dashboard, or hit `/api/data` directly to test the rate limiter.

## Key design decisions

- **Lua scripts over multi-step Redis commands**: a naive "read count → check → increment" sequence has a race window between separate Redis calls. Wrapping the whole check in a Lua script makes it atomic — Redis guarantees the entire script runs as one indivisible operation.
- **Fail-open circuit breaker**: the rate limiter is a protective layer, not core functionality. If Redis goes down, blocking all traffic (fail-closed) would take down the whole API over an infra issue. Failing open trades perfect enforcement for availability during outages.
- **Sliding window via sorted sets**: using timestamps as scores lets us prune old entries (`ZREMRANGEBYSCORE`) and count the remainder (`ZCARD`) in one atomic pass — an efficient, precise alternative to fixed-window counters, which are prone to burst issues at window boundaries.

## Demo

Run two instances on different ports (`PORT=3001` and `PORT=3002`), and alternate requests between them from the same client. The combined total across both instances is capped at the configured limit — proving state is shared, not per-instance.