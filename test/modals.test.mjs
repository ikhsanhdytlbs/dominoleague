// Jendela pop-up (formulir, konfirmasi, dll): tidak boleh tertutup karena klik/ketuk di luar kotak,
// supaya isian yang belum disimpan tidak hilang. Semua jenis pop-up diaudit: masing-masing harus punya tombol tutup sendiri.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { target, ROOT } from './helpers.mjs';

let ok = 0, bad = 0;
const t = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  -> ' + String(JSON.stringify(x)).slice(0, 240))); };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dlm-'));
const T = target({ port: 4860, dataDir: DIR });
await T.start();
const B = T.base;
const realFetch = globalThis.fetch;
globalThis.fetch = (u, o) => { const x = String(u); return realFetch(/^https?:/.test(x) ? x : B + (x.startsWith('/') ? x : '/' + x), o); };

const els = {}; const inputs = {};
const mk = id => els[id] ||= { id, value: '', innerHTML: '', innerText: '', textContent: '', className: '', classList: { _h: false, add(c) { if (c === 'hidden') this._h = true; }, remove(c) { if (c === 'hidden') this._h = false; }, contains(c) { return c === 'hidden' && this._h; } }, addEventListener() {}, querySelectorAll() { return []; }, focus() {}, setAttribute() {}, checked: false };
const host = mk('modal-host');
host.querySelector = function (sel) { return sel === 'form' && this.innerHTML.includes('<form') ? {} : null; };
const docListeners = {}, winListeners = {};
globalThis.document = {
  getElementById: id => (id in inputs ? inputs[id] : mk(id)), querySelectorAll: () => [],
  addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); },
  createElement: () => ({ click() {} }), body: { appendChild() {}, removeChild() {} }, visibilityState: 'visible', activeElement: null
};
globalThis.window = { addEventListener: (type, fn) => { (winListeners[type] ||= []).push(fn); } };
const mkStore = () => { const st = {}; return { getItem: k => st[k] ?? null, setItem: (k, v) => { st[k] = String(v); }, removeItem: k => { delete st[k]; }, _s: st }; };
globalThis.localStorage = mkStore(); globalThis.sessionStorage = mkStore();
let alerts = []; globalThis.alert = m => alerts.push(String(m)); globalThis.confirm = () => true;
globalThis.setInterval = () => 0;
await import(pathToFileURL(path.join(ROOT, 'app.js')).href);
await new Promise(r => setTimeout(r, 300));
const app = window.app;
const typePin = async pin => { app._pin = ''; for (const d of pin) app.pinKey(d); await app.submitLogin(); };
const modal = () => host.innerHTML;

// ---- layar PIN: tanpa ikon di atas ----
t('layar PIN: ikon 🀄 di bagian atas sudah dihapus', !els['login-overlay'].innerHTML.includes('🀄') && els['login-overlay'].innerHTML.includes('Masukkan PIN'));
const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
t('tidak ada lagi ikon 🀄 di tampilan (app.js / index.html)', !appSrc.includes('🀄'));

await typePin('0001');

// ---- penyuntik klik ----
const mkBox = () => ({ classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } }, offsetWidth: 0 });
let box = mkBox();
const fire = tgt => (docListeners.click || []).forEach(fn => fn({ target: tgt }));
const onBackdrop = () => ({ classList: { contains: c => c === 'modal-backdrop' }, closest: () => null, firstElementChild: box });
const onInside = () => ({ classList: { contains: () => false }, closest: () => null });
const onCloseBtn = () => ({ classList: { contains: () => false }, closest: sel => (sel === '[data-close-modal]' ? {} : null) });

