import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { loadWriting, saveWriting, writingError } from "../lib/writingProgress";

interface Scenario { id: string; title: string; type: string; level: string; brief: string }
export interface Feedback {
  score: number; grammar: number; tone: number; clarity: number; summary: string; improved: string;
  corrections: { original: string; corrected: string; explanation: string }[];
}

interface Props { userId: string; level: string; onPass: (xp: number) => void }

export function WritingPractice({ userId, level, onPass }: Props) {
  const [saved, setSaved] = useState(() => loadWriting(userId));
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [active, setActive] = useState<Scenario | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get<{ scenarios: Scenario[] }>("/api/cv/english/scenarios")
      .then((res) => setScenarios(res.data.scenarios))
      .catch(() => setError("Latihan menulis belum bisa dimuat."));
  }, []);

  const open = (scenario: Scenario | null) => {
    setActive(scenario); setError("");
    const last = scenario ? saved[scenario.id] : undefined;
    setAnswer(last?.answer ?? ""); setFeedback(last?.feedback ?? null);
  };

  const submit = async () => {
    setLoading(true); setError("");
    try {
      const res = await api.post<{ feedback: Feedback }>("/api/cv/english/writing", { scenarioId: active?.id, answer });
      const result = res.data.feedback;
      setFeedback(result);
      if (!active) return;
      const passedBefore = saved[active.id]?.passed ?? false;
      const passed = result.score >= 60;
      const next = { ...saved, [active.id]: { answer, feedback: result, passed: passed || passedBefore } };
      setSaved(next);
      saveWriting(userId, next);
      // XP hanya sekali per skenario; streak tetap jalan kalau latihannya lulus
      if (passed) onPass(passedBefore ? 0 : 20);
    } catch (err) {
      setError(writingError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mt-8 space-y-3">
      <h2 className="font-serif text-xl font-bold text-ink">Latihan Nulis Email & Chat</h2>
      {error && <p role="alert" className="text-sm text-rust">{error}</p>}

      {!active && scenarios.filter((s) => s.level === level).map((s) => (
        <button key={s.id} type="button" onClick={() => open(s)} className="block w-full rounded-2xl border border-line bg-paper-raised p-4 text-left hover:border-forest">
          <span className="block font-bold text-ink">{s.title}</span>
          <span className="block text-sm text-ink-soft">
            {s.type}{saved[s.id] ? ` · skor terakhir ${saved[s.id].feedback.score}` : ""}
          </span>
        </button>
      ))}

      {active && (
        <div className="space-y-3 rounded-2xl border border-line bg-paper-raised p-4">
          <p className="text-sm text-ink">{active.brief}</p>
          <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={2000} rows={7} aria-label="Jawabanmu dalam bahasa Inggris" placeholder="Tulis dalam bahasa Inggris (minimal 20 karakter)" className="w-full rounded-xl border border-line bg-paper p-3 text-sm text-ink" />
          <p className="text-xs text-ink-soft">Tulisanmu dikirim ke AI untuk dinilai. Jangan masukkan data pribadi atau rahasia kantor.</p>
          <button type="button" onClick={submit} disabled={loading || answer.trim().length < 20} className="w-full rounded-full bg-forest px-5 py-3 text-sm font-bold text-white disabled:opacity-40">
            {loading ? "Menilai..." : "Nilai tulisanku"}
          </button>
          {feedback && (
            <div className="space-y-2 text-sm text-ink">
              <p className="font-bold">Skor {feedback.score}/100 · Grammar {feedback.grammar} · Nada {feedback.tone} · Kejelasan {feedback.clarity}</p>
              <p>{feedback.summary}</p>
              {feedback.corrections.map((c, i) => (
                <p key={i}><s>{c.original}</s> → <b>{c.corrected}</b><br /><span className="text-ink-soft">{c.explanation}</span></p>
              ))}
              <p className="whitespace-pre-wrap rounded-xl bg-forest-tint p-3">{feedback.improved}</p>
              <p className="text-xs text-ink-soft">Penilaian AI bisa keliru.</p>
            </div>
          )}
          <button type="button" onClick={() => open(null)} className="w-full py-2 text-sm font-bold text-forest">Pilih skenario lain</button>
        </div>
      )}
    </section>
  );
}
