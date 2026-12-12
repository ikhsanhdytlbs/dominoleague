# Rangkuman Proyek Domino League (dokumen serah-terima)

Dokumen ini merangkum seluruh proyek supaya bisa dilanjutkan dari akun atau percakapan lain tanpa kehilangan konteks. Isinya: tujuan, status terkini, arsitektur, aturan, keamanan, struktur file, cara menjalankan dan memasang, pengujian, keputusan desain, pelajaran dari masalah yang sudah terjadi, keterbatasan, dan pekerjaan lanjutan. Di bagian paling akhir ada teks siap tempel untuk membuka percakapan baru.

Dokumen ini sengaja tidak memuat rahasia apa pun (kata sandi, token, kunci rahasia).

---

## 1. Ringkasan singkat

Domino League adalah aplikasi web untuk mencatat skor sesi nongkrong permainan domino, menghitung klasemen dan statistik, memberi 8 penghargaan per season, menyimpan arsip season, dan mencetak piagam. Pemainnya berganti-ganti, jadi aplikasi dibuat agar siapa saja yang diizinkan bisa masuk dari HP atau komputer mana pun, dengan jejak perubahan yang jelas dan perlindungan terhadap kecurangan atau salah ketik.

Fitur utama:

- Akun nonaktif tidak bisa masuk; pemain tanpa riwayat bisa dihapus; Cadangan Otomatis Server bisa dipulihkan dari Pengaturan tanpa SQL.
- Kotak "Pemuncak Domino Champion" di header sudah dihapus (permintaan pemilik); pemuncak tetap tampil di kartu Dominasi Klasemen pada Dashboard.
- Layar PIN dibuat besar (tombol angka 80 px, titik PIN besar, bisa digulir di layar pendek).
- Dashboard dengan kartu Aktivitas (game per lokasi nongkrong), Dominasi Klasemen (pemuncak, tren), Rasio dan Efisiensi, Musim Aktif, serta MVP Hari Ini (karakter domino beranimasi).
- Input skor cepat untuk HP: 4 sampai 8 pemain berbeda per game (kursi bisa ditambah bila main bergantian), catat kalah, Dom, Ratus, dan Ribu per pemain.
- Data pemain, statistik dan rasio, Head to Head, 8 penghargaan, arsip season, riwayat perubahan, pengaturan dan sinkronisasi Google Sheets.
- Login dengan PIN, persetujuan pemain untuk mengubah game lama, kata sandi paksa untuk keadaan darurat, konfirmasi "FINAL" untuk aksi besar.
- Bisa dijalankan dengan dua cara: server Node sendiri, atau GitHub Pages ditambah Supabase tanpa server.

Istilah yang tampil di layar: **Ratus** dan **Ribu** (dulu "Menyeratus" dan "Menyeribu"). Kode internal pada data tetap `S100` dan `S1000` supaya data lama tidak rusak. Kata "Gaple" sudah dihapus dari seluruh tampilan dan dokumen; yang dipakai adalah "Domino".

---

## 2. Konteks pemilik dan preferensi kerja

- Pemilik proyek berbahasa Indonesia dan ketua liga. Semua komunikasi, teks aplikasi, dan dokumen berbahasa Indonesia.
- Latar teknis: pemula. Membutuhkan petunjuk klik demi klik dengan nama menu yang tepat, dan penjelasan istilah. Antarmuka GitHub yang dipakai berbahasa Inggris, jadi sebut padanan Inggrisnya.
- Lingkungan: Windows. Terminal yang dipakai Command Prompt. Node.js v26 terpasang. Folder lokal proyek berada di jalur yang mengandung spasi (`C:\Users\Laptop Ikhsan\Downloads\domino-league`). Hal ini pernah menimbulkan bug (lihat bagian 12). Berkas diunggah ke GitHub lewat antarmuka web (Upload files), bukan git di terminal.
- Pemilik pernah meminta gaya jawaban sangat ringkas (perintah `/caveman`). Itu pengaturan sesi percakapan, bukan bagian proyek.
- Kebiasaan yang disukai: perubahan dikemas sebagai satu berkas ZIP (`domino-league.zip`) yang dikirim ulang setiap ada perubahan, lalu pemilik mengunggah isinya ke GitHub.
- Perhatian pemilik: kecurangan antar pemain, data yang tidak hilang saat belum disimpan, tampilan yang rapi di HP, dan kemudahan memasang.

---

## 3. Status terkini

Identitas deployment (bukan rahasia):

- Akun GitHub: `ikhsanhdytlbs`
- Alamat tampilan (asal CORS): `https://ikhsanhdytlbs.github.io`
- Proyek Supabase (ref): `grnpghbjoyzslrgrwqfn`
- Alamat API aplikasi: `https://grnpghbjoyzslrgrwqfn.supabase.co/functions/v1/api`
  (bukan alamat `.../rest/v1/` yang tampil di dashboard Supabase; itu database langsung dan tidak dipakai aplikasi)

Yang sudah berjalan dan terbukti:

- Tabel dibuat lewat SQL Editor Supabase. Edge Function `api` ter-deploy lewat workflow GitHub. Tampilan tayang di GitHub Pages.
- Uji asap (`scripts/smoke-test.mjs`) terhadap deployment asli: 18 lulus, 0 gagal. Mencakup fungsi hidup, CORS dari asal Pages, login PIN, pembacaan dan penulisan data, dan bahwa kunci publik tidak bisa membaca atau menulis keempat tabel (RLS terkunci).
- Data mulai kosong (rahasia `INITIAL_DATA=real`), dengan 10 pemain bawaan. Kata sandi paksa aktif.
- Dashboard dengan data asli sudah dilihat pemilik di situs yang tayang (chip akun menampilkan nama pemain yang login).

Yang belum dikonfirmasi pemilik (tanyakan saat melanjutkan):

- Apakah ZIP terbaru (perbaikan pop-up, ikon 🀄 dihapus, dashboard dari data, lokasi sesi, menu samping) sudah diunggah dan kedua workflow berjalan hijau.
- Apakah workflow "Jaga proyek Supabase tetap aktif" sudah dijalankan sekali dan hijau.
- Apakah Unduh Cadangan sudah dicoba dan filenya tersimpan di luar Supabase.
- Apakah semua pemain sudah mengganti PIN bawaan. Selama belum, siapa pun yang menemukan alamat situs bisa masuk sebagai pemain mana pun dengan `0001` sampai `0010`.
- Uji di HP sungguhan (tampilan dengan Tailwind, laci menu, dan sentuhan) belum pernah dilihat pengembang; hanya pemilik yang bisa memeriksa.

Catatan keamanan kredensial: kata sandi paksa pernah diketik di percakapan sebelumnya. Bila percakapan atau dokumen akan dibagikan, ganti nilai rahasia `FORCE_PASSWORD` di Supabase. Kunci `sb_publishable_...` yang pernah terlihat di tangkapan layar memang publik dan aman. Kunci rahasia (`sb_secret_...`, `service_role`) tidak pernah dibagikan dan tidak boleh.

---

## 4. Arsitektur

Dua cara menjalankan, memakai kode aturan yang sama (`engine/engine.js`):

Cara A, server Node: `server.cjs` melayani file tampilan dan API di satu alamat. Data di `database.json`, cadangan bergilir di folder `backups/`. Sesi login dan pembatas percobaan disimpan di memori (hilang saat server restart).

Cara B, tanpa server (dipakai produksi): tampilan statis di GitHub Pages memanggil Supabase Edge Function `api` (alamat lain, lintas-origin dengan CORS). Fungsi memakai kunci rahasia untuk membaca dan menulis Postgres lewat REST (PostgREST). Sesi login dan pembatas disimpan di tabel Postgres karena fungsi tidak punya memori tetap.

