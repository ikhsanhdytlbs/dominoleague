import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { target, ROOT } from './helpers.mjs';
import { calculateDailyMVP, pickMvpDate, matchDay } from '../dominoLogic.js';
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dlc3-'));
const T = target({ port: 4800, dataDir: DIR });
await T.start();
const B = T.base;
const realFetch = globalThis.fetch;
globalThis.fetch = (u, o) => realFetch(String(u).startsWith('/') ? B + u : u, o);
const els = {}; const inputs = {};
const mk = id => els[id] ||= { id, value:'', innerHTML:'', innerText:'', textContent:'', className:'', classList:{ _h:false, add(c){ if(c==='hidden') this._h=true }, remove(c){ if(c==='hidden') this._h=false }, contains(c){ return c==='hidden' && this._h } }, addEventListener(){}, querySelectorAll(){return []}, focus(){}, checked:false };
globalThis.document = { getElementById: id => (id in inputs ? inputs[id] : mk(id)), querySelectorAll: () => [], addEventListener(){}, createElement: () => ({click(){}}), body: { appendChild(){}, removeChild(){} }, visibilityState: 'visible', activeElement: null };
globalThis.window = { addEventListener(){} };
const mkStore = () => { const s = {}; return { getItem: k => s[k] ?? null, setItem: (k,v) => { s[k] = String(v) }, removeItem: k => { delete s[k] }, _s: s }; };
globalThis.localStorage = mkStore(); globalThis.sessionStorage = mkStore();
let alerts = [], confirms = []; globalThis.alert = m => alerts.push(String(m)); globalThis.confirm = m => { confirms.push(String(m)); return true; };
globalThis.setInterval = () => 0;
await import(pathToFileURL(path.join(ROOT, 'app.js')).href);
await new Promise(r => setTimeout(r, 300));
const app = window.app;
let ok = 0, bad = 0;
const t = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  -> ' + String(JSON.stringify(x)).slice(0, 240))); };
const ev = { preventDefault(){} };
const modal = () => els['modal-host'].innerHTML;
const typePin = async pin => { app._pin = ''; for (const d of pin) app.pinKey(d); await app.submitLogin(); };
function fill(players, loss = {}, s100 = {}, s1000 = {}) {
  Object.keys(inputs).forEach(k => delete inputs[k]);
  players.forEach((p, i) => inputs[`match-player-${i+1}`] = { value: p });
  inputs['match-notes'] = { value: '' }; inputs['btn-submit-match'] = { disabled: false, innerHTML: '' };
  players.forEach(p => { inputs[`loss-${p}`] = { value: String(loss[p]||0) }; inputs[`s100-${p}`] = { value: String(s100[p]||0) }; inputs[`s1000-${p}`] = { value: String(s1000[p]||0) }; });
}
const dash = () => { app.state.current_tab = 'dashboard'; app.renderDashboard(); return els['view-dashboard'].innerHTML; };

// ---- chip akun
t('sebelum login chip netral', els['account-name'] === undefined || els['account-name'].textContent !== 'Admin Gaple');
await typePin('0001');
t('chip kanan atas: nama pemain yang login, bukan "Admin Gaple"', els['account-name'].textContent === 'Andi' && els['account-avatar'].textContent === 'AN' && els['account-sub'].textContent === 'Pemain · PL01', [els['account-name'].textContent, els['account-avatar'].textContent, els['account-sub'].textContent]);
app.state.me = { ...app.state.me, name: 'Andi Pratama' }; app.updateAccountBadge();
t('inisial dari dua kata nama', els['account-avatar'].textContent === 'AP');
app.state.me = { ...app.state.me, name: 'Andi' }; app.updateAccountBadge();
const html = fs.readFileSync(ROOT + '/index.html', 'utf8');
t('index.html: tidak ada lagi teks tetap "Admin Gaple"; chip bisa diklik membuka akun', !html.includes('Admin Gaple') && html.includes('id="account-chip"') && html.includes('openAccountModal()'));

// ---- dashboard: kartu MVP menggantikan Achievements
let d = dash();
t('Achievements hilang, kartu MVP muncul dengan karakter beranimasi', !d.includes('Achievements') && d.includes('MVP') && d.includes('mvp-char') && d.includes('mvp-arm-l') && d.includes('mvp-conf') && d.includes('mvp-crown'));
const sid = app.state.current_season_id;
const date = pickMvpDate(app.state.matches.filter(m => m.season_id === sid).map(m => matchDay(m, app.state.sessions)), app.state.today);
const exp = calculateDailyMVP(sid, date, app.state.players, app.state.matches, app.state.sessions, app.state.loss_events, app.state.special_events, 3);
t('data demo: hari terakhir bukan hari ini -> judul memakai tanggal & jujur soal itu', date === '2026-07-26' && d.includes('MVP 26 Jul 2026') && d.includes('Belum ada game hari ini'), d.match(/MVP [^<]{0,30}/));
t('nama MVP di kartu = hasil hitungan logika', exp.mvp && d.includes(`>${exp.mvp.display_name}<`) && d.includes(`Ratus ${exp.mvp.ratus}`) && d.includes(`Ribu ${exp.mvp.ribu}`) && d.includes(`Kalah ${exp.mvp.loss}`), exp.mvp);
t('kartu lain di dashboard tetap ada (Musim Aktif)', d.includes('Musim Aktif') && d.includes('Anggota Terdaftar'));

// ---- tambah game hari ini -> "MVP Hari Ini"
const ses = app.state.sessions.find(s => s.status === 'active');
for (const [pl, loss, r100, r1000] of [[['PL05','PL06','PL07','PL08'], { PL08: 1 }, { PL05: 2 }, { PL05: 1 }], [['PL05','PL06','PL07','PL08'], { PL08: 1 }, { PL05: 1 }, {}], [['PL05','PL06','PL07','PL09'], { PL09: 1 }, {}, {}]]) {
  fill(pl, loss, r100, r1000); await app.handleSaveMatch(ev, ses.session_id);
}
d = dash();
t('ada game hari ini: judul "MVP Hari Ini"', d.includes('MVP Hari Ini') && d.includes('3 game dimainkan hari ini') && !d.includes('Belum ada game hari ini'), d.match(/MVP[^<]{0,40}/g));
t('MVP hari ini = Eko (PL05: Ratus & Ribu, tak pernah kalah)', d.includes('>Eko<') && d.includes('Ratus 3') && d.includes('Ribu 1') && d.includes('Kalah 0'), d.match(/Ratus \d|Ribu \d|Kalah \d|>[A-Za-z]+<\/p>/g));
t('nama aman dari HTML', !dash().includes('<script'));
// nama berbahaya tidak lolos
const nm = app.state.players.find(p => p.player_id === 'PL05'); const keep = nm.display_name; nm.display_name = '<img src=x onerror=1>';
const card = app.mvpCardHtml(); t('nama pemain di kartu MVP di-escape', !card.includes('<img src=x') && card.includes('&lt;img')); nm.display_name = keep;

// ---- season baru kosong: karakter tidur
app.askFinal = async () => true;
await app.executeFinalizeSeason();
inputs['new-season-name'] = { value: 'Season 3' }; inputs['new-season-start'] = { value: app.state.today }; await app.handleCreateSeason(ev);
d = dash();
t('season tanpa game: karakter tertidur & ajakan input', d.includes('mvp-idle') && d.includes('Belum ada game di season ini') && !d.includes('mvp-conf') && d.includes('mvp-zzz'));

// ---- kelola sesi (di season baru yang aktif)
inputs['new-ses-date'] = { value: app.state.today }; inputs['new-ses-label'] = { value: 'Sesi <b>Uji</b>' }; inputs['new-ses-notes'] = { value: 'catatan "awal" <script>' };
await app.handleCreateSession(ev);
const s1 = app.state.sessions.at(-1);
app.state.current_tab = 'input-game'; app.renderInputGame();
let ig = els['view-input-game'].innerHTML;
t('kartu sesi punya tombol edit & hapus', ig.includes(`openEditSessionModal('${s1.session_id}')`) && ig.includes(`deleteSession('${s1.session_id}')`));
t('server membersihkan tag HTML dari nama & catatan sesi', !ig.includes('<b>Uji</b>') && !ig.includes('<script>') && ig.includes('Sesi bUji/b') && s1.session_label === 'Sesi bUji/b' && !s1.notes.includes('<') && !s1.notes.includes('"'), s1);
app.openEditSessionModal(s1.session_id);
t('modal edit terisi nilai sekarang', modal().includes('Ubah Sesi') && modal().includes('value="Sesi bUji/b"') && modal().includes('catatan awal script'), modal().match(/edit-ses-label[^>]*>/));
inputs['edit-ses-label'] = { value: '  ' }; inputs['edit-ses-date'] = { value: app.state.today }; inputs['edit-ses-notes'] = { value: '' };
alerts = []; await app.handleEditSession(ev, s1.session_id);
t('nama kosong ditolak di klien', alerts.some(a => a.includes('wajib')) && app.state.sessions.find(s => s.session_id === s1.session_id).session_label.includes('Uji'));
inputs['edit-ses-label'] = { value: 'Malam Minggu Warkop' }; inputs['edit-ses-notes'] = { value: 'Keterangan baru' };
await app.handleEditSession(ev, s1.session_id);
const e1 = app.state.sessions.find(s => s.session_id === s1.session_id);
t('rename & keterangan tersimpan di server', e1.session_label === 'Malam Minggu Warkop' && e1.notes === 'Keterangan baru');
app.state.current_tab = 'history'; app.renderHistory();
t('Riwayat menampilkan perubahan sesi', els['view-history'].innerHTML.includes('mengubah sesi') && els['view-history'].innerHTML.includes('Malam Minggu Warkop'));

