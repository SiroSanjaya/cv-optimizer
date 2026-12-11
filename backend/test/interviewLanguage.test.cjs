const assert = require("node:assert/strict");
const test = require("node:test");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { aiJobRequestSchema } = require("../dist/schemas/aiJob.schemas");
const {
  evaluateInterviewAnswer,
  generateInterviewSession,
} = require("../dist/services/ai/interview.service");

test("mock interview jobs accept Indonesian and English and default to Indonesian", () => {
  const startInput = {
    task: "cv.interview-start",
    input: { role: "Software Engineer" },
  };
  const evaluateInput = {
    task: "cv.interview-evaluate",
    input: { question: "Question?", answer: "A sufficiently detailed answer." },
  };
  const contextualStartInput = {
    ...startInput,
    input: {
      ...startInput.input,
      companyName: "Example Corp",
      jobDescription: "Build and operate payment APIs using Node.js and PostgreSQL.",
    },
  };
  const contextualEvaluateInput = {
    ...evaluateInput,
    input: {
      ...evaluateInput.input,
      companyName: "Example Corp",
      jobDescription: "Build and operate payment APIs using Node.js and PostgreSQL.",
    },
  };

  assert.equal(aiJobRequestSchema.parse(startInput).input.language, "id");
  assert.equal(aiJobRequestSchema.parse(evaluateInput).input.language, "id");
  assert.equal(aiJobRequestSchema.parse(contextualStartInput).input.companyName, "Example Corp");
  assert.equal(aiJobRequestSchema.parse(contextualEvaluateInput).input.companyName, "Example Corp");
  assert.equal(
    aiJobRequestSchema.safeParse({
      ...evaluateInput,
      input: {
        ...evaluateInput.input,
        conversationHistory: Array.from({ length: 9 }, () => ({
          question: "Question?",
          answer: "Answer.",
        })),
      },
    }).success,
    false
  );
  assert.equal(
    aiJobRequestSchema.parse({
      ...startInput,
      input: { ...startInput.input, language: "en" },
    }).input.language,
    "en"
  );
  assert.equal(
    aiJobRequestSchema.safeParse({
      ...evaluateInput,
      input: { ...evaluateInput.input, language: "fr" },
    }).success,
    false
  );
  assert.equal(
    aiJobRequestSchema.safeParse({
      ...evaluateInput,
      input: {
        ...evaluateInput.input,
        answer: "",
        audioAnswer: {
          data: "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=",
          mimeType: "audio/webm;codecs=opus",
        },
      },
    }).success,
    true
  );
  assert.equal(
    aiJobRequestSchema.safeParse({
      ...evaluateInput,
      input: {
        ...evaluateInput.input,
        audioAnswer: {
          data: "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=",
          mimeType: "text/plain",
        },
      },
    }).success,
    false
  );
});

test("English fallback interview questions and short-answer feedback use English", async () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  try {
    const questions = await generateInterviewSession({
      language: "en",
      type: "technical",
      questionCount: 1,
    });
    const evaluation = await evaluateInterviewAnswer({
      question: "How would you resolve this?",
      answer: "Yes.",
      language: "en",
      remainingTurns: 1,
    });

    assert.match(questions[0].question, /^How would you/);
    assert.match(evaluation.interviewerResponse, /I appreciate/);
    assert.equal(evaluation.nextTurnType, "probe");
    assert.match(evaluation.nextQuestion.question, /Could you/);
    await assert.rejects(
      generateInterviewSession({
        companyName: "Example Corp",
        jobDescription: "Build and operate payment APIs.",
        language: "en",
      }),
      /AI interviewer tidak tersedia/
    );
  } finally {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  }
});

