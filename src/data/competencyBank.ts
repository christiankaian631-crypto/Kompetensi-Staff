import { CalibrationScenario, QuestionItem } from '../types';

export const BUILT_IN_QUESTIONS: QuestionItem[] = [
  // --- PLAT CALIBRASI (10 Soal) ---
  {
    id: 'pc-1',
    category: 'Plat Calibrasi',
    topic: 'Suhu Inti Steak (Doneness)',
    question:
      'Berapa kisaran suhu inti (internal core temperature) standar untuk tingkat kematangan Medium Rare sebelum proses resting?',
    options: [
      '46°C – 48°C',
      '52°C – 55°C (naik ke ~57°C saat resting)',
      '61°C – 64°C',
      '68°C – 71°C',
    ],
    correctIndex: 1,
    explanation:
      'Untuk Medium Rare, angkat steak pada suhu inti 52°C–55°C agar carryover cooking membawanya stabil di 56°C–57°C dengan bagian tengah hangat berwarna merah muda.',
    targetRole: 'All',
  },
  {
    id: 'pc-2',
    category: 'Plat Calibrasi',
    topic: 'Komposisi Jam Piring (Plate Clock)',
    question:
      'Dalam standar Plat Calibrasi Justus Steakhouse, di posisi jam berapakah protein utama (steak cut) diletakkan menghadap tamu?',
    options: [
      'Posisi jam 12 (bagian atas piring)',
      'Posisi jam 9 (sisi kiri piring)',
      'Posisi jam 6 (bagian terdekat dengan tamu)',
      'Tepat di tengah tanpa orientasi arah',
    ],
    correctIndex: 2,
    explanation:
      'Protein utama selalu diletakkan di posisi jam 6 agar tamu langsung melihat fokus utama hidangan dan memudahkan pemotongan tanpa terhalang side dish.',
    targetRole: 'All',
  },
  {
    id: 'pc-3',
    category: 'Plat Calibrasi',
    topic: 'Toleransi Gramasi & Portioning',
    question:
      'Berapa batas toleransi penyimpangan berat (gramasi) daging mentah pasca-trimming untuk potongan standar Sirloin 200gr di timbangan digital terkalibrasi?',
    options: [
      '± 2 gram (198gr – 202gr)',
      '± 5 gram (195gr – 205gr)',
      '± 15 gram (185gr – 215gr)',
      '± 25 gram (175gr – 225gr)',
    ],
    correctIndex: 1,
    explanation:
      'Standar kontrol porsi ketat mengizinkan toleransi maksimal ±5 gram untuk menjaga konsistensi food cost dan pengalaman porsi tamu.',
    targetRole: 'All',
  },
  {
    id: 'pc-4',
    category: 'Plat Calibrasi',
    topic: 'Takaran & Suhu Saus Pendamping',
    question:
      'Berapa volume standar takaran saus (Blackpepper / Mushroom / Chimichurri) per porsi steak dalam gravy boat saat plating di pass?',
    options: [
      '20 ml dalam keadaan suhu ruang',
      '45 ml dengan suhu sajian minimal 65°C (kecuali saus dingin seperti Chimichurri)',
      '90 ml disiram penuh menutupi seluruh permukaan steak',
      '120 ml di mangkuk terpisah',
    ],
    correctIndex: 1,
    explanation:
      'Takaran kalibrasi saus adalah 45 ml (1.5 oz ladle). Saus panas disajikan >= 65°C di gravy boat agar kerak sear steak tetap renyah hingga meja tamu.',
    targetRole: 'All',
  },
  {
    id: 'pc-5',
    category: 'Plat Calibrasi',
    topic: 'Durasi Resting Steak',
    question:
      'Mengapa steak ukuran 200–250gr wajib menjalani proses resting selama 5–7 menit di rak hangat (warm rack) sebelum dipotong atau di-plating?',
    options: [
      'Agar suhu steak turun hingga suhu ruang sebelum disantap',
      'Untuk mendistribusikan ulang jus daging secara merata sehingga tidak tumpah ke piring saat diiris',
      'Supaya bumbu tabur baru menyerap setelah api dimatikan',
      'Untuk mengurangi berat daging sebesar 20%',
    ],
    correctIndex: 1,
    explanation:
      'Resting 5–7 menit merelaksasi serat otot daging sehingga jus kembali terserap ke dalam serat, menghasilkan tekstur juicy dan piring tetap bersih dari genangan darah/jus.',
    targetRole: 'All',
  },
  {
    id: 'pc-6',
    category: 'Plat Calibrasi',
    topic: 'Suhu Piring & Kebersihan Rim',
    question:
      'Apa syarat suhu piring keramik (plate warmer) dan standar kebersihan bibir piring (plate rim) sebelum hidangan diambil oleh Server?',
    options: [
      'Piring bersuhu dingin 15°C dan boleh ada tetesan saus kecil di rim',
      'Piring hangat 50°C–55°C dengan rim 100% bersih tanpa sidik jari atau percikan minyak',
      'Piring panas 95°C agar steak terus matang di meja',
      'Suhu piring bebas asalkan garnish rosemary terpasang',
    ],
    correctIndex: 1,
    explanation:
      'Piring hangat 50°C–55°C menjaga suhu steak tanpa membuat tamu kepanasan saat menyentuh, dan rim piring wajib dilap bersih dengan kain microfiber food-grade.',
    targetRole: 'All',
  },
  {
    id: 'pc-7',
    category: 'Plat Calibrasi',
    topic: 'Kalibrasi Side Dish',
    question:
      'Berapa berat standar porsi Mashed Potato dan Sautéed Vegetables untuk paket main course steak reguler?',
    options: [
      'Mashed Potato 60gr dan Sautéed Vegetables 40gr',
      'Mashed Potato 120gr (1 scoop/quenelle penuh) dan Sautéed Vegetables 80gr',
      'Mashed Potato 250gr dan Sautéed Vegetables 150gr',
      'Tidak ditimbang, cukup disesuaikan ukuran piring',
    ],
    correctIndex: 1,
    explanation:
      'Kalibrasi side dish menjaga keseimbangan visual piring: Mashed Potato 120gr di posisi jam 2 dan Sautéed Vegetables 80gr di posisi jam 10.',
    targetRole: 'All',
  },
  {
    id: 'pc-8',
    category: 'Plat Calibrasi',
    topic: 'Verifikasi Meja & Runner Check',
    question:
      'Saat melakukan quality check di kitchen pass sebelum mengantar pesanan Medium Well, apa pemeriksaan visual & verbal yang wajib dilakukan Captain/Server?',
    options: [
      'Langsung membawa piring tanpa melihat tiket meja',
      'Mencocokkan nomor meja, tingkat kematangan pada penanda steak marker, jenis saus, serta kondisi rim piring bersih',
      'Memotong steak di pass untuk mengecek warna bagian dalam',
      'Menambahkan garam kasar sendiri tanpa konfirmasi kitchen',
    ],
    correctIndex: 1,
    explanation:
      'Server/Captain dilarang memotong steak tamu; verifikasi dilakukan lewat steak marker, kesesuaian saus dan side dish terhadap captain order, serta kebersihan visual piring.',
    targetRole: 'All',
  },

  // --- PRODUCTIONS KNOWLEDGE (10 Soal) ---
  {
    id: 'pk-1',
    category: 'Productions Knowledge',
    topic: 'Kalibrasi Termometer Probe',
    question:
      'Bagaimana metode standar kalibrasi harian (ice-point calibration) untuk termometer tusuk digital sebelum shift operasional dimulai?',
    options: [
      'Mencelupkan probe ke minyak goreng panas 180°C',
      'Merendam sensor probe dalam campuran es batu serut dan air dingin (50:50), memastikan pembacaan tepat di 0°C (±0.5°C)',
      'Menempelkan probe ke dinding freezer selama 30 detik',
      'Mengelap probe dengan alkohol 70% lalu langsung digunakan tanpa uji suhu',
    ],
    correctIndex: 1,
    explanation:
      'Metode ice-water bath menghasilkan titik beku stabil 0°C. Jika pembacaan melenceng lebih dari ±0.5°C, termometer wajib dikalibrasi ulang atau diganti.',
    targetRole: 'All',
  },
  {
    id: 'pk-2',
    category: 'Productions Knowledge',
    topic: 'Cold Chain & Suhu Chiller',
    question:
      'Berapa rentang suhu aman (safe holding range) chiller penyimpanan daging segar (chilled beef) dan freezer daging beku di area produksi?',
    options: [
      'Chiller 6°C–10°C dan Freezer -5°C',
      'Chiller 0°C–4°C dan Freezer -18°C atau lebih rendah',
      'Chiller -2°C dan Freezer -8°C',
      'Chiller 8°C–12°C dan Freezer -10°C',
    ],
    correctIndex: 1,
    explanation:
      'Chiller wajib berada di 0°C–4°C untuk menghambat pertumbuhan bakteri tanpa membekukan serat daging, sedangkan freezer berada di <= -18°C.',
    targetRole: 'All',
  },
  {
    id: 'pk-3',
    category: 'Productions Knowledge',
    topic: 'Manajemen Stok FIFO & FEFO',
    question:
      'Apa perbedaan penerapan FIFO dan FEFO serta informasi wajib pada stiker label prep produksi?',
    options: [
      'FIFO memakai bahan terbaru dulu; label cukup ditulis nama menu',
      'FIFO (First In, First Out) berdasar tanggal masuk dan FEFO (First Expired, First Out) berdasar tanggal kedaluwarsa; label wajib memuat nama item, tanggal prep/thawing, tanggal expired, dan inisial PIC',
      'FEFO hanya berlaku untuk minuman bar non-alkohol',
      'Label warna cukup ditempel tanpa mencantumkan jam atau tanggal kedaluwarsa',
    ],
    correctIndex: 1,
    explanation:
      'Setiap wadah prep dan vacuum pack wajib mencantumkan Nama Produk, Tanggal Produksi/Thawing, Use-By/Expired Date, serta Paraf PIC untuk audit harian.',
    targetRole: 'All',
  },
  {
    id: 'pk-4',
    category: 'Productions Knowledge',
    topic: 'Kode Warna Talenan (HACCP)',
    question:
      'Sesuai standar pencegahan kontaminasi silang (cross-contamination), kombinasi warna talenan dan fungsi yang benar adalah:',
    options: [
      'Merah untuk sayuran segar, Hijau untuk daging sapi mentah',
      'Merah untuk daging mentah, Biru untuk seafood mentah, Kuning untuk unggas mentah, Hijau untuk sayuran/buah, Cokelat untuk daging matang',
      'Putih untuk daging mentah, Merah untuk roti dan keju',
      'Semua bahan boleh dipotong di satu talenan asalkan dibilas air keran',
    ],
    correctIndex: 1,
    explanation:
      'Pemisahan talenan berwarna (Merah: Raw Red Meat, Biru: Seafood, Kuning: Poultry, Hijau: Produce, Cokelat: Cooked Meat, Putih: Dairy/Bakery) mencegah perpindahan patogen.',
    targetRole: 'All',
  },
  {
    id: 'pk-5',
    category: 'Productions Knowledge',
    topic: 'SOP Thawing Daging Beku',
    question:
      'Manakah prosedur pencairan daging beku (thawing) yang paling aman untuk menjaga kualitas tekstur dan keamanan pangan?',
    options: [
      'Merendam daging di air panas bersuhu 60°C selama 30 menit',
      'Memindahkan daging dari freezer ke chiller bersuhu 0°C–4°C dalam wadah tertutup di rak paling bawah selama 12–24 jam',
      'Meletakkan daging di meja stainless suhu ruang sepanjang malam',
      'Memanggang langsung daging beku di atas chargrill dengan api maksimum',
    ],
    correctIndex: 1,
    explanation:
      'Thawing di chiller rak terbawah mencegah drip cairan menetes ke bahan siap saji serta menjaga daging tetap di luar Temperature Danger Zone (5°C–60°C).',
    targetRole: 'All',
  },
  {
    id: 'pk-6',
    category: 'Productions Knowledge',
    topic: 'Temperature Danger Zone',
    question:
      'Pada rentang suhu berapakah bakteri patogen berkembang paling cepat (Temperature Danger Zone) dan berapa batas maksimal waktu paparan kumulatif bahan makanan?',
    options: [
      '0°C – 25°C, batas maksimal 8 jam',
      '5°C – 60°C, batas paparan maksimal 2 jam (atau 4 jam kumulatif hingga dibuang)',
      '40°C – 80°C, batas maksimal 6 jam',
      '-5°C – 10°C, tanpa batas waktu',
    ],
    correctIndex: 1,
    explanation:
      'Bahan pangan di antara 5°C hingga 60°C mengalami replikasi bakteri cepat. Setelah melampaui batas waktu aman kumulatif, produk wajib di-discard.',
    targetRole: 'All',
  },
  {
    id: 'pk-7',
    category: 'Productions Knowledge',
    topic: 'Produksi Demi-Glace & Reduction',
    question:
      'Dalam pembuatan base sauce (Demi-Glace / Jus) produksi sentral, mengapa skimming (mengangkat buih dan lemak permukaan) saat simmering bersuhu rendah sangat krusial?',
    options: [
      'Untuk mempercepat air mendidih dengan api besar',
      'Agar saus jernih, tidak keruh/pahit akibat kotoran protein terkoagulasi, dan konsistensi kekentalan stabil',
      'Supaya warna saus berubah menjadi pucat',
      'Agar jumlah garam berkurang drastis',
    ],
    correctIndex: 1,
    explanation:
      'Simmering lembut (85°C–90°C) disertai skimming rutin menjaga kejernihan rasa umami kaldu serta menghasilkan tekstur glossy yang menempel sempurna di steak.',
    targetRole: 'All',
  },
  {
    id: 'pk-8',
    category: 'Productions Knowledge',
    topic: 'Kalibrasi Timbangan & Yield Prep',
    question:
      'Sebelum menimbang potongan daging hasil butcher/portioning, prosedur wajib pada timbangan digital produksi adalah:',
    options: [
      'Menimbang daging bersama plastik pembungkus tebal tanpa nol-kan timbangan',
      'Meletakkan timbangan di permukaan rata bebas getaran, menekan tombol TARE dengan alas tray/kertas bersih hingga terbaca 0.0 gr, lalu memverifikasi dengan anak timbang kalibrasi',
      'Menimbang 5 potong sekaligus lalu membagi rata secara visual',
      'Menekan permukaan daging agar angka timbangan bertambah',
    ],
    correctIndex: 1,
    explanation:
      'Fungsi TARE mengeliminasi berat wadah/parchment paper dan memastikan akurasi gramasi per porsi tercatat tepat di log yield produksi.',
    targetRole: 'All',
  },
];

