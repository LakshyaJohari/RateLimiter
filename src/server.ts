import express from "express";
import path from "path";
import redis from "./config/redis";
import { rateLimiter, stats, getCircuitState } from "./middleware/rateLimiter";

const app = express();
const PORT = process.env.PORT || 3000;
const INSTANCE_ID = process.env.INSTANCE_ID || "unknown";

app.use(express.static(path.join(__dirname, "../public")));

app.get(
  "/api/data",
  rateLimiter({ algorithm: "slidingWindow", windowSizeMs: 10000, maxRequests: 5 }),
  (req, res) => {
    res.json({
      message: "Here is your data",
      servedBy: INSTANCE_ID,
      timestamp: Date.now(),
    });
  }
);

app.get("/api/stats", (req, res) => {
  res.json({
    ...stats,
    circuitState: getCircuitState(),
    instance: INSTANCE_ID,
  });
});

app.listen(PORT, () => {
  console.log(`Instance ${INSTANCE_ID} running on port ${PORT}`);
});