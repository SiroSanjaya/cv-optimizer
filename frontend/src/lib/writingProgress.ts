import type { Feedback } from "../components/WritingPractice";

export type WritingHistory = Record<string, { answer: string; feedback: Feedback; passed: boolean }>;

const key = (userId: string) => `satsetcv_english_writing_${userId}`;

export function loadWriting(userId: string): WritingHistory {
  try {
    return (JSON.parse(localStorage.getItem(key(userId)) ?? "null") as WritingHistory | null) ?? {};
  } catch {
    return {};
  }
}

export function saveWriting(userId: string, history: WritingHistory): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(history));
  } catch {
    // penyimpanan diblokir: hasil hanya bertahan selama halaman terbuka
  }
}

export function writingError(err: unknown): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  if (status === 429) return "Batas 10 permintaan AI per 15 menit tercapai. Coba lagi sebentar lagi.";
  if (status === 401) return "Sesi kamu habis. Login ulang dulu ya.";
  if (status === 400) return "Tulisan harus 20 sampai 2000 karakter.";
  return "Belum bisa dinilai. Layanan AI sedang bermasalah, coba lagi nanti.";
}
