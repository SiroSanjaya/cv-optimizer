// Menyusun ulang transkrip dari seluruh hasil speech recognition.
// Sebagian browser (terutama Android) mengirim hasil final yang menumpuk
// ("saya", "saya pernah", ...), jadi bagian yang sama tidak boleh digandakan.
export function mergeSpeechSegments(segments: string[]): string {
  const merged: string[] = [];
  for (const raw of segments) {
    const text = raw.trim();
    if (!text) continue;
    const last = merged[merged.length - 1];
    if (last !== undefined) {
      const a = last.toLowerCase();
      const b = text.toLowerCase();
      if (b === a || b.startsWith(`${a} `)) {
        merged[merged.length - 1] = text;
        continue;
      }
    }
    merged.push(text);
  }
  return merged.join(" ");
}