Alur permintaan: browser, lalu `X-Session` (token) pada setiap panggilan, lalu `engine.handle(req)` dengan `store` (file atau Supabase), lalu balasan JSON.

Prinsip penting:

- **Satu mesin aturan.** Semua aturan ada di `engine/engine.js`. Penyimpanan diabstraksikan lewat objek `store` (`store-file.js`, `store-supabase.js`). Mesin dibuat per permintaan (tidak ada keadaan bersama antar permintaan).
- **Server adalah satu-satunya sumber kebenaran.** Klien tidak memutasi data sendiri; semua perubahan lewat `POST command`, dan klien mengganti state-nya dengan state dari balasan.
- **Data = satu dokumen JSON** (satu baris di tabel `league_state`). Bersamaan dikendalikan dengan kunci optimistik (compare-and-swap pada kolom `rev`); bila bentrok, perintah diulang dari data terbaru (maksimal 5 kali).
- **Supabase hanya penyimpan.** SQL hanya membuat tabel dan menguncinya. Tidak ada logika di SQL.
- Tampilan (`app.js`) satu berkas JavaScript modul tanpa build. Tailwind dimuat dari CDN saat dibuka (butuh internet).

Pembaruan tampilan di klien: polling `GET state?rev=...` tiap 4 detik (server sendiri) atau 15 detik (Supabase, hemat kuota), hanya saat tab terlihat. Bila revisi tidak berubah server membalas `{unchanged:true}`. Render ulang ditunda selama ada pop-up atau kolom isian yang sedang dipakai.

---

## 5. Aturan liga dan statistik

Pencatatan:

- Satu game = **4 sampai 8 pemain berbeda** (`MIN_SEATS` dan `MAX_SEATS` di `dominoLogic.js`; server menolak di luar rentang itu dengan `BAD_PLAYERS`). Formulir mulai dengan 4 kursi dan tombol "➕ Tambah Kursi" menambah sampai 8 (kursi tambahan punya tombol Hapus; pemain yang sudah duduk dinonaktifkan di pilihan kursi lain). Semua pemain di meja dihitung main untuk game itu, sehingga tiap pemain tetap punya rasio per 100 game yang adil; kursi ke-5 dan seterusnya diekspor sebagai kolom "Pemain Tambahan" (CSV dan sheet `04_Input_Pertandingan`). Untuk tiap pemain bisa dicatat jumlah kalah, Ratus, Ribu, dan **Dom** (menang) pada game itu. Dom disimpan sebagai `special_events` dengan `event_type: "DOM"` (Ratus `S100`, Ribu `S1000`); kode yang menghitung Ratus/Ribu harus menyaring jenisnya dan tidak boleh menjumlah semua `special_events`. Payload game memakai `dom: { id_pemain: jumlah }` di samping `ratus` dan `ribu`.
- Sesi nongkrong punya: ID (`SESxxx`), tanggal, label, lokasi (opsional), catatan, dan status `active` atau `closed`. Game hanya bisa ditambah ke sesi aktif.
- Season: satu season aktif pada satu waktu. Finalisasi mengunci season dan menyimpan snapshot hasil (juara, 8 penghargaan). Season terkunci tidak bisa ditambah, diubah, atau dihapus isinya. Bisa dibuka kembali (snapshot dihapus). Season baru memakai pemain yang sama dengan statistik mulai dari nol.

Statistik per pemain pada satu season:

- Total game, total sesi, total kalah, total Ratus, total Ribu, dan rasio per 100 game: Ratus Rate, Ribu Rate, Loss Rate.
- **Performance Index (PI)** = rata-rata persentil komponen yang **aktif**. Bawaan: (Persentil Ratus + Persentil Ribu + (100 − Persentil Kalah)) / 3. Pemilik bisa menghidupkan atau mematikan empat komponen di Pengaturan (kartu "Komponen Perhitungan Indeks Performa"): Ratus (`pi_use_s100`), Ribu (`pi_use_s1000`), Kalah (`pi_use_loss`), dan Dom (`pi_use_dom`, bawaan mati agar data lama tidak berubah). Rumus menyesuaikan otomatis (`piFormulaText`, `piFlags`, `computePI` di `dominoLogic.js`): Dom ikut sebagai persentil Dom (makin banyak menang makin baik), jumlah pembagi mengikuti jumlah komponen aktif, dan minimal satu komponen harus aktif (server menolak dengan `BAD_SETTING`). Mengubahnya cukup ketik FINAL (bukan kata sandi paksa) dan tercatat di Riwayat. Persentil dihitung di antara pemain yang memenuhi syarat (minimal `min_games_champion` = 10 game). Bila hanya satu pemain memenuhi syarat, PI bernilai 50 tanpa pembanding; dashboard menampilkan "—" untuk kasus itu. Bila belum ada yang memenuhi syarat, PI bernilai 0 dan dashboard menjelaskan progresnya (misalnya "baru 4 dari 10 game"). Pengaturan ini juga dipakai MVP Hari Ini dan indeks sesi untuk Most Consistent (sRate + 2 × mRate − lRate, ditambah dRate bila Dom aktif; komponen yang dimatikan tidak ikut). Arsip Season memakai hasil yang tersimpan saat finalisasi, jadi tidak berubah.
- **Model PI "poin setara Dom"** (pilihan di Pengaturan, `pi_mode: "poin"`; bawaan tetap `"persentil"` agar hasil lama tidak berubah diam-diam). Atas permintaan pemilik: 1 Ratus setara 6 Dom dan 1 Ribu setara 9 Dom. Skor pemain = (Dom×`pt_dom` + Ratus×`pt_s100` + Ribu×`pt_s1000` − Kalah×`pt_loss`) ÷ jumlah game, hanya komponen yang aktif, bobot bawaan 1/6/9/1 (Kalah sebagai pengurang 1 per kalah adalah asumsi awal; ubah atau matikan saklar Kalah bila tidak cocok). PI = skor per game diskalakan 0 sampai 100 antar pemain yang memenuhi syarat (`scaleScores`: terendah 0, tertinggi 100, semua sama 50). Fungsi: `piMode`, `piWeights`, `pointScore`, `scaleScores` di `dominoLogic.js`. Berlaku juga untuk MVP Hari Ini (skor per game hari itu) dan indeks sesi Most Consistent (poin per game pada sesi itu). Tabel Statistik menambah kolom "Poin" dan "Skor/Game". Alasan: Ratus dan Ribu sangat jarang (kira-kira 1 dari 10 game dan 1 dari 50 game), sehingga model persentil membuat satu kejadian langka mengubah PI terlalu besar; model poin menghargai Ratus dan Ribu sebanding kelangkaannya tanpa menjadikannya penentu tunggal. Server memvalidasi: model hanya `persentil` atau `poin`, bobot angka 0 sampai 99, dan model poin butuh minimal satu komponen aktif berbobot lebih dari 0 (`BAD_SETTING`). Ubah cukup ketik FINAL. Kartu pengaturan menampilkan rumus yang berlaku dan pratinjau peringkat (baru dibanding sekarang) sebelum disimpan, plus tombol sekali ketuk "model poin: Dom 1 · Ratus 6 · Ribu 9 · Kalah −1".
- Statistik per pemain juga mencakup `total_dom` dan `dom_rate` (per 100 game). Rekap Dom per sesi tampil di kartu sesi; Dom ikut di Statistik, ekspor Excel/CSV, dan sinkron Google Sheets (kolom "Total Dom" dan "Dom Rate" di sheet leaderboard; pemilik perlu menempel skrip Apps Script terbaru).

