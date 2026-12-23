const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

process.env.AI_JOB_ENCRYPTION_KEY = randomBytes(32).toString("base64");

const store = new Map();
const redis = require("../dist/utils/redis");
redis.getRedisClient = () => ({
  set: async (key, value) => void store.set(key, value),
  get: async (key) => store.get(key) ?? null,
});
const processor = require("../dist/services/ai/aiJobProcessor");
const inline = require("../dist/services/ai/inlineAiJobs");

const request = { task: "jobs.import-text", input: { text: "contoh lowongan" } };
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("inline job berhasil: hasil tersimpan dan kuota terpakai", async () => {
  processor.processAiJob = async () => ({ success: true, job: { title: "QA" } });
  const settled = [];
  const settle = async (id, outcome) => void settled.push(outcome);
  await inline.startInlineAiJob("ok", "user-1", request, settle);
  await tick();
  const status = await inline.getInlineAiJobStatus("ok", "user-1", settle);
  assert.equal(status.status, "completed");
  assert.deepEqual(status.result, { success: true, job: { title: "QA" } });
  assert.deepEqual(settled, ["consumed"]);
});

test("inline job gagal: status failed dan kuota dikembalikan", async () => {
  processor.processAiJob = async () => { throw new Error("boom"); };
  const settled = [];
  const settle = async (id, outcome) => void settled.push(outcome);
  await inline.startInlineAiJob("bad", "user-1", request, settle);
  await tick();
  const status = await inline.getInlineAiJobStatus("bad", "user-1", settle);
  assert.equal(status.status, "failed");
  assert.deepEqual(settled, ["released"]);
});

test("job milik user lain tidak bisa dibaca", async () => {
  await assert.rejects(inline.getInlineAiJobStatus("ok", "user-2", async () => {}));
});
