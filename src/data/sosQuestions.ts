import { QuestionItem } from '../types';
import { SOS_EXACT_RAW } from './sosCurriculum';

interface RawSosQuestion {
  q: string;
  k: string;
  o: [string, string, string, string];
  a: number;
}

export const SOAL_SOS: RawSosQuestion[] = [
  // BAB A (Langkah 1-6)
  {
    q: 'Langkah 1 SOS: Apa yang pertama dilakukan saat tamu datang?',
    k: 'A - KEDATANGAN & PENYAMBUTAN TAMU',
    o: ['Menyambut Tamu', 'Memberikan Menu', 'Menanyakan Member Justus', 'Menyerahkan Bill'],
    a: 0,
  },
  {
    q: 'Langkah 2 SOS: Setelah menyambut tamu, apa yang ditanyakan?',
    k: 'A - KEDATANGAN & PENYAMBUTAN TAMU',
    o: ['Menawarkan Dessert/Coffee/Tea', 'Menanyakan Reservasi', 'Mengulang Pesanan', 'Menyiapkan Peralatan Saji'],
    a: 1,
  },
  {
    q: 'Langkah 3 SOS: Setelah menanyakan reservasi, langkah berikutnya adalah?',
    k: 'A - KEDATANGAN & PENYAMBUTAN TAMU',
    o: ['Mengambil Kembali Menu', 'Memasukan Pesanan Ke Sistem POS', 'Mengantarkan Tamu Ke Meja', 'Menyajikan Minuman'],
    a: 2,
  },
  {
    q: 'Langkah 4 SOS: Setibanya tamu di meja, apa tindakan staff selanjutnya?',
    k: 'A - KEDATANGAN & PENYAMBUTAN TAMU',
    o: ['Mempersilakan Tamu Duduk', 'Menyampaikan Promo Bank', 'Menawarkan Menu Pembuka', 'Meminta Feedback Tamu'],
    a: 0,
  },
  {
    q: 'Langkah 5 SOS: Setelah mempersilakan tamu duduk, staff langsung melakukan?',
    k: 'A - KEDATANGAN & PENYAMBUTAN TAMU',
    o: ['Menanyakan Data Member', 'Memberikan Menu', 'Menyampaikan Waktu Penyajian', 'Menyajikan Menu Pembuka'],
    a: 1,
  },
  {
    q: 'Langkah 6 SOS: Apa langkah penutup pada Bab A (Kedatangan & Penyambutan Tamu)?',
    k: 'A - KEDATANGAN & PENYAMBUTAN TAMU',
    o: ['Mengulang Pesanan', 'Menawarkan Bantuan', 'Memperkenalkan Diri', 'Menanyakan Reservasi'],
    a: 2,
  },

  // BAB B (Langkah 7-9)
  {
    q: 'Langkah 7 SOS: Setelah memperkenalkan diri, apa yang pertama ditanyakan di Bab B?',
    k: 'B - JUSTUS MEMBERSHIP & INFORMASI PROMO',
    o: ['Menanyakan Member Justus', 'Menyajikan Minuman', 'Memberikan Menu', 'Menyiapkan Peralatan Saji'],
    a: 0,
  },
  {
    q: 'Langkah 8 SOS: Setelah menanyakan Member Justus, informasi promo pertama yang disampaikan adalah?',
    k: 'B - JUSTUS MEMBERSHIP & INFORMASI PROMO',
    o: ['Menanyakan Data Member', 'Menyampaikan Promo Bank', 'Menawarkan Dessert/Coffee/Tea', 'Mengambil Kembali Menu'],
    a: 1,
  },
  {
    q: 'Langkah 9 SOS: Informasi promo lanjutan setelah promo bank pada Bab B adalah?',
    k: 'B - JUSTUS MEMBERSHIP & INFORMASI PROMO',
    o: ['Mengantarkan Tamu Ke Meja', 'Memasukan Pesanan Ke Sistem POS', 'Menyampaikan Promo / NPD', 'Melakukan Table Visit & Memastikan Kepuasan Tamu'],
    a: 2,
  },

  // BAB C (Langkah 10-13)
  {
    q: 'Langkah 10 SOS: Apa langkah awal saat memasuki tahap Membuat Pesanan & Penjualan?',
    k: 'C - MEMBUAT PESANAN & PENJUALAN',
    o: ['Mencatat Pesanan & Memberikan Rekomendasi', 'Menyajikan Menu Utama', 'Memeriksa Ulang Checkmark & Memproses Pembayaran', 'Menanyakan Reservasi'],
    a: 0,
  },
  {
    q: 'Langkah 11 SOS: Dalam membuat pesanan dan penjualan, setelah mencatat pesanan & rekomendasi staff melakukan?',
    k: 'C - MEMBUAT PESANAN & PENJUALAN',
    o: ['Mengambil Kembali Menu', 'Menawarkan Menu Pembuka', 'Menyampaikan Promo Bank', 'Membersihkan Alat Saji/Makan Menu Pembuka Yang Telah Selesai'],
    a: 1,
  },
  {
    q: 'Langkah 12 SOS: Setelah menawarkan menu pembuka, langkah suggestive selling berikutnya adalah?',
    k: 'C - MEMBUAT PESANAN & PENJUALAN',
    o: ['Mempersilakan Tamu Duduk', 'Menyajikan Menu Pembuka', 'Menawarkan Minuman & Menambah Penjualan', 'Meminta Feedback Tamu'],
    a: 2,
  },
  {
    q: 'Langkah 13 SOS: Apa langkah terakhir pada Bab C untuk memastikan ketepatan pesanan?',
    k: 'C - MEMBUAT PESANAN & PENJUALAN',
    o: ['Mengulang Pesanan', 'Memberikan Bill / Struk Pembayaran', 'Menyiapkan Peralatan Saji', 'Menyampaikan Promo / NPD'],
    a: 0,
  },

  // BAB D (Langkah 14-17)
  {
    q: 'Langkah 14 SOS: Pada Bab D (Data Member & Konfirmasi Pesanan), langkah pertama yang dilakukan adalah?',
    k: 'D - DATA MEMBER & KONFIRMASI PESANAN',
    o: ['Menanyakan Data Member', 'Memasukan Pesanan Ke Sistem POS', 'Menyajikan Minuman', 'Menawarkan Dessert/Coffee/Tea'],
    a: 0,
  },
  {
    q: 'Langkah 15 SOS: Setelah menanyakan data member, informasi estimasi apa yang disampaikan kepada tamu?',
    k: 'D - DATA MEMBER & KONFIRMASI PESANAN',
    o: ['Menyampaikan Promo Bank', 'Menyampaikan Waktu Penyajian', 'Mengantarkan Tamu Hingga Pintu Keluar', 'Memberikan Tanda Checkmark Untuk Pesanan Menu Utama'],
    a: 1,
  },
  {
    q: 'Langkah 16 SOS: Setelah menyampaikan waktu penyajian, apa yang ditawarkan kepada tamu sebelum meninggalkan meja?',
    k: 'D - DATA MEMBER & KONFIRMASI PESANAN',
    o: ['Menawarkan Menu Pembuka', 'Menawarkan Dessert/Coffee/Tea', 'Menawarkan Bantuan', 'Memperkenalkan Diri'],
    a: 2,
  },
  {
    q: 'Langkah 17 SOS: Apa langkah penutup pada Bab D setelah seluruh pesanan dikonfirmasi?',
    k: 'D - DATA MEMBER & KONFIRMASI PESANAN',
    o: ['Mengambil Kembali Menu', 'Memberikan Menu', 'Menyajikan Menu Utama', 'Meminta Feedback Tamu'],
    a: 0,
  },

  // BAB E (Langkah 18-20)
  {
    q: 'Langkah 18 SOS: Apa langkah pertama pada Bab E (Proses Pesanan & Persiapan Set Up Alat Saji)?',
    k: 'E - PROSES PESANAN & PERSIAPAN SET UP ALAT SAJI',
    o: ['Memasukan Pesanan Ke Sistem POS', 'Menanyakan Reservasi', 'Mengucapkan Terima Kasih', 'Menyajikan Menu Pembuka'],
    a: 0,
  },
  {
    q: 'Langkah 19 SOS: Setelah memasukan pesanan ke sistem POS, apa persiapan yang dilakukan di meja?',
    k: 'E - PROSES PESANAN & PERSIAPAN SET UP ALAT SAJI',
    o: ['Menanyakan Member Justus', 'Menyiapkan Peralatan Saji', 'Mengulang Pesanan', 'Melakukan Table Visit & Memastikan Kepuasan Tamu'],
    a: 1,
  },
  {
    q: 'Langkah 20 SOS: Apa langkah ke-3 pada Bab E terkait captain order / slip meja?',
    k: 'E - PROSES PESANAN & PERSIAPAN SET UP ALAT SAJI',
    o: ['Memberikan Bill / Struk Pembayaran', 'Menyampaikan Promo / NPD', 'Meletakan Checkmark & Meminta Tamu Memeriksa Kembali Pesanan', 'Membersihkan Alat Saji/Makan Menu Utama Yang Telah Selesai'],
    a: 2,
  },

  // BAB F (Langkah 21-23)
  {
    q: 'Langkah 21 SOS: Apa langkah pertama dalam Bab F (Penyajian Minuman)?',
    k: 'F - PENYAJIAN MINUMAN',
    o: ['Menyajikan Minuman', 'Menawarkan Minuman & Menambah Penjualan', 'Mengambil Kembali Menu', 'Menyampaikan Waktu Penyajian'],
    a: 0,
  },
  {
    q: 'Langkah 22 SOS: Setelah meletakkan minuman di meja tamu, apa ucapan pelayanan yang wajib dilakukan?',
    k: 'F - PENYAJIAN MINUMAN',
    o: ['Memperkenalkan Diri', 'Mempersilakan Tamu Menikmati Minuman', 'Menanyakan Data Member', 'Memeriksa Ulang Checkmark & Memproses Pembayaran'],
    a: 1,
  },
  {
    q: 'Langkah 23 SOS: Apa tindakan administratif di meja setelah minuman disajikan kepada tamu?',
    k: 'F - PENYAJIAN MINUMAN',
    o: ['Menyiapkan Peralatan Saji', 'Meminta Feedback Tamu', 'Memberikan Tanda Checkmark Untuk Minuman Yang Telah Disajikan', 'Menawarkan Bantuan'],
    a: 2,
  },

  // BAB G (Langkah 24-27)
  {
    q: 'Langkah 24 SOS: Apa langkah pertama pada Bab G (Penyajian Menu Pembuka)?',
    k: 'G - PENYAJIAN MENU PEMBUKA',
    o: ['Menyajikan Menu Pembuka', 'Menawarkan Menu Pembuka', 'Menyajikan Menu Utama', 'Mempersilakan Tamu Duduk'],
    a: 0,
  },
  {
    q: 'Langkah 25 SOS: Setelah menyajikan menu pembuka, kalimat sopan apa yang diucapkan kepada tamu?',
    k: 'G - PENYAJIAN MENU PEMBUKA',
    o: ['Mengulang Pesanan', 'Mempersilakan Tamu Menikmati Menu Pembukan', 'Menyampaikan Promo Bank', 'Mengantarkan Tamu Ke Meja'],
    a: 1,
  },
  {
    q: 'Langkah 26 SOS: Setelah mempersilakan tamu menikmati menu pembuka, apa tindakan selanjutnya pada slip meja?',
    k: 'G - PENYAJIAN MENU PEMBUKA',
    o: ['Memasukan Pesanan Ke Sistem POS', 'Menanyakan Member Justus', 'Memberikan Tanda Checkmark Untuk Menu Pembuka', 'Mengucapkan Terima Kasih'],
    a: 2,
  },
  {
    q: 'Langkah 27 SOS: Apa langkah penutup pada Bab G setelah tamu selesai menyantap hidangan pembuka?',
    k: 'G - PENYAJIAN MENU PEMBUKA',
    o: ['Membersihkan Alat Saji/Makan Menu Pembuka Yang Telah Selesai', 'Membersihkan Alat Saji/Makan Menu Utama Yang Telah Selesai', 'Mengambil Kembali Menu', 'Menawarkan Dessert/Coffee/Tea'],
    a: 0,
  },

  // BAB H (Langkah 28-33)
  {
    q: 'Langkah 28 SOS: Apa langkah pertama pada Bab H (Penyajian Menu Utama)?',
    k: 'H - PENYAJIAN MENU UTAMA',
    o: ['Menyajikan Menu Utama', 'Menyajikan Minuman', 'Mencatat Pesanan & Memberikan Rekomendasi', 'Menanyakan Reservasi'],
    a: 0,
  },
  {
    q: 'Langkah 29 SOS: Pada Bab H, bagaimana prosedur komunikasi apabila tingkat kematangan steak berbeda atau perlu penyesuaian?',
    k: 'H - PENYAJIAN MENU UTAMA',
    o: ['Menyampaikan Waktu Penyajian', 'Menyampaikan Tingkat Kematangan Steak Apabila Tidak Sesuai Pesanan', 'Menawarkan Menu Pembuka', 'Memberikan Bill / Struk Pembayaran'],
    a: 1,
  },
  {
    q: 'Langkah 30 SOS: Setelah menyajikan main course, apa langkah pemeriksaan kelengkapan order di meja?',
    k: 'H - PENYAJIAN MENU UTAMA',
    o: ['Menanyakan Data Member', 'Memperkenalkan Diri', 'Melakukan Konfirmasi Seluruh Pesanan Tamu', 'Memastikan Tidak Ada Barang Tamu Yang Tertinggal'],
    a: 2,
  },
  {
    q: 'Langkah 31 SOS: Setelah mengonfirmasi seluruh pesanan main course, apa yang diucapkan staff?',
    k: 'H - PENYAJIAN MENU UTAMA',
    o: ['Mempersilakan Tamu Menikmati Menu Utama', 'Mempersilakan Tamu Menikmati Minuman', 'Mempersilakan Tamu Duduk', 'Meminta Feedback Tamu'],
    a: 0,
  },
  {
    q: 'Langkah 32 SOS: Setelah mempersilakan tamu menikmati menu utama, apa yang ditawarkan kepada tamu?',
    k: 'H - PENYAJIAN MENU UTAMA',
    o: ['Menawarkan Dessert/Coffee/Tea', 'Menawarkan Bantuan Atau Kebutuhan Tambahan', 'Menawarkan Menu Pembuka', 'Menyampaikan Promo / NPD'],
    a: 1,
  },
  {
    q: 'Langkah 33 SOS: Apa langkah terakhir pada Bab H (Penyajian Menu Utama)?',
    k: 'H - PENYAJIAN MENU UTAMA',
    o: ['Memberikan Menu', 'Mengulang Pesanan', 'Memberikan Tanda Checkmark Untuk Pesanan Menu Utama', 'Melakukan Table Visit & Memastikan Kepuasan Tamu'],
    a: 2,
  },

  // BAB I (Langkah 34)
  {
    q: 'Langkah 34 SOS: Apa tindakan utama pada Bab I (Memastikan Pengalaman Tamu)?',
    k: 'I - MEMASTIKAN PENGALAMAN TAMU',
    o: ['Melakukan Table Visit & Memastikan Kepuasan Tamu', 'Menyiapkan Peralatan Saji', 'Memasukan Pesanan Ke Sistem POS', 'Menanyakan Reservasi'],
    a: 0,
  },

  // BAB J (Langkah 35-36)
  {
    q: 'Langkah 35 SOS: Apa langkah pertama pada Bab J (Clear Up & Dessert)?',
    k: 'J - CLEAR UP & DESSERT',
    o: ['Membersihkan Alat Saji/Makan Menu Pembuka Yang Telah Selesai', 'Membersihkan Alat Saji/Makan Menu Utama Yang Telah Selesai', 'Mengambil Kembali Menu', 'Memeriksa Ulang Checkmark & Memproses Pembayaran'],
    a: 1,
  },
  {
    q: 'Langkah 36 SOS: Setelah membersihkan peralatan makan menu utama, apa yang ditawarkan di Bab J?',
    k: 'J - CLEAR UP & DESSERT',
    o: ['Menawarkan Menu Pembuka', 'Menawarkan Bantuan', 'Menawarkan Dessert/Coffee/Tea', 'Menyampaikan Promo Bank'],
    a: 2,
  },

  // BAB K (Langkah 37)
  {
    q: 'Langkah 37 SOS: Apa langkah utama pada Bab K (Feedback Tamu)?',
    k: 'K - FEEDBACK TAMU',
    o: ['Meminta Feedback Tamu', 'Menanyakan Member Justus', 'Mengulang Pesanan', 'Menyajikan Minuman'],
    a: 0,
  },

  // BAB L (Langkah 38-42)
  {
    q: 'Langkah 38 SOS: Apa langkah pertama pada Bab L (Pembayaran & Tamu Meninggalkan Restoran)?',
    k: 'L - PEMBAYARAN & TAMU MENINGGALKAN RESTORAN',
    o: ['Memeriksa Ulang Checkmark & Memproses Pembayaran', 'Memberikan Menu', 'Menyambut Tamu', 'Menyampaikan Waktu Penyajian'],
    a: 0,
  },
  {
    q: 'Langkah 39 SOS: Setelah memeriksa ulang checkmark dan memproses pembayaran, apa yang diserahkan kepada tamu?',
    k: 'L - PEMBAYARAN & TAMU MENINGGALKAN RESTORAN',
    o: ['Mengambil Kembali Menu', 'Memberikan Bill / Struk Pembayaran', 'Memberikan Tanda Checkmark Untuk Menu Pembuka', 'Menyiapkan Peralatan Saji'],
    a: 1,
  },
  {
    q: 'Langkah 40 SOS: Setelah menyelesaikan transaksi pembayaran, sikap keramahan apa yang diucapkan staff?',
    k: 'L - PEMBAYARAN & TAMU MENINGGALKAN RESTORAN',
    o: ['Memperkenalkan Diri', 'Menanyakan Data Member', 'Mengucapkan Terima Kasih', 'Menawarkan Bantuan Atau Kebutuhan Tambahan'],
    a: 2,
  },
  {
    q: 'Langkah 41 SOS: Sebelum tamu beranjak keluar restoran, pemeriksaan penting apa yang dilakukan staff?',
    k: 'L - PEMBAYARAN & TAMU MENINGGALKAN RESTORAN',
    o: ['Memastikan Tidak Ada Barang Tamu Yang Tertinggal', 'Memasukan Pesanan Ke Sistem POS', 'Menawarkan Minuman & Menambah Penjualan', 'Melakukan Konfirmasi Seluruh Pesanan Tamu'],
    a: 0,
  },
  {
    q: 'Langkah 42 SOS: Apa langkah penutup terakhir (Langkah 42 SOS) saat tamu pulang?',
    k: 'L - PEMBAYARAN & TAMU MENINGGALKAN RESTORAN',
    o: ['Mengantarkan Tamu Ke Meja', 'Mengantarkan Tamu Hingga Pintu Keluar', 'Mempersilakan Tamu Duduk', 'Meminta Feedback Tamu'],
    a: 1,
  },
];

// Build typed QuestionItem[] mapped directly to the 42 SOS steps
const flatSosSteps = SOS_EXACT_RAW.flatMap((ch) =>
  ch.items.map((item) => ({
    bab: ch.b,
    babTitle: ch.t,
    stepTitle: item,
  }))
);

export const SOAL_SOS_QUESTIONS: QuestionItem[] = SOAL_SOS.map((item, idx) => {
  const stepMeta = flatSosSteps[idx];
  return {
    id: `sos-${idx + 1}`,
    category: 'SOS General Service',
    topic: item.k,
    question: item.q,
    options: item.o,
    correctIndex: item.a,
    explanation: stepMeta
      ? `Sesuai SOS Bab ${stepMeta.bab} (${stepMeta.babTitle}), Langkah ${idx + 1} adalah: ${stepMeta.stepTitle}.`
      : `Kunci jawaban SOS: ${item.o[item.a]}.`,
    targetRole: 'All',
  };
});