Pengaturan bawaan (`DEFAULT_SETTINGS`): `pi_use_s100`/`pi_use_s1000`/`pi_use_loss` true, `pi_use_dom` false, `min_games_champion` 10, `min_games_rates` 10, `min_sessions_worst_record` 3, `min_games_consistent` 10, `min_sessions_consistent` 3, `auto_sync_sheets` false, `sheets_webhook_url` kosong. Yang bisa diubah dari layar: tiga ambang batas (champion, worst record, consistent sessions), webhook, auto-sync.

8 penghargaan season (kriteria sesuai kode `calculateSeasonAwards`):

1. Domino Champion: PI tertinggi, minimal 10 game. Hanya diberikan bila minimal 2 pemain memenuhi syarat.
2. Ratus Master: Ratus Rate tertinggi (minimal 10 game).
3. Ribu Master: Ribu Rate tertinggi (minimal 10 game).
4. Most Unlucky Player: total kalah kumulatif tertinggi (minimal 10 game).
5. Worst Record: kalah terbanyak dalam satu sesi (minimal 3 sesi).
6. Lowest Performance: **Loss Rate tertinggi** (kalah per game; minimal 10 game). Ini bukan PI terendah.
7. Most Active Player: total game terbanyak, tanpa syarat minimal.
8. Most Consistent Player: standar deviasi indeks performa antar-sesi terkecil (minimal 10 game dan 3 sesi).

Penghargaan bisa memiliki beberapa pemenang bila nilainya sama. Piagam digital siap cetak tersedia per penghargaan; datanya diambil dari hitungan, bukan dari atribut HTML.

**MVP Hari Ini** (kartu dashboard): hari yang dinilai adalah hari ini bila sudah ada game, kalau belum hari terbaru yang punya game (judul kartu memakai tanggalnya dan menyatakan "belum ada game hari ini"). Skor memakai rumus PI yang sama, tetapi hanya dari game pada hari itu. Pemain harus memainkan minimal 3 game hari itu (atau sebanyak game terbanyak bila lebih sedikit). Seri diputus oleh kalah paling sedikit, lalu Ratus plus Ribu terbanyak, lalu game terbanyak, lalu nama. Karakter domino melompat bersorak; tertidur bila belum ada game. Animasi mati bila perangkat memilih "kurangi gerakan".

**Kartu Aktivitas**: satu batang per lokasi nongkrong (nama lokasi digabung tanpa membedakan huruf besar kecil dan spasi ganda). Bila belum ada sesi yang punya lokasi, satu batang per sesi. Sesi lama tanpa lokasi yang masih kosong tidak jadi batang bila sudah ada lokasi lain; yang berisi game tampil sebagai "Tanpa lokasi". Maksimal 7 batang terbaru.

**Kartu Dominasi Klasemen**: empat keadaan (kosong, progres, satu pemain, bertingkat) murni dari data; tren PI pemuncak per sesi hanya digambar bila ada minimal 2 titik nyata. Kartu **Rasio** menampilkan "—" bila belum ada game.

---

## 6. Keamanan dan aturan akses

Login:

- Setiap orang masuk dengan PIN pada setiap pembukaan (token disimpan di `sessionStorage`, berlaku 12 jam, hilang saat tab ditutup, ada tombol Keluar).
- PIN bawaan: 4 angka dari nomor Player ID (`PL01` = `0001`, `PL02` = `0002`, `PL10` = `0010`). Pemain baru otomatis dapat PIN bawaan dari ID-nya (ditampilkan saat ditambahkan).
- PIN sendiri: 5 atau 6 angka, unik antar pemain (sehingga tidak pernah bentrok dengan PIN bawaan). Diubah lewat chip nama di kanan atas, Ubah PIN. Setelah diganti, PIN bawaan tidak berlaku lagi untuk pemain itu.
- Lupa PIN: ketua liga mereset lewat form pemain, memakai kata sandi paksa; PIN kembali ke bawaan.
- PIN disimpan sebagai HMAC-SHA256 dengan rahasia server (bukan teks biasa). Pemain tidak dapat login sebagai pemain yang tidak ada.
- Pemain nonaktif **tidak bisa login** (PIN bawaan maupun PIN sendiri) dan sesi login yang sedang berjalan langsung dibatalkan. Akun sendiri tidak bisa dinonaktifkan.

Siapa boleh apa:

| Aksi | Aturan |
|---|---|
| Lihat apa pun | Harus login |
| Tambah game, buat sesi, ubah sesi, tambah atau ubah nama pemain, aktif/nonaktif pemain, ganti PIN sendiri | Pemain yang login; tercatat atas namanya |
| Koreksi game yang baru dibuat | Pembuatnya, dalam 10 menit pertama |
| Edit, hapus, atau pulihkan game lama | Usulan yang harus disahkan 1 pemain lain di game itu |
| Edit atau hapus game tanpa pengesahan | Kata sandi paksa dan alasan wajib; tercatat sebagai PAKSA |
| Hapus sesi kosong | Pemain yang login |
| Hapus sesi berisi game | Hanya kata sandi paksa dan alasan; menghapus sesi dan semua game di dalamnya; backup otomatis dibuat dulu |
| Reset PIN, unduh cadangan JSON | Kata sandi paksa dan alasan |
| Lihat daftar dan pulihkan Cadangan Otomatis Server (40 salinan) | Kata sandi paksa; memulihkan juga wajib ketik FINAL; PIN semua pemain kembali ke bawaan; tercatat PAKSA |
| Hapus pemain tanpa riwayat | Ketik "FINAL" |
| Ubah nama season yang sedang berjalan (Pengaturan, kartu Nama Season) | Ketik "FINAL"; season final dikunci (`SEASON_LOCKED`), buka kunci dulu bila perlu |
| Ubah komponen perhitungan PI (Ratus, Ribu, Kalah, Dom) | Ketik "FINAL" |
| Pengaturan sinkronisasi Google Sheets: saklar Auto-Sync, simpan URL webhook, Uji Koneksi, Sinkronkan Seluruh Data | Kata sandi paksa saja (tanpa alasan, tanpa FINAL); tercatat PAKSA di Riwayat untuk perubahan pengaturan |
| Finalisasi, buka kunci season, reset ke data asli, muat demo, impor data lama, ubah ambang batas minimal | Ketik "FINAL" (kalimat di kotak: Jika Anda yakin dengan perubahan, ketik "FINAL" di box bawah ini) |

Detail pengesahan: pengusul tidak dapat mengesahkan usulannya sendiri (dikenali dari pemain yang login, bukan perangkat). Yang boleh mengesahkan hanya pemain yang ikut di game itu. Satu penolakan membatalkan usulan. Usulan kedaluwarsa setelah 48 jam. Bila game berubah sebelum disahkan (nomor revisi game berbeda) usulan menjadi "stale" dan harus diajukan ulang. Selama menunggu, statistik tidak berubah. Pemain lain harus mengesahkan dari akunnya sendiri (keluar lalu masuk dengan PIN pemain itu, atau dari HP-nya). Hanya satu usulan menunggu per game. Riwayat Perubahan mencatat siapa, kapan, apa, mode (langsung, koreksi cepat, usulan, suara, disetujui, paksa, admin), dan alasan; perubahan game bisa dikembalikan (undo) dengan tombol Kembalikan (undo sendiri melewati aturan yang sama).

Perlindungan lain:

