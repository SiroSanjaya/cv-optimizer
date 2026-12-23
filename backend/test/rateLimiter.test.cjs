const test = require("node:test");
const assert = require("node:assert/strict");

process.env.JWT_SECRET = "rahasia-khusus-tes-rate-limit-0123456789";
process.env.RATE_LIMIT_MAX_REQUESTS = "2";

const express = require("express");
const { apiRateLimiter, aiPollRateLimiter } = require("../dist/middleware/rateLimiter");
const { signToken } = require("../dist/services/auth/jwt");

test("jatah dihitung per akun dan polling AI tidak ikut terhitung", async (t) => {
  const app = express();
  app.use(apiRateLimiter, aiPollRateLimiter);
  app.use((_req, res) => res.json({ ok: true }));
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path, userId) => (await fetch(base + path, {
    headers: { Authorization: `Bearer ${signToken({ userId, email: `${userId}@example.com` })}` },
  })).status;

  for (let i = 0; i < 5; i++) assert.equal(await get("/api/ai/jobs/abc", "a"), 200);
  assert.equal(await get("/api/profile", "a"), 200);
  assert.equal(await get("/api/profile", "a"), 200);
  assert.equal(await get("/api/profile", "a"), 429);
  assert.equal(await get("/api/profile", "b"), 200);
});
