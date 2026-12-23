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

export type EnglishLevel = "dasar" | "lanjut";

export const ADVANCED_EXERCISES: Record<EnglishTrackId, Exercise[]> = {
  business: [
    choice("Menolak rapat dengan sopan:", "I'm afraid I can't make it. Could we find another time?", ["I can't come to the meeting, so please cancel it.", "I don't want to attend this time, sorry about that."], "Tolak, lalu tawarkan alternatif."),
    choice("Mengingatkan atasan soal persetujuan:", "Just a gentle reminder that this is pending your approval.", ["As I said before, you still haven't approved this.", "Please approve this now because I have been waiting."], "\"Gentle reminder\" menagih tanpa menyalahkan."),
    choice("Arti \"Can you loop me in?\"", "Libatkan saya dalam pembahasannya", ["Ulangi pembahasannya dari awal", "Keluarkan saya dari daftar email"], "\"Loop in\" = ikut dilibatkan."),
    choice("\"I'll get back to you by EOD.\" EOD artinya?", "Sebelum jam kerja hari ini selesai", ["Sebelum akhir minggu ini", "Segera setelah rapat selesai"], "EOD = end of day."),
    arrange("Susun: \"Bisakah Anda memperjelas maksudnya?\"", "Could you clarify what you mean", "Setelah \"what\" urutannya subjek lalu kata kerja."),
    arrange("Susun: \"Saya akan menindaklanjutinya besok.\"", "I will follow up on this tomorrow", "\"Follow up on\" = menindaklanjuti."),
    listen("Let's table this until we have more data.", "Menunda bahasan sampai datanya cukup", ["Membuat tabel dari data yang ada", "Memutuskan sekarang tanpa data"], "Di Amerika \"table\" = tunda; di Inggris bisa berarti ajukan."),
    listen("I don't think we're on the same page.", "Pemahaman kita belum sama", ["Kita membuka halaman yang berbeda", "Kita tidak bekerja di tim yang sama"], "\"On the same page\" = sepaham."),
  ],
  remote: [
    choice("Minta bantuan lewat chat tanpa bikin orang menunggu:", "Hi! The export fails with a timeout. Any idea where to check?", ["Hi, are you there? I have a question for you.", "Hello, can I ask something when you have time?"], "Langsung tulis konteks dan pertanyaannya."),
    choice("Arti \"I have a hard stop at three.\"", "Saya harus selesai tepat jam tiga", ["Saya baru bisa mulai jam tiga", "Saya akan kesulitan sekitar jam tiga"], "\"Hard stop\" = batas waktu yang tidak bisa mundur."),
    choice("Koneksimu putus-putus:", "Sorry, you're breaking up. Could you say that again?", ["Sorry, you are broken. Please repeat your voice.", "Your signal is damaged, so talk one more time."], "\"Breaking up\" dipakai untuk suara terputus."),
    choice("Arti \"Let's sync async.\"", "Berbagi kabar lewat tulisan, tanpa rapat", ["Rapat mendadak saat itu juga", "Menyamakan jam kerja semua orang"], "Async = tidak harus online bersamaan."),
    arrange("Susun: \"Saya akan bagikan catatannya setelah rapat.\"", "I will share the notes after the meeting", "Catatan rapat = notes atau minutes."),
    arrange("Susun: \"Bisakah kita geser ke jam yang lebih pagi?\"", "Can we move it to an earlier slot", "\"Slot\" = jatah waktu."),
    listen("Feel free to ping me if anything comes up.", "Silakan hubungi saya kalau ada sesuatu", ["Jangan hubungi saya kalau ada masalah", "Saya akan menghubungimu setiap jam"], "\"Ping\" = kirim pesan singkat."),
    listen("I'm heads down on the report until noon.", "Sedang fokus penuh sampai siang", ["Sedang tidak enak badan sampai siang", "Baru mulai bekerja setelah siang"], "\"Heads down\" = fokus, jangan diganggu."),
  ],
  tech: [
    choice("Tidak setuju di code review:", "I see your point, but this might slow down large queries.", ["I see your point, but your idea is not going to work.", "I understand, but I will just keep my own version."], "Jelaskan dampaknya, bukan orangnya."),
    choice("Arti \"This is out of scope.\"", "Di luar cakupan pekerjaan yang disepakati", ["Di luar kemampuan tim saat ini", "Sudah lewat dari tenggat waktu"], "\"Scope\" = cakupan."),
    choice("Memberi estimasi yang jujur:", "I estimate two days, assuming the API is ready.", ["It will be done soon, please don't worry about it.", "Maybe two days, maybe more, I really can't say."], "Sebutkan asumsi di balik estimasi."),
    choice("Arti \"Let's not reinvent the wheel.\"", "Pakai solusi yang sudah ada", ["Rancang ulang dari nol", "Tunda sampai ada ide baru"], "Idiom umum saat memilih library."),
    arrange("Susun: \"Saya belum bisa mereproduksi bug-nya.\"", "I have not been able to reproduce the bug", "Pola: have not been able to + kata kerja."),
    arrange("Susun: \"Perubahan ini bisa merusak fitur lama.\"", "This change might break existing features", "\"Existing\" = yang sudah ada."),
    listen("It's a quick fix, but we'll need to revisit it.", "Perbaikan sementara yang perlu dikaji lagi", ["Perbaikan permanen yang sudah selesai", "Perbaikan besar yang butuh waktu lama"], "\"Revisit\" = tinjau ulang."),
    listen("Can you walk me through your approach?", "Minta dijelaskan pendekatanmu bertahap", ["Minta ditemani berjalan ke ruangan", "Minta pendekatanmu diganti"], "\"Walk me through\" = jelaskan langkah demi langkah."),
  ],
  customer: [
    choice("Tidak bisa memenuhi permintaan:", "I can't offer a refund, but I can send a replacement today.", ["Refunds are impossible, that is simply our company rule.", "I can't do that, so you need to contact someone else."], "Selalu tawarkan jalan lain."),
    choice("Memastikan masalahnya benar:", "Just to confirm, you were billed but got no receipt?", ["So what you want is money back, is that all of it?", "Are you sure that you really did not get a receipt?"], "Ulangi masalahnya secara netral."),
    choice("Arti \"I'd like to speak to a manager.\"", "Pelanggan minta bicara dengan atasan", ["Pelanggan ingin melamar jadi manajer", "Pelanggan ingin memuji manajer"], "Tanggapi tenang, jangan defensif."),
    choice("Memberi batas waktu yang jelas:", "You'll hear from us within two business days.", ["We will contact you as soon as we are able to.", "Please just wait until our team has some news."], "Angka lebih menenangkan daripada \"secepatnya\"."),
    arrange("Susun: \"Saya mengerti betapa mengecewakannya ini.\"", "I understand how frustrating this must be", "Kalimat empati yang umum."),
    arrange("Susun: \"Izinkan saya menyambungkan Anda ke tim terkait.\"", "Let me transfer you to the right team", "\"Transfer\" = sambungkan."),
    listen("The item arrived damaged and I want a replacement.", "Barang rusak dan minta diganti", ["Barang rusak dan minta uang kembali", "Barang belum datang dan minta dikirim"], "Replacement = ganti barang, refund = uang kembali."),
    listen("I've been waiting on hold for twenty minutes.", "Sudah menunggu di telepon 20 menit", ["Sudah menahan pesanan 20 menit", "Akan menunggu lagi 20 menit"], "\"On hold\" = menunggu di sambungan."),
  ],
  sales: [
    choice("Menawar balik saat diminta diskon:", "We could do 10% off if you commit to a yearly plan.", ["We can give a discount if that makes you buy today.", "Our price is fixed, so please take it or leave it."], "Diskon ditukar dengan komitmen."),
    choice("Arti \"We'll need to run this by legal.\"", "Perlu dicek dulu oleh tim hukum", ["Sudah disetujui tim hukum", "Akan dibawa ke pengadilan"], "\"Run by\" = minta pendapat."),
    choice("Membuka presentasi:", "Today I'll cover three things: the problem, our plan, and cost.", ["Today I will talk about many things, so please listen.", "Okay, I just start now and we will see where it goes."], "Sebutkan agenda di awal."),
    choice("Arti \"They went silent after the quote.\"", "Tidak membalas setelah dikirimi penawaran harga", ["Menolak setelah membaca kutipan", "Langsung setuju tanpa komentar"], "\"Quote\" = penawaran harga."),
    arrange("Susun: \"Apa tantangan terbesar Anda saat ini?\"", "What is your biggest challenge right now", "Pertanyaan pembuka untuk menggali kebutuhan."),
    arrange("Susun: \"Saya akan hubungi lagi minggu depan.\"", "I will reach out again next week", "\"Reach out\" = menghubungi."),
    listen("Let's circle back once your budget is approved.", "Dibahas lagi setelah anggaran disetujui", ["Dibahas sebelum anggaran dibuat", "Dibatalkan karena anggaran ditolak"], "\"Once\" = setelah."),
    listen("That sounds promising, but I need to sleep on it.", "Tertarik, tapi perlu waktu berpikir", ["Tertarik dan setuju sekarang", "Tidak tertarik sama sekali"], "\"Sleep on it\" = pikirkan dulu semalam."),
  ],
};