- **Database dikunci:** RLS aktif tanpa kebijakan, dan hak akses `anon` dan `authenticated` dicabut. Hanya Edge Function (kunci rahasia) yang bisa mengakses tabel. Diverifikasi oleh smoke test.
- **Pembatas percobaan** (per alamat IP kecuali disebut): login 12 kali salah mengunci 3 menit; kata sandi paksa 5 kali salah mengunci 5 menit; ganti PIN 5 kali salah mengunci 5 menit per pemain; perintah 240 per menit; sinkron Sheets 10 per menit.
- **Pembersihan teks:** server membuang karakter `<`, `>`, `"`, backtick, `\` dan karakter kontrol dari nama, label, lokasi, catatan, dan alasan (apostrof dan `&` tetap boleh). Batas panjang: nama pemain 40, label sesi 80, lokasi 60, catatan 200, nama season 80, alasan 200. Berlaku juga pada data impor dan data yang sudah ada.
- **Tombol piagam** tidak lagi menaruh nama di atribut `onclick`.
- **URL webhook Google Sheets** disimpan di server, tidak dikirim ke klien (hanya penanda "tersimpan" dan 14 karakter terakhir), dan hanya boleh bertujuan ke `script.google.com` (https), termasuk saat mengikuti redirect.
- **CORS** dibatasi ke asal pada `ALLOWED_ORIGIN`.
- **Pop-up tidak menutup karena klik di luar kotak** (lihat bagian 8).

---

## 7. Model data, API, dan perintah

Dokumen data (kolom `doc` pada `league_state`, atau `database.json`):

- `schema` (3), `rev`, `is_demo`
- `seasons`: `season_id` (`SSN-01` pada data kosong, `SSN-YYYY-Sn` pada season buatan), `season_name`, `start_date`, `end_date`, `status` (`active` atau `finalized`), `closed_at`
- `players`: `player_id` (`PLxx`), `display_name`, `is_active`, `created_at`
- `sessions`: `session_id`, `season_id`, `session_date`, `session_label`, `location`, `status`, `notes`
- `matches`: `match_id` (`Mxxx`), `session_id`, `season_id`, `match_number`, `players` (4 ID), `played_at` (`YYYY-MM-DD HH:mm` pada zona waktu server), `notes`, `rev`, `created_at`, `created_by`, `created_by_player`, `updated_at`
- `loss_events` (`Lxxx`: `player_id`, `loss_count`) dan `special_events` (`EVxxx`: `event_type` `S100` atau `S1000`, `quantity`), masing-masing menyimpan `player_name` untuk keperluan Sheets
- `season_snapshots`, `proposals` (`PRxxx`), `audit_log` (`Axxxx`, maksimal 500, 100 terbaru dikirim ke klien), `settings`
- `auth`: `secret` (kunci HMAC) dan `pins` (hanya PIN yang sudah diganti pemain, disimpan sebagai hash). **Tidak pernah dikirim ke klien.**

Tabel Supabase (semua terkunci): `league_state` (satu baris `id = 1`, kolom `doc`, `rev`, `updated_at`), `league_backups` (40 terbaru), `app_sessions` (hash token, bukan token), `app_limits` (pembatas).

Endpoint (Edge Function menentukan rute dari segmen terakhir alamat; server Node memakai `/api/...`):

- `GET ping` (menyentuh database; dipakai workflow jaga-aktif)
- `POST login` dengan `{pin}` memberi `{ok, token, player}`
- `POST logout`
- `GET state?rev=N` memberi state penuh, atau `{unchanged:true}`; butuh header `X-Session` (`Authorization: Bearer` diterima sebagai cadangan)
- `POST command` dengan `{command, payload, mode?, password?, reason?, confirm?}`; balasan `{ok, data, state}`. Pada galat, balasan membawa `code` dan `error` (dan `state` terbaru). Kode yang sering: `AUTH`, `BAD_PIN`, `LOCKED`, `NEEDS_APPROVAL`, `NEED_FINAL`, `BAD_PASSWORD`, `FORCE_DISABLED`, `REASON_REQUIRED`, `SEASON_LOCKED`, `SESSION_HAS_GAMES`, `PENDING_EXISTS`, `SELF_VOTE`, `NOT_ELIGIBLE`, `ALREADY_VOTED`, `NOT_PENDING`, `SESSION_CLOSED`, `BAD_MODE`, `SELF`, `HAS_HISTORY`, `MIN_PLAYERS`, `NO_BACKUP`, `RATE`, `NAME_TAKEN`, `SAME_NAME`, `SEASON_LOCKED`.

Perintah (`COMMANDS`): `add_match`, `edit_match`, `delete_match`, `restore_match`, `vote`, `cancel_proposal`, `add_session`, `edit_session`, `delete_session`, `toggle_session`, `add_player`, `rename_player`, `toggle_player`, `change_pin`, `reset_pin`, `export_all`, `list_backups`, `restore_backup`, `delete_player`, `rename_season`, `create_season`, `finalize_season`, `reopen_season`, `update_settings`, `reset_real`, `load_demo`, `import_legacy`. Ditambah `ping_sheets` dan `sync_sheets` (tanpa mengubah data; keduanya wajib `mode: force` dengan kata sandi). `update_settings` untuk kunci sinkronisasi (`auto_sync_sheets`, `sheets_webhook_url`) juga wajib `mode: force`; untuk ambang batas cukup `confirm: FINAL`. Kode galat baru: `BAD_MODE` bila mode paksa tidak dikirim.

Mode pada perintah ubah game: `direct` (koreksi cepat pembuat), `propose` (usulan), `force` (kata sandi paksa).

Cadangan: Node menyimpan 40 salinan di `backups/` (tiap aksi penting atau minimal tiap 5 menit). Supabase menyimpan 40 salinan di `league_backups` (tiap aksi penting, atau tiap revisi kelipatan 25). Salinan dibuat dari keadaan **sebelum** perubahan. Tombol Unduh Cadangan (Pengaturan) mengunduh JSON tanpa rahasia PIN; Pulihkan dari File Cadangan (ketik FINAL) memuat ulang dari file itu dan mereset PIN semua pemain ke bawaan. Pemulihan dari tabel `league_backups` lewat SQL Editor dijelaskan di `SUPABASE-GITHUB.md`.

Google Sheets: skrip `google-apps-script.js` dipasang pemilik di spreadsheet sebagai Web App (Execute as Me, Anyone). Sheet yang dibuat: `01_Dashboard_Leaderboard`, `02_Data_Pemain`, `03_Data_Sesi`, `04_Input_Pertandingan`, `05_Detail_Kekalahan`, `06_Detail_Kejadian`, `09_Penghargaan_Season`. Jenis kejadian diterjemahkan menjadi Ratus dan Ribu saat ditulis ke Sheets. Kolom lokasi sesi belum dikirim ke Sheets. Auto-sync mengirim data penuh setelah setiap perubahan bila aktif.

Data awal: jika tidak ada data, instalasi baru dimulai dengan data contoh `[DEMO]` (dua season, 10 pemain, 4 sesi di dua lokasi, 21 game), kecuali `INITIAL_DATA=real` yang membuat satu season aktif, satu sesi "Sesi Perdana", dan 10 pemain bawaan (Andi, Budi, Candra, Dedi, Eko, Fajar, Gilang, Hendra, Iwan, Joko). Aksi "Beralih ke Data Asli" dan "Muat Demo" tersedia di Pengaturan (ketik FINAL).

---

## 8. Tampilan

- Menu: Dashboard, Input Skor, Data Pemain, Statistik dan Rasio, Head to Head, 8 Penghargaan, Arsip Season, Riwayat Perubahan, Pengaturan dan Sync.
- Chip akun di kanan atas menampilkan nama pemain yang login dan ID-nya; klik membuka menu akun (Ubah PIN, Keluar).
- Layar PIN seperti tampilan PIN aplikasi perbankan: titik, tombol angka, Lupa, hapus, dan tombol Masuk. Ikon 🀄 di bagian atas sudah dihapus. Papan angka dan keyboard fisik didukung.
- **Menu samping:** di layar sempit (kurang dari 1024 piksel) menjadi laci geser yang dibuka tombol ☰ di header dan ditutup dengan ketuk latar gelap, Esc, memilih menu, atau tombol panah di menu. Di layar lebar, tombol panah menyembunyikan menu dan pilihan itu diingat di `localStorage`. CSS-nya ditulis sendiri di `index.html` (tidak bergantung pada kelas responsif Tailwind).
- **Pop-up (formulir skor, sesi, pemain, season, finalisasi, akun, PIN, pilihan ajukan atau paksa, kata sandi paksa, suara, FINAL, piagam, panduan skrip):** hanya ditutup oleh tombolnya sendiri (X, Batal, Tutup, Simpan). Mengetuk di luar kotak membuat kotak bergetar sebentar dan tidak menutup. Esc tidak menutup pop-up. Memuat ulang atau menutup halaman saat ada formulir terbuka memunculkan konfirmasi browser (pada Chrome HP peringatan ini kadang tidak tampil). Tombol Batal dan X menutup tanpa bertanya.
- Ekspor CSV (klasemen, pemain, sesi dengan lokasi, game, kalah, kejadian, penghargaan) dengan BOM agar terbaca di Excel.
- Teks pengguna yang ditampilkan di-escape.

---
- **Prioritas HP.** Semua pemain memakai HP, jadi tampilan dirancang untuk lebar 360 sampai 430 px dulu. Halaman tidak boleh lebih lebar dari layar (kontrol header membungkus ke baris sendiri; musim penuh lebar).
- Tabel besar punya versi kartu di HP (`md:hidden`) dan tabel biasa di layar lebar (`hidden md:block`): Pertandingan Terakhir (Dashboard) dan Statistik. Tabel baru wajib mengikuti pola ini.
- Jendela (modal) memakai `.modal-backdrop` dengan aturan global di `index.html`: tidak melebihi layar, bisa digulir, hormat area aman (notch). Kolom isian 16 px di HP agar iPhone tidak memperbesar layar. Tombol ikon minimal 36 px di HP.
- **Notifikasi kartu** (`notify(pesan, jenis)`), bukan `alert` bawaan browser: format "Judul\nKeterangan", jenis `success`/`error`/`warn`/`info` (dikenali dari awalan ✅, atau diberikan eksplisit), maksimal 3 sekaligus, tutup otomatis atau dengan sentuhan. Tanpa elemen `#toast-host` (uji otomatis) otomatis memakai `alert`. Jangan memakai `alert(` langsung di `app.js`.
- Riwayat Perubahan ditampilkan sebagai garis waktu: dikelompokkan per hari, ikon dan lencana per jenis (PAKSA, ADMIN, dst.), alasan dalam kotak tersendiri.
- Cara memeriksa tampilan HP tanpa perangkat: Chromium (Playwright) dengan viewport 390 px dan CSS Tailwind hasil build; ukur `scrollWidth` harus sama dengan lebar layar.
- **Piagam Penghargaan** (`openPiagamModal`; istilah lama sudah diganti di seluruh aplikasi dan dokumen): kertas A4 lanskap bergaya piagam resmi: bingkai merah bertekstur, panel putih, garis emas dengan hiasan sudut, hiasan sudut emas berbentuk siku lengkung (busur cekung, dua rosetta setengah lingkaran di tepi, kipas sinar di sudut, busur putus-putus) yang digambar sebagai SVG di `piagamCornerSvg()`, kop (medali bulat berisi kartu domino, nama liga huruf kapital berjarak, segel tahun season), judul merah "PIAGAM PENGHARGAAN", nomor, nama penerima berhuruf tulisan tangan (Great Vibes), uraian, tanggal, dan penyelenggara. Ukuran semua huruf memakai satuan `cqw` (persen lebar piagam) sehingga pratinjau di HP tinggal mengecil. Cetak/Simpan PDF memakai `@page` A4 lanskap dan harus tetap satu halaman. Nomor piagam: `urutan/DL/ID-season/tahun`. Tidak memakai lambang negara.
- **Tampilan mengikuti komponen PI yang aktif** (`piFlags`): tabel dan kartu Statistik (`statsColumns()`), bar "Dominasi Klasemen", dan cincin "Rasio & Efisiensi Musim" di Dashboard hanya menampilkan komponen yang dihidupkan. Dom tampil hanya bila dinyalakan; bila Kalah dimatikan, kolom Kalah, Loss Rate, dan Worst Record ikut tersembunyi. Ekspor Excel/CSV tetap memuat semua kolom.
- **Loss Rate** (bukan lagi "Loss Control") ditampilkan apa adanya: makin kecil makin baik. Dulu kartu menampilkan 100 − Loss Rate.
- Kartu **Dominasi Klasemen**: nama pemuncak ditampilkan paling besar (3xl sampai 4xl, tebal, dengan 👑) di bagian atas, lalu PI, lencana #1 Top, dan keterangan; bar komponen ada di bawahnya dalam dua kolom.
- Input Skor di HP: tiap pemain punya kartu dengan empat penghitung (Kalah, Dom, Ratus, Ribu) dalam grid 2 kolom; tombol minus/plus 44 px. Layar kecil diuji sampai lebar 360 px; semua tombol aksi sesi membungkus ke baris baru.
- **Tabel Statistik bisa diurutkan.** Klik judul kolom (Pemain, tiap kolom angka dan rasio, Worst Record, PI): klik pertama terbesar dulu (Pemain: A ke Z), klik kedua dibalik, klik ketiga kembali ke peringkat awal. Pemain yang belum bersyarat selalu di bawah saat mengurutkan PI. Di HP (tabel diganti kartu) tersedia pilihan **Urutkan** dan tombol panah untuk membalik. Urutan disimpan di `app._statsSort` selama aplikasi terbuka; bila kolomnya disembunyikan pengaturan komponen PI, urutan diabaikan. Logika: `sortStats`, `sortedStats`, `statsSortValue`.
- **Tampilan Statistik di HP** punya dua pilihan (tombol "📊 Tabel" dan "🃏 Satu-satu" di atas daftar, hanya tampil di HP): **Tabel** adalah bawaan, sama dengan tabel layar lebar dan bisa digeser ke samping dengan kolom Pemain menempel di kiri (`sticky`); **Satu-satu** adalah kartu per pemain dengan pilihan Urutkan. Pilihan diingat di peramban (`localStorage` kunci `domino_stats_view`, lewat `statsView()` dan `setStatsView()`). Layar lebar selalu memakai tabel.
- **Input Skor: sesi terbaru di paling atas** (urut tanggal sesi menurun, lalu nomor sesi menurun). Game di dalam satu sesi tetap berurutan dari yang pertama.
- Lencana status sesi (kartu sesi di Input Skor) berupa pil rapi di baris sendiri di bawah judul: "● AKTIF" (titik hijau berdenyut) atau "🔒 DITUTUP" versi ikon gembok SVG, `whitespace-nowrap` agar tidak pecah baris. Judul sesi panjang membungkus tanpa menggeser lencana. Teks deskripsi tab Statistik sama di mode Tabel dan Satu-satu sehingga tombol pilihan tidak bergeser.
- **Rekap di kartu sesi** (Input Skor) kini menampilkan jumlah **Ratus dan Ribu per pemain pada sesi itu**, misalnya "Andi: 4x Ratus" dan "Hendra: 5x Ribu" (Ratus dulu, terbanyak di depan, lalu Ribu), menggantikan rekap total kekalahan. Rekap Dom (menang) tetap ada sebagai bagian terpisah di bawahnya. Jumlah kalah tetap terlihat di tiap baris game dan di Statistik.
- **Urutan kartu Dashboard** (satu kolom di HP; di layar lebar tiga baris berpasangan 5/7 dan 7/5): 1) MVP hari terakhir bermain, 2) Aktivitas Tempat Nongkrong, 3) Dominasi Klasemen, 4) Rekap Sesi Pertandingan Terakhir, 5) Rasio & Efisiensi Musim, 6) Musim Aktif. Kartu "Pertandingan Terakhir Meja" (tabel 5 game) sudah diganti.
- **Rekap Sesi Pertandingan Terakhir**: memakai sesi terbaru di season aktif yang sudah punya minimal satu game (sesi kosong dilewati). Menampilkan nama sesi, lencana status, tanggal, lokasi, jumlah game, lalu jumlah **Ratus** dan **Ribu** per pemain dalam dua kelompok terpisah ("Andi: 4x Ratus", "Candra: 5x Ribu"). Tidak menampilkan kalah maupun Dom. Datanya memakai `sessionRatusRibuRecap()`, yang juga dipakai rekap di kartu sesi (Input Skor).
- **Piagam hanya bisa dicetak setelah season berakhir** (`isSeasonLocked()`, yaitu status `finalized`). Selama season berjalan, tab Penghargaan menampilkan spanduk "Season belum berakhir" dan tiap penghargaan hanya punya tombol **Pratinjau Piagam** (ikon mata). Pratinjau membuka piagam dengan cap diagonal "PRATINJAU" (`.pg-watermark`) dan tanpa tombol Cetak/Simpan PDF. Setelah finalisasi (atau saat membuka season arsip yang sudah final), tombolnya menjadi **Cetak Piagam Digital** dan piagam resmi tanpa cap. Pembatasan ini ada di tampilan saja (mencetak halaman lewat peramban di mode pratinjau tetap membawa cap).
- **Mode malam (tema gelap).** Tombol bulan/matahari di header (`toggleTheme()`, `applyTheme()`); pilihan disimpan di peramban (`localStorage` kunci `domino_theme`), dan bila belum memilih mengikuti pengaturan HP (`prefers-color-scheme`). Skrip kecil di `<head>` memasang kelas `dark` pada `<html>` sebelum halaman digambar (tanpa kedipan) dan mengatur `theme-color`. Cara kerja: semua warna Tailwind keluarga amber, slate, stone, rose, sky, emerald, yellow, violet, red dan seluruh `domino-*` dibuat dari variabel CSS `rgb(var(--nama) / <alpha-value>)` (konfigurasi di `tailwind.config.cjs` dan di cadangan CDN `index.html`, harus identik); nilai terang ada di `:root`, nilai gelap di `html.dark` (skala terbalik: 50 jadi 950; slate dibuat khusus agar teks redup tetap terbaca). `.bg-white` dibelokkan ke `--surface`. "Pulau" yang latarnya tetap gelap atau kuning terang (`.bg-domino-darkCard`, `.bg-domino-black`, `.bg-domino-yellow`, `.bg-domino-yellowDark`, `.from-amber-500`) memakai kembali nilai tema terang agar teks di dalamnya tetap terbaca. Piagam sengaja selalu terang (warna tetap) agar hasil cetak benar. Karakter MVP (`mascotSvg`) memakai kelas `mv-limb` dan `mv-limb-fill` untuk garis tepi kaki, sepatu, tangan, badan, dan mahkota yang berubah terang di mode malam; mata, mulut, dan garis tengah badan tetap gelap karena berada di atas badan yang terang. Warna baru wajib memakai kelas Tailwind dari keluarga di atas (bukan kode hex) supaya ikut berganti tema; teks di atas latar terang tetap (kuning, merah, hijau solid) memakai pulau atau `text-white`. Uji menjaga kontras teks tema gelap (WCAG) dan kelengkapan variabel.
- **Ucapan di Dashboard**: "Selamat pagi/siang/sore/malam, nama" di atas kartu pertama, menurut jam perangkat saat dashboard dibuka (pagi 04.00-10.59, siang 11.00-14.59, sore 15.00-17.59, malam 18.00-03.59) dengan ikon dan tanggal hari ini (`greetingFor()`).
- **Manajemen Dataset dihapus dari Pengaturan** (tombol Muat Ulang Dataset [DEMO] dan Beralih ke Data Asli) agar data tidak hilang tanpa sengaja atau karena iseng. Perintah server `reset_real` dan `load_demo` kini wajib kata sandi paksa dan FINAL (`BAD_MODE` bila tanpa kata sandi), jadi pemain biasa tidak bisa memanggilnya.

