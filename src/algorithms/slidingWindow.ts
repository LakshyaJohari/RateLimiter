import redis from "../config/redis";

interface SlidingWindowConfig {
  windowSizeMs: number;   // e.g. 60000 for a 1-minute window
  maxRequests: number;    // max allowed requests in that window
}

// Atomic Lua script: remove old entries, count remaining, add new one if allowed
const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowSize = tonumber(ARGV[2])
local maxRequests = tonumber(ARGV[3])

local windowStart = now - windowSize

redis.call("ZREMRANGEBYSCORE", key, 0, windowStart)

local count = redis.call("ZCARD", key)

local allowed = 0
if count < maxRequests then
  redis.call("ZADD", key, now, now)
  allowed = 1
  count = count + 1
end

redis.call("EXPIRE", key, math.ceil(windowSize / 1000))

return { allowed, maxRequests - count }
`;

export async function checkSlidingWindow(
  identifier: string,
  config: SlidingWindowConfig
): Promise<{ allowed: boolean; remaining: number }> {
  const key = `ratelimit:slidingwindow:${identifier}`;
  const now = Date.now();

  const result = (await redis.eval(
    SLIDING_WINDOW_SCRIPT,
    1,
    key,
    now,
    config.windowSizeMs,
    config.maxRequests
  )) as [number, number];

  return {
    allowed: result[0] === 1,
    remaining: Math.max(0, result[1]),
  };
}