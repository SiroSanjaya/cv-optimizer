const assert = require("node:assert/strict");
const test = require("node:test");

let reply = "";
const factory = require.resolve("../dist/services/ai/aiProviderFactory");
require.cache[factory] = {
  id: factory,
  filename: factory,
  loaded: true,
  exports: { getAIProvider: () => ({ generateJsonResponse: async () => reply }) },
};

const { WRITING_SCENARIOS, writingRequestSchema, reviewWriting } = require("../dist/services/ai/englishWriting.service");

test("six unique writing scenarios per level", () => {
  assert.equal(new Set(WRITING_SCENARIOS.map((s) => s.id)).size, WRITING_SCENARIOS.length);
  for (const level of ["dasar", "lanjut"]) {
    assert.equal(WRITING_SCENARIOS.filter((s) => s.level === level).length, 6);
  }
});

test("writing request rejects too short and too long answers", () => {
  const parse = (answer) => writingRequestSchema.safeParse({ scenarioId: "cuti", answer }).success;
  assert.equal(parse("too short"), false);
  assert.equal(parse("a".repeat(2001)), false);
  assert.equal(parse("Could I take two days off next week?"), true);
});

test("review validates the AI reply", async () => {
  assert.equal(await reviewWriting("unknown", "x"), null);

  reply = JSON.stringify({ score: 80, grammar: 70, tone: 90, clarity: 85, summary: "ok", corrections: [], improved: "Hi" });
  assert.equal((await reviewWriting("cuti", "x")).score, 80);

  reply = JSON.stringify({ score: 900 });
  await assert.rejects(reviewWriting("cuti", "x"));
});
