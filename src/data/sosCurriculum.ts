export interface SosStepItem {
  code: string;
  title: string;
}

export interface SosChapter {
  bab: string;
  title: string;
  items: SosStepItem[];
}

export const SOS_LAST_UPDATED = '13 Oktober 2026';

export const SOS_EXACT_RAW: { b: string; t: string; items: string[] }[] = [
  {
    b: 'A',
    t: 'KEDATANGAN & PENYAMBUTAN TAMU',
    items: [
      'Menyambut Tamu',
      'Menanyakan Reservasi',
      'Mengantarkan Tamu Ke Meja',
      'Mempersilakan Tamu Duduk',
      'Memberikan Menu',
      'Memperkenalkan Diri',
    ],
  },
  {
    b: 'B',
    t: 'JUSTUS MEMBERSHIP & INFORMASI PROMO',
    items: [
      'Menanyakan Member Justus',
      'Menyampaikan Promo Bank',
      'Menyampaikan Promo / NPD',
    ],
  },
  {
    b: 'C',
    t: 'MEMBUAT PESANAN & PENJUALAN',
    items: [
      'Mencatat Pesanan & Memberikan Rekomendasi',
      'Menawarkan Menu Pembuka',
      'Menawarkan Minuman & Menambah Penjualan',
      'Mengulang Pesanan',
    ],
  },
  {
    b: 'D',
    t: 'DATA MEMBER & KONFIRMASI PESANAN',
    items: [
      'Menanyakan Data Member',
      'Menyampaikan Waktu Penyajian',
      'Menawarkan Bantuan',
      'Mengambil Kembali Menu',
    ],
  },
  {
    b: 'E',
    t: 'PROSES PESANAN & PERSIAPAN SET UP ALAT SAJI',
    items: [
      'Memasukan Pesanan Ke Sistem POS',
      'Menyiapkan Peralatan Saji',
      'Meletakan Checkmark & Meminta Tamu Memeriksa Kembali Pesanan',
    ],
  },
  {
    b: 'F',
    t: 'PENYAJIAN MINUMAN',
    items: [
      'Menyajikan Minuman',
      'Mempersilakan Tamu Menikmati Minuman',
      'Memberikan Tanda Checkmark Untuk Minuman Yang Telah Disajikan',
    ],
  },
  {
    b: 'G',
    t: 'PENYAJIAN MENU PEMBUKA',
    items: [
      'Menyajikan Menu Pembuka',
      'Mempersilakan Tamu Menikmati Menu Pembukan',
      'Memberikan Tanda Checkmark Untuk Menu Pembuka',
      'Membersihkan Alat Saji/Makan Menu Pembuka Yang Telah Selesai',
    ],
  },
  {
    b: 'H',
    t: 'PENYAJIAN MENU UTAMA',
    items: [
      'Menyajikan Menu Utama',
      'Menyampaikan Tingkat Kematangan Steak Apabila Tidak Sesuai Pesanan',
      'Melakukan Konfirmasi Seluruh Pesanan Tamu',
      'Mempersilakan Tamu Menikmati Menu Utama',
      'Menawarkan Bantuan Atau Kebutuhan Tambahan',
      'Memberikan Tanda Checkmark Untuk Pesanan Menu Utama',
    ],
  },
  {
    b: 'I',
    t: 'MEMASTIKAN PENGALAMAN TAMU',
    items: ['Melakukan Table Visit & Memastikan Kepuasan Tamu'],
  },
  {
    b: 'J',
    t: 'CLEAR UP & DESSERT',
    items: [
      'Membersihkan Alat Saji/Makan Menu Utama Yang Telah Selesai',
      'Menawarkan Dessert/Coffee/Tea',
    ],
  },
  {
    b: 'K',
    t: 'FEEDBACK TAMU',
    items: ['Meminta Feedback Tamu'],
  },
  {
    b: 'L',
    t: 'PEMBAYARAN & TAMU MENINGGALKAN RESTORAN',
    items: [
      'Memeriksa Ulang Checkmark & Memproses Pembayaran',
      'Memberikan Bill / Struk Pembayaran',
      'Mengucapkan Terima Kasih',
      'Memastikan Tidak Ada Barang Tamu Yang Tertinggal',
      'Mengantarkan Tamu Hingga Pintu Keluar',
    ],
  },
];

export const SOS_CHAPTERS: SosChapter[] = SOS_EXACT_RAW.map((chapter) => ({
  bab: chapter.b,
  title: chapter.t,
  items: chapter.items.map((title, idx) => ({
    code: `${chapter.b}${idx + 1}`,
    title,
  })),
}));