## 9. Struktur file

Akar proyek:

- `index.html`, `app.js` (tampilan dan logika klien, sekitar 3.100 baris), `dominoLogic.js` (statistik, penghargaan, MVP, aktivitas, tren; murni, dipakai klien dan server), `demoData.js`, `favicon.svg`, `google-apps-script.js`, `tailwind.config.cjs` dan `tailwind.input.css` (pembangun CSS; hasilnya `tailwind.css` dibuat oleh workflow Pages, bukan disimpan di repositori)
- `server.cjs`: pembungkus HTTP untuk cara A (tanpa dependensi)
- `package.json` (skrip: `start`, `sync`, `test`; `"type": "module"`, Node 18 atau lebih)
- `config.example.js` (salin menjadi `config.js`; isi `API_URL`), `config.example.json` (salin menjadi `config.local.json`; isi `force_password`), `.gitignore`
- Dokumen: `README.md`, `DEPLOY.md`, `SUPABASE-GITHUB.md`, dan dokumen ini

Folder:

- `engine/engine.js`: seluruh aturan dan rute (sekitar 950 baris). `engine/store-file.js` (penyimpanan berkas untuk cara A). `engine/store-supabase.js` (penyimpanan PostgREST untuk cara B; kunci format `sb_` dikirim hanya lewat header `apikey`, kunci lama lewat `apikey` dan `Authorization`).
- `supabase/functions/api/index.ts`: pintu masuk Edge Function (CORS, membaca kunci dari `SUPABASE_SECRET_KEYS` atau `SUPABASE_SERVICE_ROLE_KEY`, `EdgeRuntime.waitUntil` untuk sinkron Sheets). `supabase/functions/_shared/`: **salinan** `engine.js`, `store-supabase.js`, `dominoLogic.js`, `demoData.js` (Edge Function hanya boleh mengimpor dari foldernya). `supabase/migrations/20260101000000_init.sql`: empat tabel dan penguncian. `supabase/config.toml`: `verify_jwt = false` untuk fungsi `api`.
- `scripts/sync-supabase.mjs` (menyalin file bersama ke `_shared`; `--check` memeriksa), `scripts/run-tests.mjs`, `scripts/smoke-test.mjs`
- `.github/workflows/`: `pages.yml`, `deploy-supabase.yml`, `keepalive.yml`, `test.yml`
- `test/`: seluruh uji dan perkakas uji (bagian 11)

