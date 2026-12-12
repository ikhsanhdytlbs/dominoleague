// Uji: akun nonaktif, hapus pemain, cadangan otomatis server, deteksi IP.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { target } from './helpers.mjs';
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dla-'));
const T = target({ port: 4900, dataDir: DIR });
const B = T.base;
const post = async (p, body, token) => { const r = await fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Session': token } : {}) }, body: JSON.stringify(body || {}) }); const j = await r.json(); j.http = r.status; return j; };
const login = pin => post('/api/login', { pin });
const cmd = (tk, command, payload = {}, extra = {}) => post('/api/command', { command, payload, ...extra }, tk);
const state = async tk => { const r = await fetch(B + '/api/state', { headers: tk ? { 'X-Session': tk } : {} }); const j = await r.json(); j.http = r.status; return j; };
let ok = 0, bad = 0;
const t = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  -> ' + String(JSON.stringify(x)).slice(0, 200))); };
const PW = { mode: 'force', password: 'CURANGDOSA' };

await T.start();
let r = await (await fetch(B + '/api/ping')).json();
t('ping melaporkan IP klien terdeteksi', r.ok === true && r.ip_detected === true, r);

const tkB = (await login('0002')).token;
const tk9 = (await login('0009')).token;
t('sesi Iwan aktif sebelum dinonaktifkan', (await state(tk9)).http === 200);

// ---- akun nonaktif
r = await cmd(tkB, 'toggle_player', { player_id: 'PL02' }); t('tidak bisa menonaktifkan akun sendiri', r.code === 'SELF', r);
r = await cmd(tkB, 'toggle_player', { player_id: 'PL09' }); t('menonaktifkan Iwan', r.ok, r);
r = await login('0009'); t('akun nonaktif tidak bisa masuk dengan PIN bawaan', r.http === 401 && r.code === 'BAD_PIN', r);
t('sesi akun nonaktif langsung batal', (await state(tk9)).http === 401);
r = await cmd(tk9, 'add_player', { name: 'Penyusup' }); t('perintah dari sesi akun nonaktif ditolak', r.http === 401, r);
r = await cmd(tkB, 'toggle_player', { player_id: 'PL09' }); t('mengaktifkan Iwan lagi', r.ok, r);
r = await login('0009'); t('Iwan bisa masuk lagi setelah diaktifkan', r.ok, r);

// ---- hapus pemain
r = await cmd(tkB, 'add_player', { name: 'Tamu Hapus' }); const newId = r.data && r.data.player_id; t('tambah pemain baru', r.ok && !!newId, r);
r = await cmd(tkB, 'delete_player', { player_id: newId }); t('hapus pemain tanpa FINAL ditolak', r.code === 'NEED_FINAL', r);
r = await cmd(tkB, 'delete_player', { player_id: 'PL01' }, { confirm: 'FINAL' }); t('pemain yang sudah punya game tidak bisa dihapus', r.code === 'HAS_HISTORY', r);
r = await cmd(tkB, 'delete_player', { player_id: 'PL02' }, { confirm: 'FINAL' }); t('tidak bisa menghapus akun sendiri', r.code === 'SELF', r);
r = await cmd(tkB, 'delete_player', { player_id: newId }, { confirm: 'FINAL' });
let s = await state(tkB);
t('pemain tanpa riwayat bisa dihapus dan tercatat', r.ok && !s.players.some(p => p.player_id === newId) && s.audit_log[0].action === 'delete_player', s.audit_log[0]);
r = await login('0011'); t('PIN pemain yang dihapus tidak berlaku', r.http === 401, r);

// ---- Dom (menang) dan komponen perhitungan PI
r = await cmd(tkB, 'add_match', { session_id: 'SES004', players: ['PL01', 'PL02', 'PL03', 'PL04'], losses: { PL02: 1 }, ratus: {}, ribu: {}, dom: { PL01: 2, PL03: 1 }, notes: 'uji dom' });
const domMatch = r.data && r.data.match_id; s = await state(tkB);
const domEv = s.special_events.filter(e => e.match_id === domMatch && e.event_type === 'DOM');
t('game dengan Dom tersimpan: Dom PL01 = 2 dan PL03 = 1', r.ok && domEv.length === 2 && domEv.find(e => e.player_id === 'PL01').quantity === 2 && domEv.find(e => e.player_id === 'PL03').quantity === 1, domEv);
t('Dom tidak tercampur dengan Ratus dan Ribu', !s.special_events.some(e => e.match_id === domMatch && e.event_type !== 'DOM'));
r = await cmd(tkB, 'edit_match', { match_id: domMatch, session_id: 'SES004', players: ['PL01', 'PL02', 'PL03', 'PL04'], losses: { PL02: 1 }, ratus: { PL04: 1 }, ribu: {}, dom: { PL01: 3 }, notes: 'uji dom' }, { mode: 'direct' }); s = await state(tkB);
const domEv2 = s.special_events.filter(e => e.match_id === domMatch);
t('edit game: Dom berubah, Ratus ikut, event lama terganti', r.ok && domEv2.some(e => e.event_type === 'DOM' && e.player_id === 'PL01' && e.quantity === 3) && !domEv2.some(e => e.event_type === 'DOM' && e.player_id === 'PL03') && domEv2.some(e => e.event_type === 'S100' && e.player_id === 'PL04'), domEv2);
t('pengaturan bawaan: Dom belum ikut PI', s.settings.pi_use_dom === false && s.settings.pi_use_s100 === true && s.settings.pi_use_s1000 === true && s.settings.pi_use_loss === true, s.settings);
r = await cmd(tkB, 'update_settings', { settings: { pi_use_dom: true } }); t('ubah komponen PI tanpa FINAL ditolak', r.code === 'NEED_FINAL', r);
r = await cmd(tkB, 'update_settings', { settings: { pi_use_dom: true } }, { confirm: 'FINAL' }); s = await state(tkB);
t('Dom dinyalakan dengan FINAL (tanpa kata sandi paksa), tercatat', r.ok && s.settings.pi_use_dom === true && s.audit_log[0].action === 'update_settings', s.audit_log[0]);
r = await cmd(tkB, 'update_settings', { settings: { pi_use_s100: false, pi_use_s1000: false, pi_use_loss: false, pi_use_dom: false } }, { confirm: 'FINAL' });
t('semua komponen dimatikan ditolak', r.code === 'BAD_SETTING', r);
r = await cmd(tkB, 'update_settings', { settings: { pi_use_dom: false } }, { confirm: 'FINAL' }); s = await state(tkB);
t('Dom dimatikan lagi', r.ok && s.settings.pi_use_dom === false);
// ---- model poin setara Dom (Dom 1, Ratus 6, Ribu 9)
r = await cmd(tkB, 'update_settings', { settings: { pi_mode: 'poin' } }); t('ganti model PI tanpa FINAL ditolak', r.code === 'NEED_FINAL', r);
r = await cmd(tkB, 'update_settings', { settings: { pi_mode: 'ngawur' } }, { confirm: 'FINAL' }); t('model PI tidak dikenal ditolak', r.code === 'BAD_SETTING', r);
r = await cmd(tkB, 'update_settings', { settings: { pt_s100: 100 } }, { confirm: 'FINAL' }); t('bobot di atas 99 ditolak', r.code === 'BAD_SETTING', r);
r = await cmd(tkB, 'update_settings', { settings: { pt_s1000: -1 } }, { confirm: 'FINAL' }); t('bobot negatif ditolak', r.code === 'BAD_SETTING', r);
r = await cmd(tkB, 'update_settings', { settings: { pt_dom: 'abc' } }, { confirm: 'FINAL' }); t('bobot bukan angka ditolak', r.code === 'BAD_SETTING', r);
r = await cmd(tkB, 'update_settings', { settings: { pi_mode: 'poin', pi_use_dom: true, pt_dom: 1, pt_s100: 6, pt_s1000: 9, pt_loss: 1 } }, { confirm: 'FINAL' }); s = await state(tkB);
t('model poin dengan bobot 1/6/9/1 diterima dan tersimpan', r.ok && s.settings.pi_mode === 'poin' && s.settings.pt_s100 === 6 && s.settings.pt_s1000 === 9 && s.settings.pt_dom === 1 && s.settings.pi_use_dom === true, s.settings);
r = await cmd(tkB, 'update_settings', { settings: { pt_dom: 0, pt_s100: 0, pt_s1000: 0, pt_loss: 0 } }, { confirm: 'FINAL' }); t('model poin dengan semua bobot 0 ditolak', r.code === 'BAD_SETTING', r);
r = await cmd(tkB, 'update_settings', { settings: { pt_s100: 5.5 } }, { confirm: 'FINAL' }); s = await state(tkB); t('bobot desimal diterima', r.ok && s.settings.pt_s100 === 5.5, s.settings.pt_s100);
r = await cmd(tkB, 'update_settings', { settings: { pi_mode: 'persentil', pi_use_dom: false, pt_s100: 6 } }, { confirm: 'FINAL' }); s = await state(tkB);
t('kembali ke model persentil', r.ok && s.settings.pi_mode === 'persentil' && s.settings.pi_use_dom === false && s.settings.pt_s100 === 6);
r = await cmd(tkB, 'delete_match', { match_id: domMatch }, { mode: 'direct' }); s = await state(tkB);
t('hapus game: event Dom ikut terhapus', (r.ok || r.code === 'NEEDS_APPROVAL') && (r.code === 'NEEDS_APPROVAL' || !s.special_events.some(e => e.match_id === domMatch)), r);

// ---- kursi tambahan: satu game 4 sampai 8 pemain berbeda (main bergantian)
const seatGame = (players, extra = {}) => cmd(tkB, 'add_match', { session_id: 'SES004', players, losses: {}, ratus: {}, ribu: {}, dom: {}, notes: 'uji kursi', ...extra });
r = await seatGame(['PL01', 'PL02', 'PL03']); t('3 pemain ditolak (minimal 4)', r.code === 'BAD_PLAYERS' && r.error.includes('4 sampai 8'), r);
r = await seatGame(['PL01', 'PL02', 'PL03', 'PL04', 'PL05', 'PL06', 'PL07', 'PL08', 'PL09']); t('9 pemain ditolak (maksimal 8)', r.code === 'BAD_PLAYERS', r);
r = await seatGame(['PL01', 'PL02', 'PL03', 'PL04', 'PL04']); t('pemain kembar ditolak', r.code === 'BAD_PLAYERS', r);
r = await seatGame(['PL01', 'PL02', 'PL03', 'PL04', 'PL99']); t('pemain tidak dikenal ditolak', r.code === 'BAD_PLAYERS', r);
r = await seatGame(['PL01', 'PL02', 'PL03', 'PL04', 'PL05', 'PL06'], { losses: { PL05: 1, PL06: 2 }, dom: { PL05: 1, PL06: 1 }, ribu: { PL06: 1 } }); s = await state(tkB);
const g6 = r.data && r.data.match_id, m6 = s.matches.find(x => x.match_id === g6);
t('game 6 pemain tersimpan lengkap', r.ok && m6 && m6.players.length === 6 && m6.players[5] === 'PL06', m6);
t('event kursi tambahan tercatat (kalah, Dom, Ribu pemain 5 dan 6)', s.loss_events.some(e => e.match_id === g6 && e.player_id === 'PL06' && e.loss_count === 2) && s.special_events.some(e => e.match_id === g6 && e.player_id === 'PL05' && e.event_type === 'DOM') && s.special_events.some(e => e.match_id === g6 && e.player_id === 'PL06' && e.event_type === 'S1000'));
r = await seatGame(['PL01', 'PL02', 'PL03', 'PL04', 'PL05', 'PL06', 'PL07', 'PL08']); t('game 8 pemain (batas atas) diterima', r.ok, r);
r = await seatGame(['PL01', 'PL02', 'PL03', 'PL04']); const g4 = r.data && r.data.match_id;
r = await cmd(tkB, 'edit_match', { match_id: g4, session_id: 'SES004', players: ['PL01', 'PL02', 'PL03', 'PL04', 'PL07'], losses: { PL07: 1 }, ratus: {}, ribu: {}, dom: {}, notes: 'uji kursi' }, { mode: 'direct' }); s = await state(tkB);
t('edit game: 4 pemain menjadi 5 pemain (tamu bergantian)', r.ok && s.matches.find(x => x.match_id === g4).players.length === 5 && s.loss_events.some(e => e.match_id === g4 && e.player_id === 'PL07'), r);
r = await cmd(tkB, 'edit_match', { match_id: g4, session_id: 'SES004', players: ['PL01', 'PL02', 'PL03'], losses: {}, ratus: {}, ribu: {}, dom: {}, notes: '' }, { mode: 'direct' }); t('edit game menjadi 3 pemain ditolak', r.code === 'BAD_PLAYERS', r);

// ---- ubah nama season (hanya season berjalan, ketik FINAL)
s = await state(tkB); const oldSeasonName = s.seasons.find(x => x.season_id === 'SSN-2026-S2').season_name;
r = await cmd(tkB, 'rename_season', { season_id: 'SSN-2026-S2', name: 'Season 2 - Desember 2026' }); t('ubah nama season tanpa FINAL ditolak', r.code === 'NEED_FINAL', r);
r = await cmd(tkB, 'rename_season', { season_id: 'SSN-2026-S2', name: 'ab' }, { confirm: 'FINAL' }); t('nama season terlalu pendek ditolak', r.code === 'BAD_NAME', r);
r = await cmd(tkB, 'rename_season', { season_id: 'SSN-2026-S2', name: '   ' }, { confirm: 'FINAL' }); t('nama season kosong ditolak', r.code === 'BAD_NAME', r);
r = await cmd(tkB, 'rename_season', { season_id: 'SSN-9999-S9', name: 'Season Hantu' }, { confirm: 'FINAL' }); t('season tidak dikenal ditolak', r.code === 'NO_SEASON', r);
r = await cmd(tkB, 'rename_season', { season_id: 'SSN-2026-S2', name: oldSeasonName }, { confirm: 'FINAL' }); t('nama yang sama ditolak', r.code === 'SAME_NAME', r);
const otherSeason = s.seasons.find(x => x.season_id !== 'SSN-2026-S2');
if (otherSeason) { r = await cmd(tkB, 'rename_season', { season_id: 'SSN-2026-S2', name: otherSeason.season_name.toUpperCase() }, { confirm: 'FINAL' }); t('nama kembar dengan season lain ditolak (tanpa peduli huruf besar)', r.code === 'NAME_TAKEN', r); }
if (otherSeason && otherSeason.status !== 'active') { r = await cmd(tkB, 'rename_season', { season_id: otherSeason.season_id, name: 'Nama Baru Arsip' }, { confirm: 'FINAL' }); t('season final dikunci, namanya tidak bisa diubah', r.code === 'SEASON_LOCKED', r); }
r = await cmd(tkB, 'rename_season', { season_id: 'SSN-2026-S2', name: '  Season 2 -   Desember 2026  ' }, { confirm: 'FINAL' }); s = await state(tkB);
t('nama season diubah (spasi dirapikan) dan tercatat di Riwayat', r.ok && s.seasons.find(x => x.season_id === 'SSN-2026-S2').season_name === 'Season 2 - Desember 2026' && s.audit_log[0].action === 'rename_season' && s.audit_log[0].summary.includes('Desember 2026'), s.audit_log[0]);
r = await cmd(tkB, 'rename_season', { season_id: 'SSN-2026-S2', name: oldSeasonName }, { confirm: 'FINAL' }); t('nama dikembalikan seperti semula (agar uji berikutnya tetap sama)', r.ok);

// ---- ganti seluruh data (kosong/contoh) tidak bisa dilakukan sembarang pemain
for (const c of ['reset_real', 'load_demo']) {
  r = await cmd(tkB, c, {}, { confirm: 'FINAL' }); t(`${c}: hanya FINAL tidak cukup (wajib kata sandi paksa)`, r.code === 'BAD_MODE', r);
  r = await cmd(tkB, c, {}, { mode: 'force', password: 'salah', confirm: 'FINAL' }); t(`${c}: kata sandi salah ditolak`, r.code === 'BAD_PASSWORD', r);
  r = await cmd(tkB, c, {}, { mode: 'force', password: 'CURANGDOSA' }); t(`${c}: kata sandi benar tanpa FINAL tetap ditolak`, r.code === 'NEED_FINAL', r);
}
s = await state(tkB); t('data tetap utuh setelah semua percobaan ganti data', s.players.length >= 10 && s.matches.length > 10 && !s.audit_log.some(a => a.action === 'reset_real' || a.action === 'load_demo'));

// ---- cadangan otomatis server
r = await cmd(tkB, 'finalize_season', { season_id: 'SSN-2026-S2' }, { confirm: 'FINAL' }); t('aksi penting (finalisasi) membuat cadangan', r.ok, r);
r = await cmd(tkB, 'list_backups'); t('daftar cadangan tanpa kata sandi ditolak', r.code === 'BAD_MODE', r);
r = await cmd(tkB, 'list_backups', {}, { mode: 'force', password: 'salah' }); t('daftar cadangan dengan kata sandi salah ditolak', r.code === 'BAD_PASSWORD', r);
r = await cmd(tkB, 'list_backups', {}, PW);
const backups = (r.data && r.data.backups) || [];
t('daftar cadangan terbaca (id, waktu, revisi)', r.ok && backups.length >= 1 && !!backups[0].id && !!backups[0].at, r);
t('daftar cadangan tidak membocorkan isi data', !JSON.stringify(r).includes('"secret"') && !JSON.stringify(r).includes('"h":'));
const pick = backups[0].id;
r = await cmd(tkB, 'add_player', { name: 'Setelah Cadangan' }); t('ada perubahan setelah cadangan dibuat', r.ok, r);
r = await cmd(tkB, 'restore_backup', { id: pick }, { confirm: 'FINAL' }); t('pulihkan tanpa kata sandi ditolak', r.code === 'BAD_MODE', r);
r = await cmd(tkB, 'restore_backup', { id: pick }, { mode: 'force', password: 'salah', confirm: 'FINAL' }); t('pulihkan dengan kata sandi salah ditolak', r.code === 'BAD_PASSWORD', r);
r = await cmd(tkB, 'restore_backup', { id: pick }, PW); t('pulihkan tanpa FINAL ditolak', r.code === 'NEED_FINAL', r);
r = await cmd(tkB, 'restore_backup', { id: 'tidak-ada' }, { ...PW, confirm: 'FINAL' }); t('cadangan tidak dikenal ditolak', r.code === 'NO_BACKUP', r);
r = await cmd(tkB, 'restore_backup', { id: '../database.json' }, { ...PW, confirm: 'FINAL' }); t('id berbau jalur berkas ditolak', r.code === 'NO_BACKUP', r);
r = await cmd(tkB, 'restore_backup', { id: pick }, { ...PW, confirm: 'FINAL' });
s = await state(tkB);
t('pulihkan: data kembali ke salinan, riwayat tetap, tercatat PAKSA', r.ok && !s.players.some(p => p.display_name === 'Setelah Cadangan') && s.audit_log[0].action === 'restore_backup' && s.audit_log[0].mode === 'force', s.audit_log[0]);
t('pulihkan: season aktif kembali seperti salinan (belum terkunci)', s.seasons.some(x => x.status === 'active'), s.seasons);

console.log(`\n${ok} lulus, ${bad} gagal`);
T.kill(); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