test("interview questions and adaptive follow-ups use company and job-description context", async () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalGetGenerativeModel = GoogleGenerativeAI.prototype.getGenerativeModel;
  const prompts = [];
  process.env.GEMINI_API_KEY = "test-key";
  GoogleGenerativeAI.prototype.getGenerativeModel = function () {
    return {
      generateContent: async (prompt) => {
        prompts.push(prompt);
        const response = prompts.length === 1
          ? {
              questions: [{
                id: "q-1",
                question: "How would you design the payment API?",
                category: "technical",
                targetSkillOrTopic: "Payment APIs",
                context: "The role owns payment APIs.",
                hint: "Discuss reliability.",
                keyConceptsExpected: ["Idempotency"],
              }],
            }
          : {
              score: 75,
              starRubric: {
                situation: { present: true, note: "Clear context." },
                task: { present: true, note: "Responsibility is clear." },
                action: { present: true, note: "Action is described." },
                result: { present: true, note: "Outcome is described." },
              },
              technicalAccuracy: { score: 75, feedback: "Relevant trade-offs." },
              matchedKeywords: ["Idempotency"],
              missingKeywords: [],
              strengths: ["Explained a concrete design choice."],
              improvements: ["Quantify the impact."],
              idealAnswer: "A concise practice example.",
              interviewerResponse: "You mentioned idempotency for retries.",
              nextTurnType: prompts.length === 3 ? "new_topic" : "probe",
              nextQuestion: {
                question: prompts.length === 3
                  ? "Tell me about a different project where you balanced delivery speed and reliability."
                  : "How would you monitor duplicate payment attempts?",
                category: prompts.length === 3 ? "behavioral" : "technical",
                targetSkillOrTopic: prompts.length === 3
                  ? "Reliability trade-offs"
                  : "Payment API observability",
                context: "The candidate discussed idempotency for retries.",
                hint: "Ask how the solution is observed in production.",
                keyConceptsExpected: ["Metrics", "Duplicate requests"],
              },
            };
        return { response: { text: () => JSON.stringify(response) } };
      },
    };
  };

  try {
    const context = {
      companyName: "Example Corp",
      jobDescription: "Build and operate payment APIs using Node.js and PostgreSQL.",
      language: "en",
    };
    await generateInterviewSession({
      ...context,
      role: "Backend Engineer",
      questionCount: 1,
    });
    const turnWithMoreTime = await evaluateInterviewAnswer({
      ...context,
      question: "How would you design the payment API?",
      answer: "I would use idempotency keys to prevent duplicate payment requests.",
      role: "Backend Engineer",
      targetSkillOrTopic: "Payment APIs",
      conversationHistory: [{
        question: "How would you ensure payment reliability?",
        answer: "I would use retries and idempotency.",
      }],
      remainingTurns: 2,
    });
    const newTopicTurn = await evaluateInterviewAnswer({
      ...context,
      question: "How would you monitor duplicate payment attempts?",
      answer: "I would alert on duplicate transaction IDs.",
      role: "Backend Engineer",
      targetSkillOrTopic: "Payment API observability",
      conversationHistory: [{
        question: "How would you ensure payment reliability?",
        answer: "I would use retries and idempotency.",
      }],
      remainingTurns: 1,
      consecutiveProbeCount: 1,
    });
    const lastAllowedTurn = await evaluateInterviewAnswer({
      ...context,
      question: "How would you design the payment API?",
      answer: "Not sure.",
      role: "Backend Engineer",
      targetSkillOrTopic: "Payment APIs",
      remainingTurns: 0,
    });
    const probeLimitTurn = await evaluateInterviewAnswer({
      ...context,
      question: "How would you design the payment API?",
      answer: "I would add idempotency.",
      role: "Backend Engineer",
      targetSkillOrTopic: "Payment APIs",
      remainingTurns: 2,
      consecutiveProbeCount: 2,
    });

    assert.equal(prompts.length, 5);
    assert.equal(turnWithMoreTime.nextTurnType, "probe");
    assert.equal(turnWithMoreTime.nextQuestion.question, "How would you monitor duplicate payment attempts?");
    assert.equal(newTopicTurn.nextTurnType, "new_topic");
    assert.match(newTopicTurn.nextQuestion.question, /different project/);
    assert.equal(lastAllowedTurn.nextTurnType, "complete");
    assert.equal(lastAllowedTurn.nextQuestion, null);
    assert.equal(probeLimitTurn.nextTurnType, "complete");
    assert.equal(probeLimitTurn.nextQuestion, null);
    for (const prompt of prompts) {
      assert.match(prompt, /Example Corp/);
      assert.match(prompt, /Build and operate payment APIs/);
      assert.match(prompt, /Do not invent|Do not assert/);
    }
    assert.match(prompts[1], /nextTurnType/);
    assert.match(prompts[1], /idempotency/);
    assert.match(prompts[1], /Remaining interviewer turns after this answer: 2/);
    assert.match(prompts[3], /Not sure\./);
    assert.match(prompts[2], /How would you monitor duplicate payment attempts/);
  } finally {
    GoogleGenerativeAI.prototype.getGenerativeModel = originalGetGenerativeModel;
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  }
});