Aturan emas: setelah mengubah `engine/*`, `dominoLogic.js`, atau `demoData.js`, jalankan `npm run sync` agar salinan Edge Function ikut berubah. `npm test` dan workflow deploy memeriksanya dan gagal bila berbeda. Jangan mengedit salinan di `_shared` dengan tangan.

---

## 10. Konfigurasi dan pemasangan

Variabel dan rahasia (hanya nama; nilai ada pada pemilik):

- Server Node: `PORT`, `DATA_DIR`, `TIMEZONE` (bawaan Asia/Jakarta), `TRUST_PROXY=1` (di belakang proxy), `ALLOWED_ORIGIN` (bila tampilan di domain lain), `FORCE_PASSWORD` (atau `config.local.json`), `INITIAL_DATA` (`real` atau `demo`).
- Edge Function (Supabase, menu Edge Functions, Secrets): `FORCE_PASSWORD`, `ALLOWED_ORIGIN` (alamat tampilan tanpa garis miring dan tanpa folder), `INITIAL_DATA`, `TIMEZONE`. `SUPABASE_URL` dan kunci rahasia tersedia otomatis; nama rahasia buatan sendiri tidak boleh diawali `SUPABASE_`.
- GitHub (Settings repositori, Secrets and variables, Actions): rahasia `SUPABASE_ACCESS_TOKEN` (token akun berawalan `sbp_`, izin Edge Functions Read-write untuk proyek ini); variabel `API_URL` (alamat API di atas) dan `SUPABASE_PROJECT_REF`.
- `config.js` pada situs diisi otomatis oleh workflow Pages dari variabel `API_URL`.

