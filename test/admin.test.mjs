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