test("interview AI falls back to backup model when primary model returns 503 high demand", async () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalGetGenerativeModel = GoogleGenerativeAI.prototype.getGenerativeModel;
  const attemptedModels = [];
  process.env.GEMINI_API_KEY = "test-key";

  GoogleGenerativeAI.prototype.getGenerativeModel = function ({ model }) {
    attemptedModels.push(model);
    return {
      generateContent: async () => {
        if (attemptedModels.length === 1) {
          throw new Error("[503 Service Unavailable] This model is currently experiencing high demand.");
        }
        return {
          response: {
            text: () =>
              JSON.stringify({
                questions: [
                  {
                    id: "q-1",
                    question: "Tell me about yourself and why you are interested in Example Corp.",
                    category: "behavioral",
                    targetSkillOrTopic: "Self-Introduction & Role Motivation",
                    context: "Opening turn",
                    hint: "Present-Past-Future",
                    keyConceptsExpected: ["Background", "Motivation"],
                  },
                ],
              }),
          },
        };
      },
    };
  };

  try {
    const questions = await generateInterviewSession({
      role: "Software Engineer",
      companyName: "Example Corp",
      jobDescription: "Build APIs.",
      questionCount: 1,
      language: "en",
    });
    assert.equal(attemptedModels.length, 2);
    assert.equal(questions.length, 1);
    assert.match(questions[0].question, /Tell me about yourself/);
  } finally {
    GoogleGenerativeAI.prototype.getGenerativeModel = originalGetGenerativeModel;
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  }
});

test("audio answer attachment forwards inlineData audio and returns transcript + personalityProfile", async () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalGetGenerativeModel = GoogleGenerativeAI.prototype.getGenerativeModel;
  let capturedInput = null;
  process.env.GEMINI_API_KEY = "test-key";
  GoogleGenerativeAI.prototype.getGenerativeModel = function () {
    return {
      generateContent: async (input) => {
        capturedInput = input;
        return {
          response: {
            text: () =>
              JSON.stringify({
                score: 82,
                transcript: "Saya memakai Redis lock dan idempotency key.",
                starRubric: {
                  situation: { present: true, note: "Jelas" },
                  task: { present: true, note: "Jelas" },
                  action: { present: true, note: "Konkret" },
                  result: { present: false, note: "Perlu metrik" },
                },
                technicalAccuracy: { score: 84, feedback: "Tepat." },
                matchedKeywords: ["Redis", "Idempotency"],
                missingKeywords: [],
                strengths: ["Jelas dan terstruktur"],
                improvements: ["Tambahkan metrik dampak"],
                idealAnswer: "Contoh latihan.",
                readiness: {
                  overall: 82,
                  technical: 84,
                  behavioral: 78,
                  communication: 83,
                  roleFit: 82,
                },
                hiringEstimate: {
                  probability: 80,
                  confidence: "medium",
                  recommendation: "strongly_promising",
                },
                personalityProfile: {
                  problemSolvingStyle: "Analitis & terstruktur",
                  communicationStyle: "Lugas dan jelas",
                  ownershipScore: 85,
                  collaborationScore: 78,
                  composureScore: 84,
                  observedTraits: ["Terstruktur", "Berorientasi solusi"],
                  personalitySummary: "Menunjukkan pola pikir sistematis saat menjelaskan arsitektur.",
                },
                languageCoaching: {
                  grammarScore: 72,
                  vocabularyScore: 76,
                  fluencyScore: 78,
                  grammarCorrections: [
                    {
                      original: "I am use Redis lock",
                      corrected: "I used a Redis distributed lock",
                      explanation: "Use simple past tense for completed project actions and add an article before singular nouns.",
                    },
                  ],
                  vocabularyUpgrades: [
                    {
                      casualPhrase: "handle double request",
                      professionalPhrase: "prevent duplicate concurrent transactions",
                      contextTip: "More precise for backend payment systems.",
                    },
                  ],
                  answerMistakes: [
                    {
                      mistake: "Did not mention lock TTL or failure handling.",
                      betterApproach: "Explain lock expiration (TTL) and database idempotency constraints.",
                    },
                  ],
                  polishedUserAnswer: "I used a Redis distributed lock paired with an idempotency key to prevent duplicate concurrent checkout requests.",
                },
                interviewerResponse: "Pilihan Redis lock menarik. Bagaimana jika Redis failover?",
                nextTurnType: "complete",
                nextQuestion: null,
              }),
          },
        };
      },
    };
  };

  try {
    const result = await evaluateInterviewAnswer({
      question: "Bagaimana mencegah race condition saat checkout?",
      answer: "",
      audioAnswer: {
        data: "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=",
        mimeType: "audio/webm;codecs=opus",
      },
      companyName: "Nusantara Pay",
      jobDescription: "Backend Node.js and Redis engineer.",
      remainingTurns: 0,
      language: "id",
    });

    assert.equal(Array.isArray(capturedInput), true);
    assert.equal(capturedInput[1].inlineData.mimeType, "audio/webm");
    assert.equal(result.transcript, "Saya memakai Redis lock dan idempotency key.");
    assert.equal(result.personalityProfile?.ownershipScore, 85);
    assert.equal(result.languageCoaching?.grammarCorrections[0].corrected, "I used a Redis distributed lock");
    assert.equal(result.hiringEstimate?.recommendation, "strongly_promising");
  } finally {
    GoogleGenerativeAI.prototype.getGenerativeModel = originalGetGenerativeModel;
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  }
});
