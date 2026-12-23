export type EnglishTrackId = "business" | "remote" | "tech" | "customer" | "sales";

export type Exercise =
  | { type: "choice"; prompt: string; options: string[]; answer: string; tip: string }
  | { type: "arrange"; prompt: string; answer: string; tip: string }
  | { type: "listen"; audio: string; options: string[]; answer: string; tip: string };

export interface EnglishTrack {
  id: EnglishTrackId;
  title: string;
  description: string;
  keywords: string[];
  exercises: Exercise[];
}

const choice = (prompt: string, answer: string, wrong: string[], tip: string): Exercise =>
  ({ type: "choice", prompt, answer, options: [answer, ...wrong], tip });
const arrange = (prompt: string, answer: string, tip: string): Exercise =>
  ({ type: "arrange", prompt, answer, tip });
const listen = (audio: string, answer: string, wrong: string[], tip: string): Exercise =>
  ({ type: "listen", audio, answer, options: [answer, ...wrong], tip });

export const ENGLISH_TRACKS: EnglishTrack[] = [
  {
    id: "business",
    title: "Business English Basics",
    description: "Email, meeting, dan sopan santun di kantor.",
    keywords: ["admin", "hr", "finance", "accounting", "manager", "officer", "staff"],
    exercises: [
      choice("Cara paling profesional meminta dokumen lewat email?", "Could you please send me the report by Friday?", ["Send me the report Friday.", "I want the report, send now."], "\"Could you please...\" terdengar sopan tapi tetap jelas."),
      choice("\"Saya lampirkan CV saya.\"", "Please find my CV attached.", ["I attach you my CV here.", "My CV is stick in this email."], "\"Please find ... attached\" adalah frasa email yang lazim."),
      choice("Arti \"Let's circle back on this.\"", "Kita bahas lagi nanti.", ["Kita batalkan saja.", "Kita putuskan sekarang."], "\"Circle back\" berarti kembali membahas."),
      choice("Menyela rapat dengan sopan:", "Sorry to interrupt, may I add something?", ["Stop, I want to talk.", "Wait, you are wrong."], "Awali dengan permintaan maaf singkat."),
      arrange("Susun: \"Terima kasih atas waktu Anda.\"", "Thank you for your time", "Penutup yang aman untuk interview dan email."),
      arrange("Susun: \"Saya menantikan kabar dari Anda.\"", "I look forward to hearing from you", "Setelah \"look forward to\" pakai bentuk -ing."),
      listen("Could we reschedule the meeting to Thursday?", "Meminta rapat dipindah ke Kamis", ["Membatalkan rapat hari Kamis", "Mengundang rapat hari Selasa"], "\"Reschedule\" berarti menjadwalkan ulang."),
      listen("The deadline has been moved up to Monday.", "Tenggat dimajukan ke Senin", ["Tenggat diundur ke Senin", "Tenggat dihapus"], "\"Moved up\" = dimajukan; \"pushed back\" = diundur."),
    ],
  },
  {
    id: "remote",
    title: "Remote Work",
    description: "Stand-up, chat asinkron, dan kerja lintas zona waktu.",
    keywords: ["remote", "hybrid", "distributed", "freelance", "virtual assistant"],
    exercises: [
      choice("Update stand-up yang paling jelas:", "Yesterday I finished the login page. Today I'm testing it. No blockers.", ["I did many things and will do more.", "Still working, as usual."], "Pola: kemarin, hari ini, hambatan."),
      choice("\"I'm OOO until Monday.\" OOO artinya?", "Out of office", ["Only online occasionally", "On our offer"], "Sering dipakai di status chat dan balasan email."),
      choice("Memberi tahu akan terlambat ikut call:", "I'm running five minutes late, please start without me.", ["I late, you wait.", "Five minute more for me come."], "\"Running late\" adalah ungkapan alaminya."),
      choice("Arti \"Can you take this offline?\"", "Bahas terpisah di luar rapat ini", ["Matikan internet", "Hapus dari server"], "Dipakai saat topik terlalu panjang untuk semua peserta."),
      arrange("Susun: \"Bisakah kamu membagikan layarmu?\"", "Could you share your screen", "Berguna di hampir setiap video call."),
      arrange("Susun: \"Kamu masih dalam mode bisu.\"", "I think you are on mute", "Kalimat paling sering muncul di rapat online."),
      listen("I'll keep you posted on the progress.", "Akan terus memberi kabar soal progres", ["Akan mengirim lewat pos", "Akan menunda pekerjaan"], "\"Keep you posted\" = mengabari terus."),
      listen("What time zone are you working in?", "Menanyakan zona waktu kerja", ["Menanyakan jam pulang", "Menanyakan lokasi kantor"], "Penting untuk tim lintas negara."),
    ],
  },
  {
    id: "tech",
    title: "English for Tech",
    description: "Code review, bug, dan diskusi teknis.",
    keywords: ["developer", "engineer", "programmer", "software", "data", "devops", "qa", "frontend", "backend", "it "],
    exercises: [
      choice("Komentar code review yang sopan:", "What do you think about extracting this into a function?", ["This code is bad.", "Change it. Wrong."], "Ajukan sebagai saran atau pertanyaan."),
      choice("Arti \"I'm blocked on the API.\"", "Pekerjaan saya terhambat karena API", ["Saya diblokir dari API", "Saya sedang membuat blok API"], "\"Blocked on\" menunjukkan hal yang ditunggu."),
      choice("Melaporkan bug dengan jelas:", "The app crashes when I upload a PDF. Steps to reproduce are below.", ["App is error, please fix.", "It not work since morning."], "Sebutkan gejala dan cara mengulangnya."),
      choice("Arti \"Let's roll back the release.\"", "Kembalikan ke versi sebelumnya", ["Rilis ulang lebih cepat", "Tambahkan fitur baru"], "\"Roll back\" sering dipakai saat insiden."),
      arrange("Susun: \"Ini berjalan di komputer saya.\"", "It works on my machine", "Klasik, tapi tetap perlu dibuktikan."),
      arrange("Susun: \"Bisakah kamu review pull request saya?\"", "Could you review my pull request", "Permintaan review yang sopan."),
      listen("We need to prioritize the security fix.", "Perbaikan keamanan harus diprioritaskan", ["Perbaikan keamanan bisa ditunda", "Fitur baru harus diprioritaskan"], "\"Prioritize\" = dahulukan."),
      listen("The deployment failed, I'm looking into it.", "Deploy gagal dan sedang diperiksa", ["Deploy sukses dan selesai", "Deploy ditunda minggu depan"], "\"Looking into it\" = sedang menyelidiki."),
    ],
  },
  {
    id: "customer",
    title: "Customer Service English",
    description: "Menjawab keluhan dengan tenang dan profesional.",
    keywords: ["customer", "service", "support", "call center", "helpdesk", "front office"],
    exercises: [
      choice("Menanggapi pelanggan yang kecewa:", "I'm sorry for the trouble. Let me check this for you.", ["It is not my fault.", "Calm down, please."], "Akui masalahnya, lalu tawarkan tindakan."),
      choice("Meminta nomor pesanan:", "May I have your order number, please?", ["Give order number.", "What number you?"], "\"May I have...\" sangat sopan."),
      choice("Arti \"I'll escalate this to my supervisor.\"", "Saya teruskan ke atasan saya", ["Saya abaikan dulu", "Saya selesaikan sendiri"], "\"Escalate\" = menaikkan ke level lebih tinggi."),
      choice("Menutup percakapan:", "Is there anything else I can help you with?", ["Finished? Okay bye.", "You have more problem?"], "Penutup standar layanan pelanggan."),
      arrange("Susun: \"Mohon tunggu sebentar.\"", "Please hold on for a moment", "Dipakai saat perlu mengecek data."),
      arrange("Susun: \"Terima kasih atas kesabaran Anda.\"", "Thank you for your patience", "Lebih positif daripada meminta maaf berkali-kali."),
      listen("I was charged twice for the same order.", "Pelanggan ditagih dua kali", ["Pelanggan belum membayar", "Pesanan datang dua kali"], "\"Charged\" = ditagih."),
      listen("Could you tell me when my refund will arrive?", "Menanyakan kapan dana kembali", ["Menanyakan kapan barang dikirim", "Meminta tukar barang"], "\"Refund\" = pengembalian dana."),
    ],
  },
  {
    id: "sales",
    title: "Sales & Marketing English",
    description: "Presentasi, follow-up, dan negosiasi.",
    keywords: ["sales", "marketing", "business development", "account executive", "social media", "content"],
    exercises: [
      choice("Follow-up yang tidak memaksa:", "Just checking in to see if you have any questions.", ["Why you not reply?", "Buy today or never."], "\"Just checking in\" terdengar ramah."),
      choice("Arti \"What's your budget range?\"", "Berapa kisaran anggaran Anda?", ["Berapa harga produk kami?", "Kapan Anda membayar?"], "Pertanyaan kualifikasi yang umum."),
      choice("Menanggapi \"It's too expensive.\"", "I understand. Which features matter most to you?", ["No, it is cheap.", "Then don't buy."], "Gali kebutuhan sebelum bicara diskon."),
      choice("Arti \"conversion rate\"", "Persentase yang melakukan aksi, misalnya membeli", ["Nilai tukar mata uang", "Kecepatan internet"], "Metrik dasar pemasaran."),
      arrange("Susun: \"Bisakah kita jadwalkan demo singkat?\"", "Can we schedule a quick demo", "Ajakan langkah berikutnya yang ringan."),
      arrange("Susun: \"Saya akan kirim proposalnya besok.\"", "I will send the proposal tomorrow", "Janji yang jelas membangun kepercayaan."),
      listen("We exceeded our quarterly target by ten percent.", "Target kuartal terlampaui 10 persen", ["Target kuartal kurang 10 persen", "Target tahunan tercapai"], "\"Exceed\" = melampaui."),
      listen("Who else is involved in this decision?", "Menanyakan siapa lagi yang ikut memutuskan", ["Menanyakan siapa pesaingnya", "Menanyakan siapa yang membayar"], "Penting untuk mengenali pengambil keputusan."),
    ],
  },
];