export const CALIBRATION_SCENARIOS: CalibrationScenario[] = [
  {
    id: 'cal-sirloin-mr',
    dishName: 'Australian Striploin 200gr',
    cutSpec: 'Striploin 200gr · Mashed Potato 120gr · Grilled Asparagus 80gr',
    donenessLabel: 'Medium Rare',
    instructions:
      'Kalibrasi parameter sajian Australian Striploin 200gr Medium Rare sesuai standar pass Justus Steakhouse.',
    targetTempC: 54,
    tempToleranceC: 3,
    targetWeightG: 200,
    weightToleranceG: 5,
    targetSauceMl: 45,
    sauceToleranceMl: 5,
    targetRestMin: 6,
    restToleranceMin: 1,
    expectedProteinZone: '6 o’clock',
    rationale:
      'Striploin 200gr (±5gr) diangkat pada 52°C–55°C (target 54°C) untuk Medium Rare, resting 5–7 menit, saus Blackpepper 45ml di gravy boat, dan steak diposisikan di jam 6.',
  },
  {
    id: 'cal-ribeye-med',
    dishName: 'Prime Ribeye 250gr',
    cutSpec: 'Ribeye 250gr · French Fries 150gr · Sautéed Mushroom',
    donenessLabel: 'Medium',
    instructions:
      'Atur kalibrasi suhu inti, berat potongan bersih, volume Mushroom Sauce, dan orientasi plating untuk Prime Ribeye Medium.',
    targetTempC: 61,
    tempToleranceC: 3,
    targetWeightG: 250,
    weightToleranceG: 5,
    targetSauceMl: 45,
    sauceToleranceMl: 5,
    targetRestMin: 6,
    restToleranceMin: 1,
    expectedProteinZone: '6 o’clock',
    rationale:
      'Ribeye 250gr (±5gr) Medium memiliki target suhu inti 60°C–63°C agar lemak intramuskular (marbling) meleleh optimal, dengan resting 6 menit dan saus 45ml.',
  },
  {
    id: 'cal-tenderloin-mw',
    dishName: 'US Tenderloin 180gr',
    cutSpec: 'Tenderloin 180gr · Mashed Potato 120gr · Charred Baby Carrot',
    donenessLabel: 'Medium Well',
    instructions:
      'Lakukan kalibrasi parameter US Tenderloin 180gr Medium Well dengan ketepatan porsi rendah lemak dan waktu resting.',
    targetTempC: 67,
    tempToleranceC: 2,
    targetWeightG: 180,
    weightToleranceG: 5,
    targetSauceMl: 45,
    sauceToleranceMl: 5,
    targetRestMin: 5,
    restToleranceMin: 1,
    expectedProteinZone: '6 o’clock',
    rationale:
      'Tenderloin 180gr (±5gr) cepat kehilangan kelembapan; Medium Well ditargetkan tepat di 66°C–68°C (ideal 67°C) dengan resting 5 menit dan saus 45ml terpisah.',
  },
];

