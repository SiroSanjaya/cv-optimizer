import { ADVANCED_EXERCISES, ENGLISH_TRACKS, type EnglishLevel, type EnglishTrack, type Exercise } from "../data/englishLessons";

export const LESSON_LENGTH = 5;
export const MAX_HEARTS = 3;

export interface Progress { xp: number; streak: number; lastDay: string }

export interface TrackMatch { track: EnglishTrack; jobTitle: string | null }

/** Urutkan jalur belajar berdasarkan judul lowongan yang disimpan atau dilamar. */
export function matchTracks(jobTitles: string[]): TrackMatch[] {
  return ENGLISH_TRACKS
    .map((track) => {
      const hits = jobTitles.filter((title) => {
        const text = ` ${title.toLowerCase()} `;
        return track.keywords.some((k) => new RegExp(`\\b${k.trim()}\\b`).test(text));
      });
      return { track, jobTitle: hits[0] ?? null, score: hits.length };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ track, jobTitle }) => ({ track, jobTitle }));
}

export function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** true = terakhir dijawab benar, false = salah */
export type History = Record<string, boolean>;

export const exerciseKey = (exercise: Exercise) =>
  exercise.type === "listen" ? exercise.audio : `${exercise.prompt}|${exercise.answer}`;

export function buildLesson(track: EnglishTrack, level: EnglishLevel = "dasar", history: History = {}): Exercise[] {
  const pool = level === "lanjut" ? ADVANCED_EXERCISES[track.id] : track.exercises;
  // yang pernah salah dulu, lalu yang belum pernah muncul, terakhir yang sudah benar
  const rank = (exercise: Exercise) => {
    const result = history[exerciseKey(exercise)];
    return result === false ? 0 : result === undefined ? 1 : 2;
  };
  const picked = shuffle(pool).sort((a, b) => rank(a) - rank(b)).slice(0, LESSON_LENGTH);
  return shuffle(picked).map((exercise) =>
    exercise.type === "arrange" ? exercise : { ...exercise, options: shuffle(exercise.options) }
  );
}

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

export function completeLesson(progress: Progress, xp: number, now = new Date()): Progress {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const streak = progress.lastDay === today
    ? progress.streak
    : progress.lastDay === yesterday ? progress.streak + 1 : 1;
  return { xp: progress.xp + xp, streak, lastDay: today };
}

const historyKey = (userId: string) => `satsetcv_english_history_${userId}`;

export function loadHistory(userId: string): History {
  try {
    return (JSON.parse(localStorage.getItem(historyKey(userId)) ?? "null") as History | null) ?? {};
  } catch {
    return {};
  }
}

export function saveHistory(userId: string, history: History): void {
  try {
    localStorage.setItem(historyKey(userId), JSON.stringify(history));
  } catch {
    // penyimpanan diblokir: riwayat soal tidak disimpan
  }
}

const key = (userId: string) => `satsetcv_english_${userId}`;

export function loadProgress(userId: string): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(key(userId)) ?? "null") as Progress | null;
    if (saved && Number.isFinite(saved.xp) && Number.isFinite(saved.streak)) return saved;
  } catch {
    // data rusak atau penyimpanan diblokir: mulai dari nol
  }
  return { xp: 0, streak: 0, lastDay: "" };
}

export function saveProgress(userId: string, progress: Progress): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(progress));
  } catch {
    // penyimpanan diblokir: progres hanya bertahan selama halaman terbuka
  }
}