Workflow:

- `pages.yml`: tiap push ke `main` (atau manual) menyusun folder situs dari file tampilan dan `config.js`, lalu menayangkannya ke GitHub Pages. Pengaturan Pages: Source = GitHub Actions.
- `deploy-supabase.yml`: tiap perubahan di `supabase/**`, `engine/**`, `dominoLogic.js`, `demoData.js` (atau manual): memeriksa sinkronisasi, memasang Supabase CLI, lalu `supabase functions deploy api --remote="$PROJECT_REF" --no-verify-jwt --yes`. Dilewati bila `SUPABASE_PROJECT_REF` kosong.
- `keepalive.yml`: tiap hari memanggil `/ping` agar proyek gratis tidak dijeda.
- `test.yml`: menjalankan `npm test` tiap push.

Prosedur memperbarui (yang dipakai pemilik): ekstrak ZIP terbaru, lalu di GitHub Add file, Upload files, seret **isi** folder (bukan folder induknya, termasuk `.github`), Commit changes. Perubahan pada tampilan memicu Pages otomatis. Perubahan pada `engine/` atau `supabase/` memicu deploy fungsi otomatis. Setelah selesai, muat ulang situs dengan Ctrl+F5. Jangan memakai fitur baru yang butuh perubahan fungsi (misalnya kolom lokasi) sebelum workflow deploy fungsi hijau, karena fungsi lama mengabaikan isian itu tanpa pesan galat.

Memasang dari nol: ikuti `SUPABASE-GITHUB.md` (buat proyek Supabase, jalankan SQL, deploy fungsi, atur rahasia, repositori GitHub publik, Pages, variabel `API_URL`, smoke test, ganti PIN). Menjalankan lokal: `npm start`, buka `http://localhost:3000`. Panduan server Node di internet: `DEPLOY.md`.

Uji asap (Windows, satu baris, jalankan di Command Prompt bukan di jendela Node.js interaktif):

```
node scripts/smoke-test.mjs https://<REF>.supabase.co/functions/v1/api --origin https://<USER>.github.io --supabase-url https://<REF>.supabase.co --anon-key <KUNCI_PUBLISHABLE> --write
```

---

## 11. Pengujian

Perintah: `npm test` menjalankan semua suite pada dua target: `node` (server Node) dan `edge` (Edge Function dengan Supabase tiruan). Jumlah pemeriksaan pada uji terakhir (semua lulus):

- Target node: `mvp` 50, `server` 77, `admin` 71, `sessions` 27, `initial-data` 5, `client-login` 60, `client-features` 175, `dashboard` 53, `modals` 93.
- Target edge: `server` 74 (tiga uji khusus file statis dilewati), `admin` 71, `sessions` 27, `initial-data` 5, `client-login` 60, `client-features` 175, `dashboard` 53, `modals` 93, `keys` 15 (kunci Supabase format baru dan lama).
- Uji browser sungguhan di Chromium (`bash test/e2e-browser.sh`, butuh Python dan Playwright): 38 lulus pada skenario normal (tampilan dan API di dua alamat berbeda, dua "HP" saling melihat perubahan, pengesahan lintas perangkat, menu samping, pop-up, dashboard tanpa NaN) dan 3 lulus pada skenario CORS salah (browser memblokir dengan pesan jelas).
- Uji asap terhadap deployment asli: 18 lulus.

Perkakas uji: `test/helpers.mjs` (menjalankan target), `test/mock-postgrest.mjs` (PostgREST tiruan yang ketat: menolak kolom atau filter tak dikenal, meniru aturan kunci Supabase), `test/edge-harness.mjs` (menjalankan `supabase/functions/api/index.ts` sebagai server HTTP di Node), `test/e2e-browser.*`.

Yang belum bisa diuji oleh pengembang: SQL di Postgres asli dan runtime Edge Function asli (diverifikasi oleh smoke test pemilik), workflow GitHub Actions, hasil build Tailwind di GitHub Actions, dan tampilan akhir (lingkungan pengembang tidak punya internet; uji browser memakai CSS tiruan untuk bagian yang diuji). Uji klien memakai DOM tiruan; uji browser melengkapi.

---

## 12. Keputusan desain dan alasan

- **Satu mesin untuk dua target** agar aturan tidak bisa berbeda; penyimpanan diabstraksikan.
- **Data sebagai satu dokumen JSON** dengan kunci optimistik: sederhana, atomik, cukup untuk skala liga.
- **Supabase tanpa Supabase Auth.** PIN dan sesi sendiri, karena pemain tidak punya email dan PIN adalah kebiasaan yang diminta pemilik. Fungsi dipasang tanpa verifikasi JWT.
- **PIN bawaan dari ID** atas permintaan pemilik. Risikonya (mudah ditebak) sudah dijelaskan; mitigasinya Ubah PIN (5 sampai 6 angka) dan Reset PIN. PIN 5 sampai 6 angka dipilih agar tidak bentrok dengan PIN bawaan 4 angka dan login cukup dengan PIN saja.
- **Pengesahan 1 pemain** (awalnya 2; diturunkan atas permintaan pemilik setelah login membuat identitas pemain terverifikasi).
- **Koreksi cepat 10 menit** untuk salah ketik tepat setelah input; **kata sandi paksa** untuk keadaan darurat; **FINAL** sebagai pengaman salah klik untuk aksi besar (bukan kunci keamanan).
- **Pop-up tidak menutup karena klik di luar** agar isian tidak hilang; pop-up tanpa tombol tutup dilarang (diaudit oleh uji).
- **Dashboard tanpa angka contoh.** Nilai cadangan yang pernah tertanam dihapus; keadaan kosong dinyatakan dengan "—" dan pesan.
- **Lokasi sesi sebagai kolom baru** agar grafik aktivitas mengikuti tempat nongkrong.
- **Polling 15 detik pada Supabase** karena kuota gratis pemanggilan fungsi (500.000 per bulan menurut dokumentasi saat itu) dan batas CPU 2 detik per permintaan.
- **Repositori GitHub publik** karena Pages gratis mensyaratkannya; aman karena tidak ada rahasia di kode.
- **Sanitasi di server**, bukan hanya di klien, karena banyak tempat lama menampilkan teks mentah.

---

## 13. Pelajaran dari masalah yang sudah terjadi

