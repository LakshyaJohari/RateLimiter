import { Request, Response, NextFunction } from "express";
import { checkTokenBucket } from "../algorithms/tokenBucket";
import { checkSlidingWindow } from "../algorithms/slidingWindow";
import { CircuitBreaker } from "./circuitBreaker";

const breaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 5000 });

export const stats = {
  allowed: 0,
  blocked: 0,
  errors: 0,
  recent: [] as { time: number; allowed: boolean; identifier: string }[],
};

function recordEvent(allowed: boolean, identifier: string) {
  stats.recent.push({ time: Date.now(), allowed, identifier });
  if (stats.recent.length > 50) stats.recent.shift(); // keep last 50 only
}

type RateLimiterOptions =
  | {
      algorithm: "tokenBucket";
      capacity: number;
      refillRate: number;
      keyGenerator?: (req: Request) => string;
    }
  | {
      algorithm: "slidingWindow";
      windowSizeMs: number;
      maxRequests: number;
      keyGenerator?: (req: Request) => string;
    };

function defaultKeyGenerator(req: Request): string {
  return req.ip || "unknown";
}

export function rateLimiter(options: RateLimiterOptions) {
  const keyGen = options.keyGenerator || defaultKeyGenerator;

  return async (req: Request, res: Response, next: NextFunction) => {
    const identifier = keyGen(req);
    try {
      let result: { allowed: boolean; remaining: number };

      result = await breaker.execute(async () => {
        if (options.algorithm === "tokenBucket") {
          return checkTokenBucket(identifier, {
            capacity: options.capacity,
            refillRate: options.refillRate,
          });
        } else {
          return checkSlidingWindow(identifier, {
            windowSizeMs: options.windowSizeMs,
            maxRequests: options.maxRequests,
          });
        }
      });

      res.setHeader("X-RateLimit-Remaining", result.remaining.toString());

      if (!result.allowed) {
        stats.blocked++;
        recordEvent(false, identifier);
        return res.status(429).json({
          error: "Too Many Requests",
          message: "Rate limit exceeded. Please try again later.",
        });
      }

      stats.allowed++;
      recordEvent(true, identifier);
      next();
    } catch (err) {
      stats.errors++;
      console.error("Rate limiter error:", err instanceof Error ? err.message : err);
      console.log("Circuit breaker state:", breaker.getState());
      next();
    }
  };
}

export function getCircuitState() {
  return breaker.getState();
}