// ---- audit semua jenis pop-up ----
await app.cmd('delete_match', { match_id: 'M001' }, { mode: 'propose' });
const proposal = app.state.proposals.find(p => p.status === 'pending');
const award = app.getCalculations().awards.find(a => a.winners.length);
const openers = [
  ['Input skor game (baru)', () => app.openInputMatchModal('SES004')],
  ['Input skor game (ubah)', () => app.openInputMatchModal('SES004', 'M021')],
  ['Sesi baru', () => app.openNewSessionModal()],
  ['Ubah sesi', () => app.openEditSessionModal('SES004')],
  ['Pemain baru', () => app.openNewPlayerModal()],
  ['Ubah pemain', () => app.openEditPlayerModal('PL01')],
  ['Finalisasi season', () => app.openFinalizeModal()],
  ['Season baru', () => { const keep = app.state.seasons.map(s => s.status); app.state.seasons.forEach(s => { s.status = 'finalized'; }); app.openNewSeasonModal(); app.state.seasons.forEach((s, i) => { s.status = keep[i]; }); }],
  ['Menu akun', () => app.openAccountModal()],
  ['Ubah PIN', () => app.openChangePinModal()],
  ['Pilihan ajukan/paksa', () => app.openGameChangeChoice('delete_match', { match_id: 'M021' }, 'Hapus game M021', 'Perlu pengesahan.')],
  ['Kata sandi paksa', () => { app._change = { command: 'delete_match', payload: { match_id: 'M021' }, title: 'Hapus game M021', desc: '' }; app.openForceModal(); }],
  ['Reset PIN', () => app.openResetPin('PL02')],
  ['Suara pengesahan', () => app.openVoteModal(proposal.id, 'approve')],
  ['Konfirmasi FINAL', () => { app.askFinal('Judul', 'Keterangan'); }],
  ['Sertifikat', () => app.openCertificateModal(award.id)],
  ['Panduan skrip Sheets', () => app.openScriptGuideModal()]
];
t('prasyarat audit: ada usulan pengesahan dan penghargaan di data', !!proposal && !!award, [!!proposal, !!award]);

for (const [name, open] of openers) {
  app.closeModal();
  box = mkBox();
  await open();
  await new Promise(r => setTimeout(r, 30));
  const html = modal();
  if (!html) { t(`${name}: pop-up terbuka`, false, 'kosong'); continue; }
  t(`${name}: punya tombol tutup/batal sendiri`, /data-close-modal|closeModal\(\)|app\.openGameChangeChoice\(|app\.logout\(\)/.test(html) && html.includes('modal-backdrop'), html.slice(0, 80));
  fire(onBackdrop());
  t(`${name}: klik di luar kotak TIDAK menutup`, modal() === html, modal().length);
  t(`${name}: kotak memberi isyarat singkat (bergetar)`, box.classList.contains('modal-nudge'));
  fire(onInside());
  t(`${name}: klik di dalam kotak tidak menutup`, modal() === html);
  if (/data-close-modal/.test(html)) {
    fire(onCloseBtn());
    t(`${name}: tombol Batal/Tutup tetap menutup`, modal() === '');
  }
}

// ---- isian yang sedang diketik tidak hilang ----
app.closeModal();
app.openInputMatchModal('SES004');
const before = modal();
fire(onBackdrop()); fire(onBackdrop()); fire(onBackdrop());
t('klik di luar berkali-kali: formulir tetap utuh', modal() === before && before.includes('Simpan Hasil Game'));
await new Promise(r => setTimeout(r, 480));
t('isyarat getar selesai sendiri (tidak menyangkut)', !box.classList.contains('modal-nudge'));

// ---- Esc tidak menutup pop-up ----
(docListeners.keydown || []).forEach(fn => fn({ key: 'Escape' }));
t('tombol Esc tidak menutup pop-up formulir', modal() === before);

// ---- penyegaran data di latar tidak merusak formulir ----
app._renderPending = false;
app.renderIfIdle();
t('penyegaran otomatis menunda render selama pop-up terbuka', modal() === before && app._renderPending === true);

// ---- peringatan saat halaman akan ditutup / dimuat ulang ----
const unload = () => { const e = { prevented: false, returnValue: undefined, preventDefault() { this.prevented = true; } }; (winListeners.beforeunload || []).forEach(fn => fn(e)); return e; };
let e = unload();
t('akan ditutup/dimuat ulang saat formulir terbuka: browser diminta mengonfirmasi', e.prevented === true && e.returnValue === '');
app.closeModal();
e = unload();
t('setelah formulir ditutup: tidak ada peringatan', e.prevented === false);

// ---- penutupan resmi tetap berjalan ----
t('closeModal() mengosongkan pop-up dan menjalankan render yang tertunda', modal() === '');

console.log(`\n${ok} lulus, ${bad} gagal`);
T.kill(); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