export const REFERENCE_STANDARDS = [
  {
    title: 'Tabel Kalibrasi Suhu & Doneness Steak',
    image: '/src/assets/images/calibrasi_doneness_guide_1796820456008.jpg',
    caption: 'Pengukuran probe termometer tepat di titik tengah ketebalan daging sebelum resting.',
    rows: [
      { level: 'Rare', pullTemp: '48°C – 50°C', finalTemp: '51°C', visual: 'Merah sejuk di tengah, sear cokelat merata' },
      { level: 'Medium Rare', pullTemp: '52°C – 55°C', finalTemp: '57°C', visual: 'Merah muda hangat, jus kaya & elastis' },
      { level: 'Medium', pullTemp: '58°C – 61°C', finalTemp: '63°C', visual: 'Pink merata di pusat, pinggir matang lembut' },
      { level: 'Medium Well', pullTemp: '64°C – 66°C', finalTemp: '68°C', visual: 'Sedikit garis pink tipis di tengah' },
      { level: 'Well Done', pullTemp: '69°C – 71°C', finalTemp: '73°C+', visual: 'Matang penuh tanpa warna merah, tetap moist' },
    ],
  },
  {
    title: 'Standar Komposisi & Gramasi Plating',
    image: '/src/assets/images/calibrasi_plating_standard_1796820457228.jpg',
    caption: 'Orientasi piring 12-6-2-10: protein utama di jam 6, rim bebas tetesan saus.',
    rows: [
      { level: 'Protein (Jam 6)', pullTemp: '180gr / 200gr / 250gr', finalTemp: '± 5 gr', visual: 'Rested 5–7 mnt, sear grill-mark 45°' },
      { level: 'Karbohidrat (Jam 2)', pullTemp: 'Mashed 120gr / Fries 150gr', finalTemp: '± 10 gr', visual: 'Quenelle rapi atau basket tegak' },
      { level: 'Sayuran (Jam 10)', pullTemp: 'Asparagus / Mixed Veg 80gr', finalTemp: '± 5 gr', visual: 'Warna hijau cerah, tidak layu' },
      { level: 'Saus & Boat (Jam 8)', pullTemp: '45 ml (1.5 oz)', finalTemp: '≥ 65°C', visual: 'Gravy boat bersih tanpa lelehan luar' },
      { level: 'Piring Keramik', pullTemp: 'Plate Warmer', finalTemp: '50°C – 55°C', visual: 'Rim 100% bersih dengan microfiber' },
    ],
  },
  {
    title: 'Standar Produksi, Cold Chain & HACCP',
    image: '/src/assets/images/production_kitchen_prep_1796820457239.jpg',
    caption: 'Kontrol rantai dingin, FIFO/FEFO, talenan berkode warna, dan kalibrasi alat ukur.',
    rows: [
      { level: 'Chiller Daging Segar', pullTemp: '0°C – 4°C', finalTemp: 'Cek 2x/shift', visual: 'Rak bawah untuk daging mentah/thawing' },
      { level: 'Freezer Bahan Baku', pullTemp: '≤ -18°C', finalTemp: 'Max -15°C', visual: 'Vacuum seal utuh tanpa freezer burn' },
      { level: 'Danger Zone Control', pullTemp: '5°C – 60°C', finalTemp: 'Max 2 Jam', visual: 'Buang bila melebihi batas waktu paparan' },
      { level: 'Ice-Water Probe Check', pullTemp: '0.0°C', finalTemp: '± 0.5°C', visual: 'Kalibrasi harian sebelum service pagi' },
      { level: 'Label FIFO / FEFO', pullTemp: 'Wajib Lengkap', finalTemp: '100% Wadah', visual: 'Item · Tgl Prep · Exp Date · Paraf PIC' },
    ],
  },
];
