import { useEffect, useMemo, useState } from "react";
import { Flame, Heart, Star, Volume2, X } from "lucide-react";
import { Header } from "../components/Header";
import { useAuth } from "../context/AuthContextValue";
import { getApplications, getSavedJobs } from "../lib/api";
import { WritingPractice } from "../components/WritingPractice";
import type { EnglishLevel, EnglishTrack, Exercise } from "../data/englishLessons";
import {
  MAX_HEARTS, buildLesson, completeLesson, loadProgress, matchTracks, saveProgress, shuffle,
  exerciseKey, loadHistory, saveHistory,
} from "../lib/englishProgress";

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}

function Question({ exercise, onAnswer }: { exercise: Exercise; onAnswer: (correct: boolean) => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const [selected, setSelected] = useState("");
  const [checked, setChecked] = useState(false);
  const words = useMemo(
    () => (exercise.type === "arrange" ? shuffle(exercise.answer.split(" ")) : []),
    [exercise]
  );
  const response = exercise.type === "arrange" ? picked.map((i) => words[i]).join(" ") : selected;
  const correct = response === exercise.answer;

  return (
    <div className="space-y-4">
      {exercise.type === "listen" ? (
        <div>
          <h2 className="font-serif text-xl font-bold text-ink">Dengarkan, lalu pilih artinya</h2>
          <button type="button" onClick={() => speak(exercise.audio)} className="mt-3 inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-sm font-bold text-white">
            <Volume2 className="h-4 w-4" /> Putar audio
          </button>
          {checked && <p className="mt-2 text-sm text-ink-soft">“{exercise.audio}”</p>}
        </div>
      ) : (
        <h2 className="font-serif text-xl font-bold text-ink">{exercise.prompt}</h2>
      )}

      {exercise.type === "arrange" ? (
        <>
          <div className="flex min-h-14 flex-wrap gap-2 rounded-xl border-2 border-dashed border-line p-3">
            {picked.map((i) => (
              <button key={i} type="button" disabled={checked} onClick={() => setPicked(picked.filter((x) => x !== i))} className="rounded-lg border border-forest bg-forest-tint px-3 py-1.5 text-sm font-semibold text-forest">
                {words[i]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {words.map((word, i) => (
              <button key={i} type="button" disabled={checked || picked.includes(i)} onClick={() => setPicked([...picked, i])} className="rounded-lg border border-line bg-paper-raised px-3 py-1.5 text-sm text-ink disabled:opacity-30">
                {word}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-2">
          {exercise.options.map((option) => (
            <button key={option} type="button" disabled={checked} aria-pressed={selected === option} onClick={() => setSelected(option)} className={`block w-full rounded-xl border-2 px-4 py-3 text-left text-sm ${selected === option ? "border-forest bg-forest-tint" : "border-line bg-paper-raised"}`}>
              {option}
            </button>
          ))}
        </div>
      )}

      {checked && (
        <div role="status" className={`rounded-xl px-4 py-3 text-sm ${correct ? "bg-forest-tint text-forest" : "bg-rust-tint text-rust"}`}>
          <p className="font-bold">{correct ? "Benar!" : `Belum tepat. Jawabannya: ${exercise.answer}`}</p>
          <p className="mt-1">{exercise.tip}</p>
        </div>
      )}

      <button type="button" disabled={!response} onClick={() => (checked ? onAnswer(correct) : setChecked(true))} className="w-full rounded-full bg-forest px-5 py-3 text-sm font-bold text-white disabled:opacity-40">
        {checked ? "Lanjut" : "Cek jawaban"}
      </button>
    </div>
  );
}

export function EnglishPage() {
  const { user } = useAuth();
  const userId = user?.id ?? "guest";
  const [progress, setProgress] = useState(() => loadProgress(userId));
  const [jobTitles, setJobTitles] = useState<string[]>([]);
  const [track, setTrack] = useState<EnglishTrack | null>(null);
  const [lesson, setLesson] = useState<Exercise[]>([]);
  const [index, setIndex] = useState(0);
  const [hearts, setHearts] = useState(MAX_HEARTS);
  const [score, setScore] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([getSavedJobs(), getApplications()]).then(([saved, applied]) => {
      if (!active) return;
      const titles = [
        ...(saved.status === "fulfilled" ? saved.value.map((job) => `${job.title} ${job.type ?? ""} ${job.location ?? ""}`) : []),
        ...(applied.status === "fulfilled" ? (applied.value ?? []).map((app) => app.position ?? "") : []),
      ];
      setJobTitles(titles.map((t) => t.trim()).filter(Boolean));
    });
    return () => { active = false; };
  }, []);

  const [level, setLevel] = useState<EnglishLevel>("dasar");
  const matches = useMemo(() => matchTracks(jobTitles), [jobTitles]);
  const finished = track !== null && (index >= lesson.length || hearts <= 0);

  const start = (next: EnglishTrack) => {
    setTrack(next);
    setLesson(buildLesson(next, level, loadHistory(userId)));
    setIndex(0);
    setHearts(MAX_HEARTS);
    setScore(0);
  };

  const answer = (correct: boolean) => {
    saveHistory(userId, { ...loadHistory(userId), [exerciseKey(lesson[index])]: correct });
    const nextScore = score + (correct ? 1 : 0);
    const nextHearts = hearts - (correct ? 0 : 1);
    setScore(nextScore);
    setHearts(nextHearts);
    setIndex(index + 1);
    if (index + 1 >= lesson.length && nextHearts > 0) {
      const updated = completeLesson(progress, nextScore * 10);
      setProgress(updated);
      saveProgress(userId, updated);
    }
  };

  return (
    <div className="min-h-screen bg-paper">
      <Header />
      <main className="mx-auto w-full max-w-xl px-4 py-6 pb-28">
        <div className="mb-5 flex items-center justify-between">
          <h1 className="font-serif text-2xl font-bold text-ink">English Practice</h1>
          <div className="flex gap-3 text-sm font-bold text-ink">
            <span className="inline-flex items-center gap-1"><Flame className="h-4 w-4 text-rust" />{progress.streak} hari</span>
            <span className="inline-flex items-center gap-1"><Star className="h-4 w-4 text-forest" />{progress.xp} XP</span>
          </div>
        </div>

        {!track && (
          <div className="space-y-3">
            <p className="text-sm text-ink-soft">
              5 soal per latihan. Urutannya disesuaikan dengan lowongan yang kamu simpan atau lamar.
            </p>
            <div className="flex gap-2">
              {(["dasar", "lanjut"] as const).map((item) => (
                <button key={item} type="button" aria-pressed={level === item} onClick={() => setLevel(item)} className={`rounded-full border-2 px-5 py-2 text-sm font-bold capitalize ${level === item ? "border-forest bg-forest text-white" : "border-line bg-paper-raised text-ink"}`}>
                  {item}
                </button>
              ))}
            </div>
            {matches.map(({ track: item, jobTitle }) => (
              <button key={item.id} type="button" onClick={() => start(item)} className="block w-full rounded-2xl border border-line bg-paper-raised p-4 text-left shadow-sm hover:border-forest">
                <span className="block font-bold text-ink">{item.title}</span>
                <span className="block text-sm text-ink-soft">{item.description}</span>
                {jobTitle && (
                  <span className="mt-2 inline-block rounded-full bg-forest-tint px-2.5 py-1 text-xs font-bold text-forest">
                    Cocok untuk: {jobTitle}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {!track && (
          <WritingPractice
            key={userId}
            userId={userId}
            level={level}
            onPass={(xp) => {
              const updated = completeLesson(loadProgress(userId), xp);
              setProgress(updated);
              saveProgress(userId, updated);
            }}
          />
        )}

        {track && !finished && (
          <>
            <div className="mb-5 flex items-center gap-3">
              <button type="button" aria-label="Keluar dari latihan" onClick={() => setTrack(null)}><X className="h-5 w-5 text-ink-soft" /></button>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-line">
                <div className="h-full bg-forest transition-all" style={{ width: `${(index / lesson.length) * 100}%` }} />
              </div>
              <span className="inline-flex items-center gap-1 text-sm font-bold text-rust"><Heart className="h-4 w-4 fill-current" />{hearts}</span>
            </div>
            <Question key={`${track.id}-${index}`} exercise={lesson[index]} onAnswer={answer} />
          </>
        )}

        {track && finished && (
          <div className="rounded-2xl border border-line bg-paper-raised p-6 text-center">
            <h2 className="font-serif text-xl font-bold text-ink">{hearts > 0 ? "Latihan selesai!" : "Nyawa habis"}</h2>
            <p className="mt-2 text-sm text-ink-soft">
              {hearts > 0 ? `Benar ${score} dari ${lesson.length}. +${score * 10} XP` : "Coba lagi, XP dan streak belum bertambah."}
            </p>
            <button type="button" onClick={() => start(track)} className="mt-4 w-full rounded-full bg-forest px-5 py-3 text-sm font-bold text-white">Latihan lagi</button>
            <button type="button" onClick={() => setTrack(null)} className="mt-2 w-full px-5 py-2 text-sm font-bold text-forest">Pilih topik lain</button>
          </div>
        )}
      </main>
    </div>
  );
}