// hapus sesi kosong
confirms = []; await app.deleteSession(s1.session_id);
t('hapus sesi kosong: konfirmasi lalu hilang', confirms[0].includes('belum memiliki game') && !app.state.sessions.some(s => s.session_id === s1.session_id));

// hapus sesi berisi game: wajib paksa (pakai sesi di season terkunci tak bisa; buat baru)
inputs['new-ses-label'] = { value: 'Sesi Berisi' }; inputs['new-ses-notes'] = { value: '' }; await app.handleCreateSession(ev);
const s2 = app.state.sessions.at(-1);
fill(['PL01','PL02','PL03','PL04'], { PL02: 1 }); await app.handleSaveMatch(ev, s2.session_id);
await app.deleteSession(s2.session_id);
t('sesi berisi game: modal paksa menjelaskan SEMUA game ikut dihapus, tanpa opsi usulan', modal().includes('SEMUA 1 game') && modal().includes('Paksa:') && !modal().includes('Ajukan persetujuan') && modal().includes('>Batal<'), modal().slice(0, 200));
inputs['force-password'] = { value: 'salah' }; inputs['force-reason'] = { value: 'tes hapus' }; inputs['force-msg'] = { textContent: '' };
await app.submitForce(ev);
t('kata sandi salah: pesan inline, sesi utuh', inputs['force-msg'].textContent.includes('salah') && app.state.sessions.some(s => s.session_id === s2.session_id));
inputs['force-password'] = { value: 'CURANGDOSA' }; await app.submitForce(ev);
t('paksa benar: sesi & game terhapus, riwayat PAKSA', !app.state.sessions.some(s => s.session_id === s2.session_id) && !app.state.matches.some(m => m.session_id === s2.session_id) && app.state.audit_log[0].mode === 'force' && app.state.audit_log[0].action === 'delete_session');

// tanpa kata sandi paksa di server: pesan alternatif
const keepCfg = app.state.config;
fill(['PL01','PL02','PL03','PL04']); inputs['new-ses-label'] = { value: 'Sesi Lagi' }; await app.handleCreateSession(ev);
const s3 = app.state.sessions.at(-1); fill(['PL01','PL02','PL03','PL04']); await app.handleSaveMatch(ev, s3.session_id);
app.state.config = { ...keepCfg, force_enabled: false }; alerts = []; const n3 = app.state.matches.filter(m => m.session_id === s3.session_id).length; await app.deleteSession(s3.session_id);
t('paksa nonaktif: pesan arahkan hapus game dulu', alerts.length && alerts.at(-1).includes('berisi 1 game') && alerts.at(-1).includes('pengesahan'), { n3, alerts, sessions: app.state.sessions.map(x => [x.session_id, x.season_id, x.status]), cur: app.state.current_season_id });
app.state.config = keepCfg;

// ---- season terkunci menyembunyikan tombol
await app.executeFinalizeSeason();
app.state.current_tab = 'input-game'; app.renderInputGame();
ig = els['view-input-game'].innerHTML;
t('season terkunci: tombol edit/hapus sesi tidak tampil', !ig.includes('openEditSessionModal') && !ig.includes('deleteSession'));
let err = null; try { for (const tab of ['dashboard','input-game','players','stats','h2h','awards','archive','history','settings']) app.switchTab(tab); } catch (e) { err = e; }
t('semua tab render' + (err ? ': ' + err.message : ''), !err);

// ---- alamat API (server sendiri vs Supabase) ----
t('tanpa config: API di server yang sama (/api)', !app.remoteApi() && app.apiUrl('state', 'rev=3') === '/api/state?rev=3' && app.apiUrl('login') === '/api/login');
window.DOMINO_CONFIG = { API_URL: 'https://abc.supabase.co/functions/v1/api/' };
t('dengan config: API di alamat Supabase (garis miring akhir dibuang)', app.remoteApi() && app.apiUrl('state', 'rev=3') === 'https://abc.supabase.co/functions/v1/api/state?rev=3' && app.apiUrl('command') === 'https://abc.supabase.co/functions/v1/api/command');
t('pesan diagnosis menyebut API_URL, bukan "npm start"', app.describeBadReply({ status: 404 }).includes('API_URL') && !app.describeBadReply({ status: 404 }).includes('npm start'));
delete window.DOMINO_CONFIG;
t('kembali ke server sendiri saat config dihapus', !app.remoteApi());

// ---- cadangan data: unduh & pulihkan ----
app.state.config = { ...app.state.config, force_enabled: true };
app.state.current_tab = 'settings'; app.renderSettings();
t('Pengaturan punya kartu Cadangan Data', els['view-settings'].innerHTML.includes('Cadangan Data') && els['view-settings'].innerHTML.includes('downloadBackup') && els['view-settings'].innerHTML.includes('importBackupFile'));
let saved = null; app.saveJsonFile = obj => { saved = obj; };
app.downloadBackup();
t('unduh cadangan meminta kata sandi paksa', modal().includes('Paksa:') && modal().includes('tanpa PIN pemain') && modal().includes('>Batal<'));
inputs['force-password'] = { value: 'salah' }; inputs['force-reason'] = { value: 'cadangan rutin' }; inputs['force-msg'] = { textContent: '' };
await app.submitForce(ev);
t('kata sandi salah: tidak ada file', saved === null && inputs['force-msg'].textContent.includes('salah'));
inputs['force-password'] = { value: 'CURANGDOSA' }; await app.submitForce(ev);
t('cadangan terunduh: lengkap, tanpa rahasia PIN', saved && Array.isArray(saved.players) && saved.matches.length > 0 && Array.isArray(saved.audit_log) && !('auth' in saved) && !JSON.stringify(saved).includes('"secret"'), saved && Object.keys(saved));
t('riwayat mencatat unduhan cadangan', app.state.audit_log[0].action === 'export_all' && app.state.audit_log[0].mode === 'force' && app.state.audit_log[0].reason === 'cadangan rutin');

const backup = JSON.parse(JSON.stringify(saved));
const nPlayersBefore = app.state.players.length, nMatchesBefore = app.state.matches.length;
await app.cmd('add_player', { name: 'Tamu Baru' });
t('ada perubahan setelah cadangan dibuat', app.state.players.length === nPlayersBefore + 1);
alerts = [];
await app.importBackupFile({ files: [{ text: async () => 'bukan json' }], value: 'x' });
t('file bukan JSON ditolak', alerts.at(-1).includes('bukan cadangan'));
await app.importBackupFile({ files: [{ text: async () => JSON.stringify({ players: [] }) }], value: 'x' });
t('JSON asing ditolak', alerts.at(-1).includes('bukan cadangan'));
const askedBefore = app.askFinal; let askedWith = ''; app.askFinal = async (title, desc) => { askedWith = desc; return true; };
await app.importBackupFile({ files: [{ text: async () => JSON.stringify(backup) }], value: 'x' });
t('pulihkan: meminta FINAL dan menyebut jumlah data', askedWith.includes(`${backup.players.length} pemain`) && askedWith.includes('PIN'));
t('data kembali ke isi cadangan (pemain baru hilang), game utuh', app.state.players.length === nPlayersBefore && app.state.matches.length === nMatchesBefore && !app.state.players.some(p => p.display_name === 'Tamu Baru'));
t('riwayat tetap ada setelah pulihkan', app.state.audit_log.some(a => a.action === 'import_legacy'));
app.askFinal = askedBefore;

// ---- hapus pemain, cadangan otomatis server ----
const addRes = await app.cmd('add_player', { name: 'Tamu UI' }); const guestId = addRes.data.player_id;
app.state.current_tab = 'players'; app.renderPlayers();
const pl = els['view-players'].innerHTML;
t('tab Pemain: tombol hapus hanya untuk pemain tanpa game (dan bukan akun sendiri)', pl.includes(`deletePlayer('${guestId}')`) && !pl.includes("deletePlayer('PL01')") && !pl.includes("deletePlayer('PL02')"));
const askedBefore2 = app.askFinal; let askedTitle = ''; app.askFinal = async (title) => { askedTitle = title; return true; };
await app.deletePlayer(guestId);
t('hapus pemain: meminta FINAL lalu pemain hilang', askedTitle.includes('Tamu UI') && !app.state.players.some(p => p.player_id === guestId));
alerts = []; await app.deletePlayer('PL02');
t('pemain yang punya game tidak bisa dihapus (pesan dari server)', alerts.at(-1) && alerts.at(-1).includes('riwayat'), alerts);
app.askFinal = askedBefore2;
alerts = []; await app.togglePlayerStatus('PL01');
t('menonaktifkan akun sendiri ditolak dengan pesan jelas', alerts.at(-1) && alerts.at(-1).includes('akun sendiri'), alerts);

