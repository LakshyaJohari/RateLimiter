import redis from "../config/redis";

interface TokenBucketConfig {
  capacity: number;      // max tokens in the bucket
  refillRate: number;    // tokens added per second
}

// Lua script: runs atomically inside Redis, no race conditions possible
const TOKEN_BUCKET_SCRIPT = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refillRate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])

local bucket = redis.call("HMGET", key, "tokens", "lastRefill")
local tokens = tonumber(bucket[1])
local lastRefill = tonumber(bucket[2])

if tokens == nil then
  tokens = capacity
  lastRefill = now
end

local elapsed = math.max(0, now - lastRefill)
local refill = elapsed * refillRate
tokens = math.min(capacity, tokens + refill)

local allowed = 0
if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
end

redis.call("HMSET", key, "tokens", tokens, "lastRefill", now)
redis.call("EXPIRE", key, 3600)

return { allowed, tokens }
`;

export async function checkTokenBucket(
  identifier: string,
  config: TokenBucketConfig
): Promise<{ allowed: boolean; remaining: number }> {
  const key = `ratelimit:tokenbucket:${identifier}`;
  const now = Date.now() / 1000;

  const result = (await redis.eval(
    TOKEN_BUCKET_SCRIPT,
    1,
    key,
    config.capacity,
    config.refillRate,
    now
  )) as [number, number];

  return {
    allowed: result[0] === 1,
    remaining: Math.floor(result[1]),
  };
}