- **Kunci Supabase format baru.** Proyek baru memakai `sb_publishable_...` dan `sb_secret_...` (kunci lama `anon` dan `service_role` dijadwalkan berhenti dipakai). Kunci format `sb_` bukan JWT: kirim hanya lewat header `apikey`, jangan lewat `Authorization`. Edge Function membaca kunci dari `SUPABASE_SECRET_KEYS` (kamus JSON, nama `default`) atau `SUPABASE_SERVICE_ROLE_KEY`. Sudah ditangani dan diuji.
- **CLI Supabase terbaru meminta konfirmasi** saat deploy dari CI; perlu `--yes`. Bendera `--project-ref` ditandai usang; dipakai `--remote=<ref>`. Token akun kini bisa dibatasi izinnya; workflow sengaja tidak memakai `supabase link` atau `db push` (butuh izin lebih banyak); tabel dibuat sekali lewat SQL Editor.
- **Jalur Windows dengan spasi.** `new URL(...).pathname` menghasilkan `%20` dan awalan `/C:` yang salah di Windows. Selalu pakai `fileURLToPath` untuk jalur berkas dan `pathToFileURL(...).href` untuk `import()` dinamis. Sudah diperbaiki di semua skrip dan uji, dan suite dijalankan dari folder berspasi untuk membuktikannya.
- **Folder `.github` sering tidak ikut terunggah** lewat seret-dan-lepas; bila daftar workflow kosong, buat berkasnya langsung di GitHub (Add file, Create new file, ketik `.github/workflows/nama.yml`). Unduhan kartu file satu per satu menghilangkan struktur folder dan nama kembar saling menimpa, jadi selalu kirim satu ZIP utuh.
- **Salah jendela terminal.** Perintah `node ...` dijalankan di jendela Node.js interaktif (tanda `>`) dan tanda `\` di akhir baris hanya untuk Linux/Mac. Di Windows buka Command Prompt dan tulis satu baris.
- **Alamat API.** `.../rest/v1/` (database langsung) bukan alamat aplikasi; yang benar berakhiran `/functions/v1/api`.
- **Nilai cadangan tertanam di dashboard** (91.7, 54, 84, 22 dan nama pemain pertama) menyesatkan; semuanya sudah digantikan hitungan nyata.
- **Pada pengembangan**: `pkill -f` dengan pola yang juga muncul di baris perintah sendiri mematikan shell sendiri (pakai pola `[x]xxx`); proses uji yang tersisa menahan port dan membuat uji berikutnya gagal palsu; shell pengembang adalah `sh`, bukan `bash`, untuk substitusi tertentu.
- **Penyimpanan di sandbox pengembang tanpa internet:** Tailwind CDN tidak dapat dimuat, sehingga tampilan penuh tidak bisa dilihat; selalu katakan hal ini dan minta tangkapan layar dari pemilik.
- **Peringatan "Node.js 20 is deprecated"** pada workflow berasal dari versi action `@v4`; tidak berbahaya. Perbarui versi action bila GitHub mewajibkannya.

---

## 14. Keterbatasan dan risiko yang diketahui

- PIN bawaan mudah ditebak; pada situs publik ini risiko nyata sampai semua pemain mengganti PIN. Pemain bawaan yang tidak dipakai tetap bisa dimasuki dengan PIN bawaannya.
- Pemain nonaktif tidak bisa masuk (sudah dikerjakan). Pemain nonaktif tetap tampil di data lama dan statistik.
- Pembatas percobaan membaca alamat IP dari `cf-connecting-ip` (diisi Cloudflare, tidak bisa dipalsukan), lalu `x-real-ip`, lalu `x-forwarded-for` (cadangan; klien bisa memalsukannya). Belum terbukti di Supabase asli header mana yang terisi: `smoke-test.mjs` kini melapor `ip_detected` dari `/ping`. Jaring pengaman: batas total 200 percobaan masuk per 10 menit dari siapa pun, dan bila IP tidak terdeteksi batas per-IP dilonggarkan dari 12 menjadi 60 salah per 3 menit agar satu orang tidak mengunci semua.
- Hapus pemain hanya untuk pemain tanpa riwayat apa pun (ketik FINAL; minimal 4 pemain aktif harus tersisa; akun sendiri tidak bisa dihapus). Pemain yang sudah pernah bermain hanya bisa dinonaktifkan. Tidak ada log keluar paksa untuk semua sesi selain mereset data.
- Supabase gratis: proyek dijeda bila aktivitas sangat sedikit seminggu (workflow jaga-aktif membantu tetapi bukan jaminan; GitHub bisa menonaktifkan workflow terjadwal pada repositori yang lama tanpa aktivitas); tidak ada cadangan otomatis yang bisa diandalkan, jadi Unduh Cadangan mingguan ke tempat lain sangat disarankan.
- Sinkron Google Sheets: kolom Lokasi (kolom G di sheet `03_Data_Sesi`) kini dikirim, tetapi hanya setelah pemilik menempel skrip terbaru dan men-deploy ulang (Deploy, Manage deployments, ikon pensil, Version: New version, Deploy). Tiap perubahan tetap mengirim data penuh.
- Perubahan bersamaan ditangani dengan percobaan ulang (maksimal 5), pada beban sangat tinggi bisa mengembalikan galat "sibuk".
- Sesi login Supabase tersimpan di database (bertahan saat fungsi restart); pada server Node, restart memaksa semua orang masuk lagi.
- CSS dibangun oleh workflow Pages (`tailwindcss@3.4.17`, `tailwind.config.cjs`) menjadi `tailwind.css`. Bila build gagal atau file tidak ada (misalnya dijalankan lokal), `index.html` otomatis memuat Tailwind CDN. Bagian ini belum teruji di lingkungan pengembang (tanpa internet): pemilik perlu memeriksa tampilan setelah deploy. Tidak ada proses build untuk JavaScript.
- Zona waktu: "hari ini" dan jam game mengikuti `TIMEZONE` server (bawaan Asia/Jakarta), bukan perangkat.

---

## 15. Pekerjaan lanjutan (usulan)

- Pembaruan langsung tanpa polling (Supabase Realtime lewat WebSocket) sengaja belum dikerjakan: tidak bisa diuji tanpa Supabase asli dan internet; polling 15 detik dengan pemeriksaan nomor revisi sudah cukup. Dikerjakan hanya bila kuota atau kecepatan menjadi masalah.
- Memeriksa hasil build Tailwind di situs yang tayang dan hasil `ip_detected` pada uji asap (lihat bagian 14).
- Memperbarui versi action GitHub dan menyematkan versi Supabase CLI.
- Fitur turunan yang mungkin diminta: statistik per lokasi, ekspor PDF klasemen, notifikasi usulan menunggu pengesahan.

---

## 16. Teks siap tempel untuk percakapan baru

Salin blok berikut ke awal percakapan baru, lalu lampirkan `domino-league.zip` terbaru dan dokumen ini.

```
Saya melanjutkan proyek "Domino League", aplikasi web pencatat skor sesi nongkrong domino
(klasemen, 8 penghargaan, arsip season, riwayat perubahan, sinkron Google Sheets).
Bahasa: Indonesia. Saya pemula teknis, pakai Windows (Command Prompt) dan GitHub berbahasa Inggris:
beri langkah klik demi klik dengan nama menu yang tepat. Perubahan selalu saya terima sebagai satu
berkas domino-league.zip utuh (dengan folder .github) yang saya unggah ke GitHub.

Arsitektur: tampilan statis di GitHub Pages (akun ikhsanhdytlbs) memanggil Supabase Edge Function "api"
(proyek grnpghbjoyzslrgrwqfn, alamat API .../functions/v1/api). Seluruh aturan ada di engine/engine.js
(dipakai juga oleh server.cjs untuk menjalankan lokal). Data satu dokumen JSON di tabel league_state.
Login PIN (bawaan 4 angka dari ID pemain, PIN sendiri 5 sampai 6 angka), pengesahan 1 pemain untuk
mengubah game lama, kata sandi paksa untuk darurat, "FINAL" untuk aksi besar. Setelah mengubah engine/,
dominoLogic.js, atau demoData.js wajib jalankan `npm run sync`. `npm test` harus lulus (target node dan edge).

Status: sudah live; uji asap 18/18 lulus; data mulai kosong. Baca RANGKUMAN-PROYEK.md (bagian 3, 13, 14)
sebelum mengubah apa pun. Jangan pernah meminta atau menuliskan kata sandi paksa, token, atau kunci rahasia.
Tugas saya sekarang: <tulis permintaan di sini>
```