app.state.config = { ...app.state.config, force_enabled: true };
app.openServerBackups();
t('Cadangan Otomatis Server meminta kata sandi tanpa kolom alasan', modal().includes('Kata sandi: Cadangan Otomatis') && !modal().includes('id="force-reason"'));
inputs['force-password'] = { value: 'salah' }; inputs['force-msg'] = { textContent: '' }; await app.submitForce(ev);
t('kata sandi salah: daftar cadangan tidak tampil', inputs['force-msg'].textContent.includes('salah') && !modal().includes('data-backup-id'));
inputs['force-password'] = { value: 'CURANGDOSA' }; await app.submitForce(ev);
t('kata sandi benar: daftar cadangan tampil dengan tombol Pulihkan', modal().includes('Cadangan Otomatis Server') && modal().includes('data-backup-id') && modal().includes('Pulihkan'), modal().slice(0, 300));
const firstId = (modal().match(/data-backup-id="([^"]+)"/) || [])[1];
app.askFinal = async () => true;
await app.restoreServerBackup(firstId);
t('Pulihkan: minta FINAL lalu kata sandi', modal().includes('Kata sandi: Pulihkan Cadangan') && modal().includes('>Pulihkan<'));
t('Pulihkan: belum ada pemulihan sebelum kata sandi dimasukkan', !app.state.audit_log.some(a => a.action === 'restore_backup'));
app.askFinal = askedBefore2; app.closeModal();

// ---- notifikasi kartu (pengganti alert) dan tata letak HP ----
{
  const made = []; const fakeHost = { children: [], appendChild(el) { this.children.push(el); el.parentNode = this; }, removeChild(el) { this.children = this.children.filter(x => x !== el); } };
  const oldGet = document.getElementById, oldCreate = document.createElement, oldTimeout = globalThis.setTimeout;
  document.getElementById = id => id === 'toast-host' ? fakeHost : oldGet(id);
  document.createElement = () => { const e = { cls: '', attrs: {}, listeners: {}, classList: { add() {} }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(n, f) { this.listeners[n] = f; }, parentNode: null }; Object.defineProperty(e, 'className', { get() { return this.cls; }, set(v) { this.cls = v; } }); made.push(e); return e; };
  globalThis.setTimeout = (f, ms) => 0;
  alerts = [];
  app.notify('✅ Perubahan dipaksakan\nTercatat di Riwayat Perubahan.');
  app.notify('Server tidak terjangkau\nCoba lagi.', 'error');
  app.notify('Peringatan: Satu game wajib tepat 4 pemain berbeda!');
  app.notify('Halo biasa');
  globalThis.setTimeout = oldTimeout; document.getElementById = oldGet; document.createElement = oldCreate;
  t('notifikasi tampil sebagai kartu (maksimal 3 sekaligus), bukan alert bawaan browser', fakeHost.children.length === 3 && made.length === 4 && alerts.length === 0, alerts);
  t('notifikasi sukses: judul dan keterangan terpisah, tanpa emoji di teks', made[0].cls.includes('dl-toast-success') && made[0].innerHTML.includes('>Perubahan dipaksakan<') && made[0].innerHTML.includes('Tercatat di Riwayat Perubahan.') && !made[0].innerHTML.includes('✅'), made[0].innerHTML);
  t('jenis notifikasi: galat, peringatan, info', made[1].cls.includes('dl-toast-error') && made[1].attrs.role === 'alert' && made[2].cls.includes('dl-toast-warn') && made[3].cls.includes('dl-toast-info'));
  t('notifikasi bisa ditutup dengan sentuhan', typeof made[0].listeners.click === 'function' && made[0].innerHTML.includes('dl-toast-x'));
  t('teks pengguna di notifikasi di-escape (tanpa HTML liar)', (() => { const m2 = []; document.getElementById = id => id === 'toast-host' ? fakeHost : oldGet(id); document.createElement = () => { const e = { cls: '', classList: { add() {} }, setAttribute() {}, addEventListener() {}, parentNode: null }; Object.defineProperty(e, 'className', { get() { return this.cls; }, set(v) { this.cls = v; } }); m2.push(e); return e; }; globalThis.setTimeout = () => 0; app.notify('<img src=x onerror=alert(1)>'); globalThis.setTimeout = oldTimeout; document.getElementById = oldGet; document.createElement = oldCreate; return !m2[0].innerHTML.includes('<img'); })());
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  t('index.html: tempat notifikasi dan gaya ada', idx.includes('id="toast-host"') && idx.includes('.dl-toast') && idx.includes('prefers-reduced-motion'));
  t('HP: kontrol header tidak melebarkan halaman (musim penuh lebar, tombol tidak menyusut)', idx.includes('w-full sm:w-auto min-w-0') && idx.includes('flex-1 sm:flex-none min-w-0') && idx.includes('id="season-selector" class="w-full'));
  t('HP: jendela (modal) tidak melebihi layar dan bisa digulir', idx.includes('.modal-backdrop { overflow-y: auto') && idx.includes('max-width: min(100%, 32rem)') && idx.includes('safe-area-inset-bottom'));
  t('HP: kolom isian 16px agar iPhone tidak memperbesar layar', idx.includes('font-size: 16px !important'));
  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  t('HP: tabel Statistik punya versi kartu', appSrc.includes("'md:hidden space-y-3'") && appSrc.includes("'hidden md:block'"));
  t('semua pesan memakai notifikasi kartu (tidak ada alert langsung selain cadangan)', (appSrc.match(/(^|[^.\w])alert\(/g) || []).length === 1);
}

// ---- Dom (menang) dan komponen perhitungan PI di layar ----
{
  ['PL01', 'PL02', 'PL03', 'PL04'].forEach((p, i) => { inputs['match-player-' + (i + 1)] = { value: p }; });
  inputs['dom-PL01'] = { value: '2' }; inputs['dom-PL03'] = { value: '1' };
  const f = app.collectMatchForm('SES004');
  t('formulir game mengirim Dom per pemain', f && f.dom.PL01 === 2 && f.dom.PL03 === 1 && f.dom.PL02 === 0 && f.dom.PL04 === 0, f && f.dom);
  ['match-player-1', 'match-player-2', 'match-player-3', 'match-player-4', 'dom-PL01', 'dom-PL03'].forEach(k => delete inputs[k]);
  const srcApp = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  t('Input Skor punya kolom Dom di tiap pemain', srcApp.includes("ctr('dom', 'Dom (menang)'") && srcApp.includes("app.adjustCounter('${kind}-${pId}', 1)") && srcApp.includes('id="${kind}-${pId}"'));
  t('rekap sesi dan statistik menampilkan Dom', srcApp.includes('Rekap Dom (Menang) di Sesi Ini') && srcApp.includes('Dom Rate') && srcApp.includes('total_dom'));

  app.state.current_tab = 'settings'; app.renderSettings();
  const sv = els['view-settings'].innerHTML;
  t('Pengaturan: kartu komponen PI dengan empat saklar dan rumus', sv.includes('Perhitungan Indeks Performa (PI)') && ['pi-use-s100', 'pi-use-s1000', 'pi-use-loss', 'pi-use-dom'].every(id => sv.includes(`id="${id}"`)) && sv.includes('PI = (Persentil Ratus + Persentil Ribu + (100 − Persentil Kalah)) ÷ 3'));
  const setChecked = (a, b, c, d) => { inputs['pi-use-s100'] = { checked: a }; inputs['pi-use-s1000'] = { checked: b }; inputs['pi-use-loss'] = { checked: c }; inputs['pi-use-dom'] = { checked: d }; };
  inputs['pi-formula-preview'] = { textContent: '' };
  setChecked(true, true, true, true); app.onPiToggle(inputs['pi-use-dom']);
  t('menyalakan Dom: rumus pratinjau otomatis menjadi empat komponen', inputs['pi-formula-preview'].textContent === 'PI = (Persentil Ratus + Persentil Ribu + (100 − Persentil Kalah) + Persentil Dom) ÷ 4', inputs['pi-formula-preview']);
  setChecked(false, true, true, false); app.onPiToggle(inputs['pi-use-s100']);
  t('mematikan Ratus: rumus menjadi dua komponen', inputs['pi-formula-preview'].textContent === 'PI = (Persentil Ribu + (100 − Persentil Kalah)) ÷ 2', inputs['pi-formula-preview']);
  setChecked(false, false, false, false); alerts = []; const last = inputs['pi-use-loss']; app.onPiToggle(last);
  t('mematikan komponen terakhir ditolak: saklar kembali aktif', last.checked === true && alerts.at(-1) && alerts.at(-1).includes('Minimal satu komponen'), alerts);

  const askedB = app.askFinal; let askedMsg = ''; app.askFinal = async (ti, msg) => { askedMsg = msg; return true; };
  setChecked(true, true, true, true); await app.savePiComponents();
  t('simpan komponen PI: minta FINAL, rumus baru disebut, tersimpan di server', askedMsg.includes('Persentil Dom') && app.state.settings.pi_use_dom === true, askedMsg);
  app.renderStats ? app.renderStats() : null;
  setChecked(true, true, true, false); await app.savePiComponents(); app.askFinal = askedB;
  t('Dom dimatikan lagi lewat layar', app.state.settings.pi_use_dom === false);
  ['pi-use-s100', 'pi-use-s1000', 'pi-use-loss', 'pi-use-dom', 'pi-formula-preview'].forEach(k => delete inputs[k]);
}

// ---- ucapan "Selamat pagi/siang/sore/malam" di Dashboard ----
{
  const at = (h, m = 0) => app.greetingFor(new Date(2026, 11, 12, h, m)).word;
  t('batas jam ucapan: 04.00 pagi, 10.59 pagi, 11.00 siang, 14.59 siang, 15.00 sore, 17.59 sore, 18.00 malam', at(4) === 'pagi' && at(10, 59) === 'pagi' && at(11) === 'siang' && at(14, 59) === 'siang' && at(15) === 'sore' && at(17, 59) === 'sore' && at(18) === 'malam');
  t('tengah malam sampai 03.59 masih malam', at(0) === 'malam' && at(3, 59) === 'malam' && at(23, 59) === 'malam');
  t('tiap waktu punya ikon berbeda', new Set([4, 11, 15, 18].map(h => app.greetingFor(new Date(2026, 11, 12, h)).icon)).size === 4);
  const RealDate = Date, fakeNow = new RealDate(2026, 11, 12, 16, 30);
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fakeNow.getTime()])); } static now() { return fakeNow.getTime(); } };
  app.state.me = { ...(app.state.me || {}), name: 'Hendra <b>' }; app.state.current_tab = 'dashboard'; app.renderDashboard();
  globalThis.Date = RealDate;
  const gh = els['view-dashboard'].innerHTML;
  t('Dashboard menyapa pemain yang masuk sesuai waktu buka (sore) dan nama di-escape', gh.includes('id="dashboard-greeting"') && gh.includes('Selamat sore, Hendra &lt;b&gt;') && !gh.includes('Hendra <b>') && gh.includes('Sabtu, 12 Desember 2026'), gh.slice(0, 400));
  t('ucapan berada di atas kartu pertama (MVP)', gh.indexOf('dashboard-greeting') < gh.indexOf('grid grid-cols-1 lg:grid-cols-12'));
}

// ---- mode malam (tema gelap) ----
{
  const idxHtml0 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const twCfg = (await import('node:module')).createRequire(import.meta.url)(path.join(ROOT, 'tailwind.config.cjs'));
  const cssOf = sel => { const i = idxHtml0.indexOf(sel); return idxHtml0.slice(i, idxHtml0.indexOf('}', i)); };
  const varsOf = block => Object.fromEntries([...block.matchAll(/(--[a-zA-Z0-9-]+):\s*([0-9 ]+);/g)].map(m => [m[1], m[2].trim()]));
  const light = varsOf(cssOf(':root, html.dark :is(')), dark = varsOf(cssOf('html.dark {'));
  const used = [...new Set(JSON.stringify(twCfg.theme.extend.colors).match(/--[a-zA-Z0-9-]+/g))];
  t('setiap variabel warna Tailwind punya nilai terang dan gelap', used.length > 100 && used.every(v => light[v] && dark[v]), used.filter(v => !light[v] || !dark[v]));
  t('tema gelap: skala amber terbalik (50 jadi 950) dan teks utama terang', dark['--amber-50'] === light['--amber-950'] && dark['--amber-950'] === light['--amber-50'] && dark['--amber-500'] === light['--amber-500'] && dark['--domino-black'] === '245 240 230' && dark['--domino-bg'] === '20 17 14');
  const lum = c => { const [r, g, b] = c.split(' ').map(x => { const v = Number(x) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const pairs = [['--domino-black', '--domino-bg', 7], ['--domino-black', '--surface', 7], ['--amber-800', '--surface', 7], ['--amber-900', '--surface', 7], ['--amber-800', '--amber-50', 7], ['--slate-500', '--surface', 4.5], ['--slate-400', '--surface', 4.5], ['--slate-700', '--slate-100', 7], ['--emerald-700', '--emerald-50', 7], ['--rose-700', '--rose-50', 7], ['--sky-700', '--sky-50', 7], ['--domino-red', '--surface', 4.5], ['--domino-blue', '--surface', 4.5]];
  const bad = pairs.filter(([a, b, min]) => cr(dark[a], dark[b]) < min).map(([a, b]) => [a, b, cr(dark[a], dark[b]).toFixed(2)]);
  t('tema gelap: kontras teks terhadap latar memenuhi standar keterbacaan (WCAG)', bad.length === 0, bad);
  t('mode malam: permukaan putih menjadi gelap, kartu hitam dan kuning terang tetap memakai warna terang', idxHtml0.includes('html.dark .bg-white { background-color: rgb(var(--surface)); }') && idxHtml0.includes(':root, html.dark :is(.bg-domino-darkCard, .bg-domino-black, .bg-domino-yellow, .bg-domino-yellowDark, .from-amber-500)'));
  t('tema dipasang sebelum halaman digambar dan mengikuti pengaturan HP bila belum memilih', idxHtml0.indexOf("localStorage.getItem('domino_theme')") > 0 && idxHtml0.indexOf("prefers-color-scheme: dark") > 0 && idxHtml0.indexOf("localStorage.getItem('domino_theme')") < idxHtml0.indexOf('tailwind.css') && idxHtml0.includes('name="theme-color"') && idxHtml0.includes('name="color-scheme"'));
  t('tombol bulan/matahari ada di header', idxHtml0.includes('id="btn-theme"') && idxHtml0.includes('app.toggleTheme()') && idxHtml0.includes('class="theme-moon"') && idxHtml0.includes('class="theme-sun"'));
  // perilaku tombol
  const saved = {}; const oldDE = document.documentElement, oldLS = globalThis.localStorage, oldQS = document.querySelector;
  const cls = new Set();
  document.documentElement = { classList: { toggle(c, f) { (f ? cls.add(c) : cls.delete(c)); }, contains: c => cls.has(c) } };
  document.querySelector = () => ({ setAttribute(k, v) { saved.meta = v; } });
  globalThis.localStorage = { getItem: k => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; }, removeItem: k => { delete saved[k]; } };
  t('awal terang', app.isDarkTheme() === false);
  app.toggleTheme(); t('ketuk sekali: gelap, tersimpan, warna bilah peramban gelap', app.isDarkTheme() === true && saved.domino_theme === 'dark' && saved.meta === '#14110E');
  app.toggleTheme(); t('ketuk lagi: kembali terang dan tersimpan', app.isDarkTheme() === false && saved.domino_theme === 'light' && saved.meta === '#F6F3E7');
  document.documentElement = oldDE; globalThis.localStorage = oldLS; document.querySelector = oldQS;
}

// ---- karakter MVP terbaca di mode malam ----
{
  const idx5 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const mode of ['idle', 'cheer']) {
    const svg = app.mascotSvg(mode);
    t(`karakter MVP (${mode}): kaki, sepatu, tangan, lengan, badan memakai kelas garis tepi yang berganti tema`, (svg.match(/class="mv-limb"/g) || []).length >= 6 && svg.includes('class="mv-limb-fill"') && (mode !== 'cheer' || /class="mv-limb" d="M43 36/.test(svg)), (svg.match(/mv-limb/g) || []).length);
  }
  t('mode malam: garis tepi karakter menjadi terang, mata dan mulut tetap gelap', idx5.includes('html.dark .mv-limb { stroke: #f5f0e6; }') && idx5.includes('html.dark .mv-limb-fill { fill: #f5f0e6; }') && !/html\.dark[^{]*\.mvp-eye/.test(idx5));
}

// ---- Manajemen Dataset sudah dihapus dari Pengaturan ----
{
  app.state.current_tab = 'settings'; app.renderSettings(); const sv0 = els['view-settings'].innerHTML;
  const src0 = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  t('Pengaturan: tidak ada lagi tombol Muat Ulang Dataset [DEMO] dan Beralih ke Data Asli', !sv0.includes('Manajemen Dataset') && !sv0.includes('Muat Ulang Dataset') && !sv0.includes('Beralih ke Data Asli') && !sv0.includes('confirmLoadDemo') && !sv0.includes('switchToRealDataConfirm'));
  t('kode tombol dataset sudah dihapus dari aplikasi', !src0.includes('confirmLoadDemo') && !src0.includes('switchToRealDataConfirm') && !src0.includes("cmd('reset_real'") && !src0.includes("cmd('load_demo'"));
}

// ---- ubah nama season di Pengaturan ----
{
  const sid = app.state.current_season_id, getSn = () => app.state.seasons.find(x => x.season_id === sid), keepName = getSn().season_name;
  const askB = app.askFinal; let asked = ''; app.askFinal = async (ti, msg) => { asked = msg; return true; };
  // season final: nama dikunci di layar dan di server
  app.state.current_tab = 'settings'; app.renderSettings(); let sv = els['view-settings'].innerHTML;
  t('season final: nama dikunci, tanpa kotak isian, dengan penjelasan buka kunci', getSn().status === 'finalized' && sv.includes('id="season-name-card"') && !sv.includes('id="setting-season-name"') && sv.includes('dikunci') && sv.includes('buka kunci season'));
  // buka kunci agar bisa diubah
  let rr = await app.cmd('reopen_season', { season_id: sid }, { confirm: 'FINAL' });
  app.state.current_tab = 'settings'; app.renderSettings(); sv = els['view-settings'].innerHTML;
  t('season berjalan: kartu Nama Season dengan kotak isian dan tombol Simpan Nama', rr.ok && sv.includes('id="season-name-card"') && sv.includes('id="setting-season-name"') && sv.includes('app.saveSeasonName()') && sv.includes('maxlength="80"'));
  inputs['setting-season-name'] = { value: 'ab' }; alerts = []; await app.saveSeasonName();
  t('nama terlalu pendek ditolak sebelum dikirim', alerts.at(-1) && alerts.at(-1).includes('minimal 3 huruf') && asked === '', alerts);
  inputs['setting-season-name'] = { value: keepName }; alerts = []; await app.saveSeasonName();
  t('nama sama dengan yang sekarang tidak dikirim', alerts.at(-1) && alerts.at(-1).includes('sama') && asked === '', alerts);
  inputs['setting-season-name'] = { value: '  Musim Uji   Baru  ' }; await app.saveSeasonName();
  t('simpan nama: minta FINAL menyebut nama lama dan baru; tersimpan (spasi dirapikan)', asked.includes(keepName) && asked.includes('Musim Uji Baru') && getSn().season_name === 'Musim Uji Baru', asked);
  inputs['setting-season-name'] = { value: keepName }; await app.saveSeasonName();
  t('nama dikembalikan seperti semula', getSn().season_name === keepName);
  rr = await app.cmd('finalize_season', { season_id: sid }, { confirm: 'FINAL' });
  t('season difinalisasi lagi (uji berikutnya tetap sama)', rr.ok && getSn().status === 'finalized', rr);
  inputs['setting-season-name'] = { value: 'Nama Lain Lagi' }; alerts = []; await app.saveSeasonName();
  t('season final: server menolak dan pesan jelas tampil', getSn().season_name === keepName && alerts.at(-1) && alerts.at(-1).includes('dikunci'), alerts);
  app.askFinal = askB; delete inputs['setting-season-name']; app.renderSettings();
}

// ---- model poin setara Dom di Pengaturan ----
{
  app.state.current_tab = 'settings'; app.renderSettings();
  const sv = els['view-settings'].innerHTML;
  t('Pengaturan PI: pilihan model Persentil dan Poin setara Dom, empat bobot, tombol model poin', sv.includes('id="pi-mode-persentil"') && sv.includes('id="pi-mode-poin"') && ['pt-dom', 'pt-s100', 'pt-s1000', 'pt-loss'].every(id => sv.includes(`id="${id}"`)) && sv.includes('Dom 1 · Ratus 6 · Ribu 9 · Kalah −1') && sv.includes('id="pi-rank-preview"'));
  t('bobot bawaan di layar: Ratus 6, Ribu 9, Dom 1, Kalah 1 (dinonaktifkan di model persentil)', /id="pt-s100"[^>]*value="6"[^>]*disabled/.test(sv) && /id="pt-s1000"[^>]*value="9"/.test(sv) && /id="pt-dom"[^>]*value="1"/.test(sv));
  const put = (id, o) => { inputs[id] = o; };
  put('pi-mode-poin', { checked: false }); put('pi-mode-persentil', { checked: true });
  ['pi-use-s100', 'pi-use-s1000', 'pi-use-loss', 'pi-use-dom'].forEach(id => put(id, { checked: false }));
  ['pt-dom', 'pt-s100', 'pt-s1000', 'pt-loss'].forEach(id => put(id, { value: '1', disabled: true, parentNode: { classList: { toggle() {} } } }));
  put('pi-formula-preview', { textContent: '' }); put('pi-rank-preview', { innerHTML: '' });
  const origSeason = app.state.current_season_id, busy = app.state.seasons.find(x => app.state.matches.filter(m => m.season_id === x.season_id).length >= 10);
  if (busy) app.state.current_season_id = busy.season_id;
  app.applyPiPreset();
  t('tombol model poin mengisi model, saklar, dan bobot 1/6/9/1', inputs['pi-mode-poin'].checked === true && inputs['pi-use-dom'].checked === true && inputs['pi-use-loss'].checked === true && inputs['pt-s100'].value === 6 && inputs['pt-s1000'].value === 9 && inputs['pt-dom'].value === 1 && inputs['pt-loss'].value === 1);
  t('rumus pratinjau menjadi model poin', inputs['pi-formula-preview'].textContent === 'Skor = (Dom×1 + Ratus×6 + Ribu×9 − Kalah×1) ÷ jumlah game; PI = skor diskalakan 0 sampai 100 antar pemain (tertinggi 100)', inputs['pi-formula-preview'].textContent);
  t('bobot aktif di model poin (tidak lagi dinonaktifkan)', ['pt-dom', 'pt-s100', 'pt-s1000', 'pt-loss'].every(id => inputs[id].disabled === false));
  t('pratinjau peringkat terisi dengan baris pemain dan panah naik/turun', inputs['pi-rank-preview'].innerHTML.includes('font-mono font-black text-domino-red') && /▲|▼|–/.test(inputs['pi-rank-preview'].innerHTML), inputs['pi-rank-preview'].innerHTML.slice(0, 200));
  app.state.current_season_id = origSeason;
  put('pt-s100', { value: '5,5' }); app.onPiToggle(inputs['pt-s100']);
  t('bobot desimal (koma) dibaca dan masuk rumus', inputs['pi-formula-preview'].textContent.includes('Ratus×5.5'), inputs['pi-formula-preview'].textContent);
  put('pt-s100', { value: '150' }); alerts = []; const askB = app.askFinal; app.askFinal = async () => true;
  await app.savePiComponents();
  t('bobot di luar 0 sampai 99 ditolak sebelum dikirim', alerts.at(-1) && alerts.at(-1).includes('0 sampai 99') && app.state.settings.pi_mode !== 'poin', alerts);
  put('pt-s100', { value: '6' }); await app.savePiComponents();
  t('simpan model poin: tersimpan di server dan jadi pengaturan berlaku', app.state.settings.pi_mode === 'poin' && app.state.settings.pt_s100 === 6 && app.state.settings.pt_s1000 === 9 && app.state.settings.pi_use_dom === true, app.state.settings);
  const cols = app.statsColumns();
  t('Statistik model poin: kolom Poin dan Skor/Game muncul', cols.abs.some(c => c.label === 'Poin') && cols.rate.some(c => c.label === 'Skor/Game' && c.suffix === ''), cols.abs.map(c => c.label).concat(cols.rate.map(c => c.label)));
  app.renderStats(); const st = els['view-stats'].innerHTML;
  t('tabel Statistik model poin: rumus tampil, kolom Skor/Game tanpa tanda persen', st.includes('Skor = (Dom×1 + Ratus×6 + Ribu×9 − Kalah×1)') && st.includes('>Skor/Game<') && st.includes('>Poin<'));
  app.state.settings = { ...app.state.settings, pi_mode: 'poin' }; 
  // kembalikan ke model persentil bawaan
  put('pi-mode-poin', { checked: false }); put('pi-mode-persentil', { checked: true }); put('pi-use-dom', { checked: false });
  put('pi-use-s100', { checked: true }); put('pi-use-s1000', { checked: true }); put('pi-use-loss', { checked: true });
  await app.savePiComponents(); app.askFinal = askB;
  t('kembali ke model persentil bawaan', app.state.settings.pi_mode === 'persentil' && app.state.settings.pi_use_dom === false && !app.statsColumns().abs.some(c => c.label === 'Poin'));
  ['pi-mode-poin', 'pi-mode-persentil', 'pi-use-s100', 'pi-use-s1000', 'pi-use-loss', 'pi-use-dom', 'pt-dom', 'pt-s100', 'pt-s1000', 'pt-loss', 'pi-formula-preview', 'pi-rank-preview'].forEach(k => delete inputs[k]);
}

// ---- tabel, kartu, dan cincin mengikuti komponen yang aktif ----
{
  const orig = app.state.settings;
  const labels = c => c.abs.map(x => x.label).join(',') + '|' + c.rate.map(x => x.label).join(',');
  t('bawaan: kolom Ratus, Ribu, Kalah tampil; Dom tersembunyi', labels(app.statsColumns()) === 'Main,Sesi,Ratus,Ribu,Kalah|Ratus Rate,Ribu Rate,Loss Rate,Partisipasi' && app.statsColumns().worst === true, labels(app.statsColumns()));
  app.state.settings = { ...orig, pi_use_s100: false, pi_use_loss: false, pi_use_dom: true };
  t('Ratus dan Kalah dimatikan, Dom dinyalakan: kolom menyesuaikan', labels(app.statsColumns()) === 'Main,Sesi,Ribu,Dom|Ribu Rate,Dom Rate,Partisipasi' && app.statsColumns().worst === false, labels(app.statsColumns()));
  app.renderStats(); const sh = els['view-stats'].innerHTML;
  t('tabel statistik: hanya kolom aktif, judul kelompok mengikuti jumlah kolom', sh.includes('Dom Rate') && sh.includes('Ribu Rate') && !sh.includes('Loss Rate') && !sh.includes('Ratus Rate') && !sh.includes('Worst Record') && sh.includes('colspan="4"') && sh.includes('colspan="3"') && sh.includes('>Indeks</th>') && sh.includes('PI = (Persentil Ribu + Persentil Dom) ÷ 2'), sh.slice(0, 200));
  app.renderDashboard(); const dh = els['view-dashboard'].innerHTML;
  t('dashboard: bar dan cincin hanya komponen aktif, tanpa Loss Control', dh.includes('Dom Rate') && dh.includes('Ribu Rate') && !dh.includes('Ratus Rate') && !dh.includes('Loss Rate') && !dh.includes('Loss Control') && dh.includes('repeat(2, minmax(0, 1fr))'));
  app.state.settings = orig; app.renderStats(); app.renderDashboard();
  t('dikembalikan ke bawaan: Loss Rate kembali tampil', els['view-dashboard'].innerHTML.includes('Loss Rate') && !els['view-stats'].innerHTML.includes('Dom Rate'));
}

// ---- tabel Statistik bisa diurutkan dengan klik judul kolom ----
{
  const names = () => [...els['view-stats'].innerHTML.matchAll(/<td class="sticky left-0 z-10 bg-white[^>]*>\s*([^<\n]+?)\s*(?:<|\n)/g)].map(m => m[1]);
  const base = app.getCalculations().stats;
  app._statsSort = null; app.renderStats();
  t('urutan awal mengikuti peringkat PI', JSON.stringify(names()) === JSON.stringify(base.map(p => p.display_name)), names());
  const h = els['view-stats'].innerHTML;
  t('judul kolom bisa diklik: Pemain, kolom angka, Worst Record, PI', ["'display_name'", "'total_matches'", "'total_s100'", "'s100_rate'", "'worst'", "'performance_index'"].every(k => h.includes(`app.sortStats(${k})`)) && h.includes('aria-sort="none"'));
  app.sortStats('total_matches');
  const byMain = [...base].sort((a, b) => b.total_matches - a.total_matches);
  const n1 = names();
  t('klik pertama: terbesar dulu', app._statsSort.dir === 'desc' && els['view-stats'].innerHTML.includes('aria-sort="descending"') && base.find(p => p.display_name === n1[0]).total_matches === byMain[0].total_matches, n1);
  app.sortStats('total_matches');
  const n2 = names();
  t('klik kedua: dibalik (terkecil dulu)', app._statsSort.dir === 'asc' && els['view-stats'].innerHTML.includes('aria-sort="ascending"') && base.find(p => p.display_name === n2[0]).total_matches === byMain[byMain.length - 1].total_matches, n2);
  app.sortStats('total_matches');
  t('klik ketiga: kembali ke urutan awal', app._statsSort === null && JSON.stringify(names()) === JSON.stringify(base.map(p => p.display_name)));
  app.sortStats('display_name');
  const az = names();
  t('Pemain: A ke Z dulu, lalu Z ke A', JSON.stringify(az) === JSON.stringify([...az].sort((a, b) => a.localeCompare(b, 'id'))));
  app.sortStats('display_name');
  t('Pemain: klik kedua Z ke A', JSON.stringify(names()) === JSON.stringify([...az].reverse()));
  app._statsSort = null; app.sortStats('performance_index'); const piDesc = names(); app.sortStats('performance_index'); const piAsc = names();
  const inel = base.filter(p => !p.eligible_champion).map(p => p.display_name);
  t('PI: pemain belum bersyarat selalu paling bawah, naik maupun turun', inel.length > 0 && inel.every(n => piDesc.slice(-inel.length).includes(n)) && inel.every(n => piAsc.slice(-inel.length).includes(n)), [piDesc, piAsc]);
  app._statsSort = null; app.sortStatsSelect('total_s100');
  t('HP: pilihan Urutkan memakai klik pertama (terbesar dulu)', app._statsSort.key === 'total_s100' && app._statsSort.dir === 'desc' && els['view-stats'].innerHTML.includes('id="stats-sort-select"') && els['view-stats'].innerHTML.includes('>Ratus</option>'));
  app.sortStatsToggleDir(); t('HP: tombol panah membalik urutan', app._statsSort.dir === 'asc');
  const keep = app.state.settings; app.state.settings = { ...keep, pi_use_s100: false }; app.renderStats();
  t('kolom yang disembunyikan pengaturan tidak lagi dipakai mengurutkan', app.activeStatsSort(app.statsColumns()) === null && !els['view-stats'].innerHTML.includes("sortStats('total_s100')"));
  app.state.settings = keep; app.sortStatsSelect(''); t('pilihan "Peringkat awal" menghapus urutan', app._statsSort === null);
}

// ---- pilihan tampilan Statistik di HP: Tabel (bawaan) atau Satu-satu (kartu) ----
{
  try { localStorage.removeItem('domino_stats_view'); } catch (e) { /* abaikan */ }
  app._statsViewPref = null; app._statsSort = null; app.renderStats();
  let h = els['view-stats'].innerHTML;
  t('Statistik: tampilan bawaan adalah Tabel (kartu disembunyikan di HP)', app.statsView() === 'table' && h.includes('aria-pressed="true" class="flex-1 h-10 rounded-xl text-xs font-black transition bg-domino-black text-white shadow">📊 Tabel') && h.includes('<div class="hidden">\n        ${') === false && /<div class="hidden">\s*\n?\s*<div|<div class="hidden">/.test(h) && h.includes('Geser tabel ke kanan'));
  t('Tabel di HP: tidak disembunyikan, kolom Pemain menempel di kiri', !/<div class="hidden md:block bg-white rounded-\[26px\]/.test(h) && h.includes('sticky left-0 z-20 bg-amber-50') && h.includes('sticky left-0 z-10 bg-white') && h.includes('whitespace-nowrap'));
  t('Tabel: pilihan Urutkan kartu tidak tampil', !h.includes('md:hidden flex items-center gap-2 mb-3'));
  app.setStatsView('cards'); h = els['view-stats'].innerHTML;
  t('Satu-satu: kartu tampil, tabel hanya untuk layar lebar, pilihan Urutkan tampil', app.statsView() === 'cards' && h.includes('md:hidden space-y-3') && /hidden md:block bg-white rounded-\[26px\]/.test(h) && h.includes('md:hidden flex items-center gap-2 mb-3') && h.includes('aria-pressed="true" class="flex-1 h-10 rounded-xl text-xs font-black transition bg-domino-black text-white shadow">🃏 Satu-satu') && !h.includes('Geser tabel ke kanan'));
  t('pilihan tampilan diingat (disimpan di peramban)', (() => { try { return localStorage.getItem('domino_stats_view') === 'cards'; } catch (e) { return true; } })());
  app.setStatsView('table'); t('kembali ke Tabel', app.statsView() === 'table' && !/<div class="hidden md:block bg-white rounded-\[26px\]/.test(els['view-stats'].innerHTML));
}

// ---- rekap sesi: jumlah Ratus dan Ribu per pemain ----
{
  const sid = app.state.current_season_id, keep = { s: app.state.sessions, m: app.state.matches, le: app.state.loss_events, se: app.state.special_events };
  app.state.sessions = [...keep.s, { session_id: 'SES950', season_id: sid, session_date: '2099-01-01', session_label: 'Uji Rekap', location: '', status: 'active', notes: '' }];
  const mk4 = id => ({ match_id: id, session_id: 'SES950', season_id: sid, players: ['PL01', 'PL02', 'PL03', 'PL04'], played_at: '2099-01-01 20:00', notes: '' });
  app.state.matches = [...keep.m, mk4('M950'), mk4('M951')];
  app.state.loss_events = [...keep.le, { loss_id: 'L950', match_id: 'M950', player_id: 'PL01', loss_count: 2 }];
  app.state.special_events = [...keep.se,
    { event_id: 'E950', match_id: 'M950', player_id: 'PL01', event_type: 'S100', quantity: 3 },
    { event_id: 'E951', match_id: 'M951', player_id: 'PL01', event_type: 'S100', quantity: 1 },
    { event_id: 'E952', match_id: 'M950', player_id: 'PL03', event_type: 'S1000', quantity: 5 },
    { event_id: 'E953', match_id: 'M951', player_id: 'PL02', event_type: 'S100', quantity: 2 },
    { event_id: 'E954', match_id: 'M951', player_id: 'PL02', event_type: 'DOM', quantity: 2 }];
  app.state.current_tab = 'input-game'; app.renderInputGame();
  const rh = els['view-input-game'].innerHTML.replace(/\s+/g, ' ');
  t('rekap sesi menampilkan Ratus per pemain dijumlah (Andi 4x Ratus)', rh.includes('Rekap Ratus &amp; Ribu di Sesi Ini') && /<strong[^>]*>Andi:<\/strong> 4x Ratus/.test(rh), rh.slice(0, 200));
  t('rekap sesi menampilkan Ribu per pemain (Candra 5x Ribu)', /<strong[^>]*>Candra:<\/strong> 5x Ribu/.test(rh));
  t('rekap: Ratus lebih dulu dan terbanyak di depan, lalu Ribu', rh.indexOf('4x Ratus') < rh.indexOf('2x Ratus') && rh.indexOf('2x Ratus') < rh.indexOf('5x Ribu'));
  t('rekap kekalahan lama sudah diganti, Dom tidak tercampur', !rh.includes('Rekap Total Kekalahan') && !/Dedi:<\/strong> \d+x (Ratus|Ribu)/.test(rh) && rh.includes('Rekap Dom (Menang) di Sesi Ini'));
  app.state.special_events = keep.se.slice(); app.renderInputGame();
  t('sesi tanpa Ratus/Ribu: pesan jelas', els['view-input-game'].innerHTML.includes('Belum ada Ratus atau Ribu di sesi ini.'));
  app.state.sessions = keep.s; app.state.matches = keep.m; app.state.loss_events = keep.le; app.state.special_events = keep.se; app.renderInputGame();
}

// ---- Dashboard: urutan kartu dan rekap sesi terakhir (Ratus dan Ribu terpisah, tanpa kalah) ----
{
  const sid = app.state.current_season_id, keep = { s: app.state.sessions, m: app.state.matches, le: app.state.loss_events, se: app.state.special_events };
  const mk4 = (id, sess) => ({ match_id: id, session_id: sess, season_id: sid, players: ['PL01', 'PL02', 'PL03', 'PL04'], played_at: '2099-02-01 20:00', notes: '' });
  app.state.sessions = [...keep.s,
    { session_id: 'SES960', season_id: sid, session_date: '2099-01-01', session_label: 'Sesi Lama Uji', location: 'Lama', status: 'closed', notes: '' },
    { session_id: 'SES961', season_id: sid, session_date: '2099-02-01', session_label: 'Sesi Terbaru Uji', location: 'Warkop Uji', status: 'closed', notes: '' },
    { session_id: 'SES962', season_id: sid, session_date: '2099-03-01', session_label: 'Sesi Kosong Tanpa Game', location: '', status: 'active', notes: '' }];
  app.state.matches = [...keep.m, mk4('M960', 'SES960'), mk4('M961', 'SES961'), mk4('M962', 'SES961')];
  app.state.loss_events = [...keep.le, { loss_id: 'L960', match_id: 'M961', player_id: 'PL01', loss_count: 7 }];
  app.state.special_events = [...keep.se,
    { event_id: 'E960', match_id: 'M960', player_id: 'PL04', event_type: 'S100', quantity: 9 },
    { event_id: 'E961', match_id: 'M961', player_id: 'PL01', event_type: 'S100', quantity: 3 },
    { event_id: 'E962', match_id: 'M962', player_id: 'PL01', event_type: 'S100', quantity: 1 },
    { event_id: 'E963', match_id: 'M961', player_id: 'PL03', event_type: 'S1000', quantity: 5 },
    { event_id: 'E964', match_id: 'M962', player_id: 'PL02', event_type: 'DOM', quantity: 4 }];
  app.state.current_tab = 'dashboard'; app.renderDashboard();
  const dh = els['view-dashboard'].innerHTML.replace(/<!--[\s\S]*?-->/g, '');
  const pos = ['MVP', 'Aktivitas Tempat Nongkrong', 'Dominasi Klasemen', 'Rekap Sesi Pertandingan Terakhir', 'Rasio &amp; Efisiensi Musim', 'Musim Aktif'].map(k => dh.indexOf(k));
  const pos2 = ['MVP', 'Aktivitas Tempat Nongkrong', 'Dominasi Klasemen', 'Rekap Sesi Pertandingan Terakhir', 'Rasio & Efisiensi Musim', 'Musim Aktif'].map(k => dh.indexOf(k));
  const p3 = pos.map((v, i) => (v >= 0 ? v : pos2[i]));
  t('Dashboard: urutan MVP, Aktivitas, Dominasi, Rekap Sesi Terakhir, Rasio, Musim Aktif', p3.every(v => v >= 0) && p3.every((v, i) => i === 0 || v > p3[i - 1]), p3);
  const card = dh.slice(dh.indexOf('Rekap Sesi Pertandingan Terakhir'), p3[4]).replace(/\s+/g, ' ');
  t('rekap terakhir: memakai sesi terbaru yang punya game (bukan sesi kosong atau yang lama)', card.includes('Sesi Terbaru Uji') && card.includes('Warkop Uji') && card.includes('2 game') && !card.includes('Sesi Lama Uji') && !card.includes('Sesi Kosong'), card.slice(0, 300));
  t('rekap terakhir: Ratus dijumlah per pemain dan dipisah dari Ribu', /<strong[^>]*>Andi:<\/strong> 4x Ratus/.test(card) && /<strong[^>]*>Candra:<\/strong> 5x Ribu/.test(card) && card.indexOf('4x Ratus') < card.indexOf('>Ribu</p>') && card.indexOf('>Ribu</p>') < card.indexOf('5x Ribu'), card.slice(0, 600));
  t('rekap terakhir: tanpa jumlah kalah, tanpa Dom, tanpa data sesi lain', !/kalah/i.test(card) && !/Dom/.test(card.replace(/Domino/g, '')) && !card.includes('9x'));
  t('kartu pertandingan terakhir lama dan peringatan 4 pemain sudah dihapus', !dh.includes('Pertandingan Terakhir Meja') && !dh.includes('Satu game diikuti'));
  app.state.sessions = [...keep.s]; app.state.matches = [...keep.m]; app.state.special_events = [...keep.se]; app.state.loss_events = [...keep.le];
  app.state.matches = []; app.renderDashboard();
  const emptyCard = els['view-dashboard'].innerHTML;
  t('tanpa sesi bergame: pesan jelas dan Ratus/Ribu kosong', emptyCard.includes('Belum ada sesi dengan pertandingan.') && emptyCard.includes('Belum ada Ratus di sesi ini.') && emptyCard.includes('Belum ada Ribu di sesi ini.'));
  app.state.sessions = keep.s; app.state.matches = keep.m; app.state.loss_events = keep.le; app.state.special_events = keep.se; app.renderDashboard();
}

// ---- sesi terbaru di atas (Input Skor) ----
{
  const sid = app.state.current_season_id, origSessions = app.state.sessions;
  const fake = [['SES901', '2026-01-01'], ['SES902', '2026-03-01'], ['SES903', '2026-03-01'], ['SES900', '2026-02-10']].map(([id, d]) => ({ session_id: id, season_id: sid, session_date: d, session_label: 'Uji ' + id, location: '', status: 'closed', notes: '' }));
  app.state.sessions = [...origSessions.filter(x => x.season_id !== sid), ...fake];
  app.state.current_tab = 'input-game'; app.renderInputGame();
  const order = [...els['view-input-game'].innerHTML.matchAll(/\n\s+(SES\d+)\n/g)].map(m => m[1]);
  t('Input Skor: sesi terbaru di atas (tanggal terbaru dulu; tanggal sama: nomor terbesar dulu)', JSON.stringify(order) === JSON.stringify(['SES903', 'SES902', 'SES900', 'SES901']), order);
  app.state.sessions = origSessions; app.renderInputGame();
}

// ---- piagam hanya bisa dicetak setelah season berakhir; sebelumnya hanya pratinjau (ikon mata) ----
{
  const cur = app.state.seasons.find(x => x.season_id === app.state.current_season_id), keepStatus = cur.status;
  const awId = app.getCalculations().awards.find(a => a.winners.length).id;
  cur.status = 'active'; app.renderAwards(); let ah = els['view-awards'].innerHTML;
  t('season berjalan: tombol Pratinjau (ikon mata), tanpa tombol Cetak', ah.includes('Pratinjau Piagam') && ah.includes('<circle cx="12" cy="12" r="3"/>') && !ah.includes('Cetak Piagam Digital') && ah.includes('Season belum berakhir'));
  app.closeModal(); app.openPiagamModal(awId); let pm = modal();
  t('pratinjau: judul Pratinjau, cap PRATINJAU di piagam, tidak ada tombol cetak', pm.includes('Pratinjau Piagam') && pm.includes('pg-watermark') && pm.includes('PRATINJAU') && !pm.includes('window.print()') && pm.includes('Season belum berakhir') && pm.includes('PIAGAM PENGHARGAAN'));
  cur.status = 'finalized'; app.renderAwards(); ah = els['view-awards'].innerHTML;
  t('season berakhir: tombol Cetak Piagam Digital, tanpa pratinjau dan peringatan', ah.includes('Cetak Piagam Digital') && !ah.includes('Pratinjau Piagam') && !ah.includes('Season belum berakhir'));
  app.closeModal(); app.openPiagamModal(awId); pm = modal();
  t('piagam resmi: ada tombol Cetak/Simpan PDF dan tanpa cap pratinjau', pm.includes('Piagam Digital Resmi') && pm.includes('window.print()') && !pm.includes('pg-watermark'));
  cur.status = keepStatus; app.closeModal(); app.renderAwards();
}

// ---- Piagam Penghargaan (bukan lagi "sertifikat") ----
{
  const calcNow = app.getCalculations(); const aw = calcNow.awards.find(a => a.winners.length);
  app.closeModal(); app.openPiagamModal(aw.id); const pg = modal();
  t('piagam: judul, kop, nomor, penerima, uraian, penyelenggara', pg.includes('PIAGAM PENGHARGAAN') && pg.includes('Diberikan Kepada:') && pg.includes('Atas Pencapaiannya Sebagai') && /Nomor: 00\d\/DL\//.test(pg) && pg.includes('pg-league') && pg.includes('Ketua / Penyelenggara') && pg.includes(app.esc(aw.winners[0].name)) && pg.includes(app.esc(aw.title)), pg.slice(0, 300));
  t('piagam: bingkai merah, panel putih, empat hiasan sudut emas, lambang domino', pg.includes('pg-red') && pg.includes('pg-panel') && pg.includes('pg-frame') && (pg.match(/class="pg-corner (tl|tr|bl|br)"/g) || []).length === 4 && pg.includes('pg-emblem'));
  t('piagam: tidak ada kata sertifikat di tampilan', !/sertifikat/i.test(pg));
  const sv = app.state.players[0].display_name; app.state.players[0].display_name = '<img src=x onerror=alert(1)>';
  const aw2 = app.getCalculations().awards.find(a => a.winners.length && a.winners[0].name.includes('<img')); if (aw2) { app.closeModal(); app.openPiagamModal(aw2.id); t('piagam: nama penerima di-escape', !modal().includes('<img src=x')); } else t('piagam: nama penerima di-escape (tidak jadi pemenang, dilewati)', true);
  app.state.players[0].display_name = sv; app.closeModal();
  const srcAll = ['app.js', 'index.html', 'README.md', 'RANGKUMAN-PROYEK.md'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  t('tidak ada lagi kata sertifikat di aplikasi dan dokumen', !/sertifikat/i.test(srcAll));
  const idx3 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  t('piagam: cetak satu halaman A4 lanskap', idx3.includes('@page { size: A4 landscape; margin: 0; }') && idx3.includes('width: 297mm') && idx3.includes('height: 210mm') && idx3.includes('Great+Vibes'));
}

// ---- Tailwind terbangun dengan cadangan CDN ----
const idxHtml0 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const twCfg = (await import('node:module')).createRequire(import.meta.url)(path.join(ROOT, 'tailwind.config.cjs'));
t('index.html memuat tailwind.css dengan cadangan CDN bila file tidak ada', idxHtml0.includes('href="tailwind.css"') && idxHtml0.includes('__dlTailwindFallback') && idxHtml0.includes('cdn.tailwindcss.com'));
t('konfigurasi Tailwind (build) sama dengan cadangan CDN: warna berbasis variabel, bayangan, font', (() => { const cj = fs.readFileSync(path.join(ROOT, 'tailwind.config.cjs'), 'utf8'); const keys = Object.keys(twCfg.theme.extend.colors.domino); const fams = Object.keys(twCfg.theme.extend.colors).filter(k => k !== 'domino'); return keys.every(k => idxHtml0.includes(`${k}: dom('${k}')`) && cj.includes(`${k}: dom('${k}')`)) && fams.every(f => idxHtml0.includes(`${f}: fam('${f}')`) && cj.includes(`${f}: fam('${f}')`)) && Object.values(twCfg.theme.extend.boxShadow).every(v => idxHtml0.includes(v)) && idxHtml0.includes('Plus Jakarta Sans') && cj.includes('<alpha-value>') && idxHtml0.includes('<alpha-value>'); })());
t('Tailwind membaca index.html, app.js, dan dominoLogic.js', ['./index.html', './app.js', './dominoLogic.js'].every(f => twCfg.content.includes(f)));
t('workflow Pages membangun CSS dan tidak gagal total bila build gagal', /tailwindcss@3\.4\.17/.test(fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8')) && /continue-on-error: true/.test(fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8')));

// ---- header: tidak ada lagi kotak Pemuncak Domino Champion ----
const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
t('header: kotak Pemuncak Domino Champion sudah dihapus', !idxHtml.includes('Pemuncak Domino Champion') && !idxHtml.includes('header-leader-stat') && !appJs.includes('header-leader-stat'));
t('layar login bisa digulir di layar pendek', /id="login-overlay"[^>]*overflow-y-auto/.test(idxHtml));

// ---- pengaturan sinkronisasi: semua wajib kata sandi paksa ----
app.state.settings = { ...app.state.settings, sheets_webhook_set: true, sheets_webhook_hint: '…/exec' };
app.state.config = { ...app.state.config, force_enabled: true };
const nAudit0 = app.state.audit_log.length;
const noReason = () => !modal().includes('id="force-reason"');
const wrongThenCancel = async (label, open, heading) => {
  app.closeModal(); app.state.settings = { ...app.state.settings, sheets_webhook_set: true }; open();
  t(`${label}: meminta kata sandi, tanpa kolom alasan`, modal().includes(heading) && modal().includes('id="force-password"') && noReason() && modal().includes('>Batal<'), modal().slice(0, 200));
  inputs['force-password'] = { value: 'salah' }; inputs['force-reason'] = { value: '' }; inputs['force-msg'] = { textContent: '' };
  await app.submitForce(ev);
  t(`${label}: kata sandi salah, kotak tetap terbuka`, inputs['force-msg'].textContent.includes('salah') && modal().includes(heading), inputs['force-msg']);
};
inputs['setting-webhook-url'] = { value: 'https://script.google.com/macros/s/ABC/exec' };
await wrongThenCancel('Simpan URL', () => app.saveWebhookUrl(), 'Kata sandi: Simpan URL Webhook');
await wrongThenCancel('Auto-Sync', () => app.toggleAutoSync(true, { checked: true }), 'Kata sandi: Aktifkan Auto-Sync');
await wrongThenCancel('Uji Koneksi', () => app.testSheetsConnection(), 'Kata sandi: Uji Koneksi');
await wrongThenCancel('Sinkronkan', () => app.syncToGoogleSheets(true), 'Kata sandi: Sinkronkan Data');
t('kata sandi salah: tidak ada yang tersimpan', app.state.settings.auto_sync_sheets !== true && app.state.audit_log.length === nAudit0 && !app.state.audit_log.some(a => a.action === 'update_settings' && a.mode === 'force'));
const sw = { checked: true }; app.closeModal(); app.toggleAutoSync(true, sw);
t('saklar Auto-Sync kembali ke posisi semula sebelum kata sandi benar', sw.checked === false);
inputs['force-password'] = { value: 'CURANGDOSA' }; inputs['force-msg'] = { textContent: '' };
await app.submitForce(ev);
t('Auto-Sync aktif setelah kata sandi benar, tercatat PAKSA', app.state.settings.auto_sync_sheets === true && app.state.audit_log[0].action === 'update_settings' && app.state.audit_log[0].mode === 'force', app.state.audit_log[0]);
app.closeModal(); app.toggleAutoSync(false, { checked: false }); inputs['force-password'] = { value: 'CURANGDOSA' }; await app.submitForce(ev);
t('Auto-Sync bisa dimatikan lagi dengan kata sandi', app.state.settings.auto_sync_sheets === false);
mk('sync-result-box'); app.closeModal(); app.state.settings = { ...app.state.settings, sheets_webhook_set: true }; app.testSheetsConnection(); inputs['force-password'] = { value: 'CURANGDOSA' }; await app.submitForce(ev);
t('Uji Koneksi: kata sandi benar menutup kotak lalu menampilkan hasil dari server', !modal().includes('force-password') && els['sync-result-box'].innerHTML.includes('Gagal menghubungi Webhook') && els['sync-result-box'].innerHTML.includes('belum diisi'), els['sync-result-box'].innerHTML);
app.state.config = { ...app.state.config, force_enabled: false }; alerts = []; app.closeModal(); app.toggleAutoSync(true, { checked: true });
t('tanpa FORCE_PASSWORD di server: pesan jelas, tidak ada kotak', alerts.at(-1).includes('FORCE_PASSWORD') && !modal().includes('force-password'));
app.state.config = { ...app.state.config, force_enabled: true };

await app.logout();
t('keluar: chip kembali netral', els['account-name'].textContent === 'Belum masuk' && els['account-avatar'].textContent === '?');

console.log(`\n${ok} lulus, ${bad} gagal`);
T.kill(); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
