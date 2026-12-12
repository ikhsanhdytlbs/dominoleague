// DOMINO LEAGUE - Main Application Logic & UI Controller
// Palet Warna: Domino Kartu Domino Indonesia (Kuning Kartu, Merah Balak/Titik, Biru ACBC, Hitam Arang)
import { 
  DEFAULT_PLAYERS, 
  DEFAULT_SETTINGS, 
  calculatePercentiles, 
  calculateSeasonStats, 
  calculateConsistency, 
  calculateSeasonAwards, 
  calculateHeadToHead,
  calculateDailyMVP,
  MIN_SEATS,
  MAX_SEATS,
  piFlags,
  piFormulaText,
  piMode,
  piWeights,
  pickMvpDate,
  matchDay,
  groupActivityByLocation,
  leaderTrend
} from './dominoLogic.js';
import { DEMO_DATA } from './demoData.js';

class DominoLeagueApp {
  constructor() {
    this.state = {
      is_demo: true,
      current_tab: 'dashboard',
      current_season_id: 'SSN-2026-S2',
      seasons: [],
      players: [],
      sessions: [],
      matches: [],
      loss_events: [],
      special_events: [],
      season_snapshots: [],
      settings: { ...DEFAULT_SETTINGS },
      h2h_player1: 'PL01',
      h2h_player2: 'PL02',
      certificate_data: null,
      rev: null,
      proposals: [],
      audit_log: [],
      me: null,
      config: {}
    };

    this.connected = false;
    this.token = null;
    this._loadErr = '';
    this._pin = '';
    this._fetchedAt = 0;
    this._renderPending = false;
    this._eventDraft = {};
    this._finalResolve = null;
    this._change = null;
    this._vote = null;

    this.init();
  }

  // ==========================================
  // KONEKSI KE SERVER (server adalah sumber data tunggal)
  // ==========================================
  async init() {
    this.token = null;
    try { this.token = sessionStorage.getItem('domino_token'); } catch (e) { /* abaikan */ }
    this.setupEventListeners();
    this.setupBackgroundSync();
    if (!this.token) { this.showLogin(); return; }
    this.hideLogin();
    await this.loadState(true);
    this.render();
    if (this.state.rev !== null) { this.updateAccountBadge(); this.afterLogin(); }
  }

  afterLogin() {
    this.checkLegacyImport();
  }

  // API di alamat lain (Supabase Edge Function) bila config.js mengisi API_URL; kalau tidak, server yang sama (/api)
  remoteApi() {
    return !!(typeof window !== 'undefined' && window.DOMINO_CONFIG && window.DOMINO_CONFIG.API_URL);
  }

  apiUrl(route, query = '') {
    const base = this.remoteApi() ? String(window.DOMINO_CONFIG.API_URL).replace(/\/+$/, '') : '/api';
    return `${base}/${route}${query ? '?' + query : ''}`;
  }

  authHeaders(extra = {}) {
    return this.token ? { ...extra, 'X-Session': this.token } : extra;
  }

  describeBadReply(res) {
    if (this.remoteApi()) {
      if (res.status === 404) return 'Alamat API tidak ditemukan. Periksa API_URL di config.js dan pastikan Edge Function "api" sudah di-deploy.';
      return `Layanan API membalas dengan kesalahan (HTTP ${res.status}).`;
    }
    if (res.status === 404) {
      return 'Server yang berjalan adalah VERSI LAMA (tidak punya alamat /api yang baru). Hentikan server (Ctrl+C), pastikan memakai file server.cjs terbaru, lalu jalankan: npm start';
    }
    return `Server membalas dengan kesalahan (HTTP ${res.status}).`;
  }

  async loadState(force = false) {
    if (!this.token) return false;
    try {
      const q = new URLSearchParams();
      if (!force && this.state.rev !== null && this.state.rev !== undefined) q.set('rev', this.state.rev);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      let res;
      try {
        res = await fetch(this.apiUrl('state', q.toString()), { cache: 'no-store', signal: ctrl.signal, headers: this.authHeaders() });
      } finally {
        clearTimeout(timer);
      }
      if (res.status === 401) { this.handleAuthLost('Sesi berakhir. Silakan masuk lagi.'); return false; }
      let json = null;
      try { json = await res.json(); } catch (e) { /* bukan JSON */ }
      if (!res.ok || !json) {
        this._loadErr = this.describeBadReply(res);
        this.setConnected(false);
        return false;
      }
      this._loadErr = '';
      this.setConnected(true);
      if (json.unchanged) return false;
      this.applyServerState(json);
      return true;
    } catch (e) {
      this._loadErr = this.remoteApi()
        ? 'Tidak bisa menghubungi layanan API. Periksa koneksi internet dan API_URL di config.js.'
        : 'Tidak bisa menghubungi server. Pastikan server berjalan ("npm start") dan alamatnya benar.';
      this.setConnected(false);
      return false;
    }
  }

  applyServerState(s) {
    if (!s || !Array.isArray(s.players)) return;
    Object.assign(this.state, {
      rev: s.rev,
      is_demo: !!s.is_demo,
      me: s.me || null,
      today: s.today || '',
      seasons: s.seasons || [],
      players: s.players || [],
      sessions: s.sessions || [],
      matches: s.matches || [],
      loss_events: s.loss_events || [],
      special_events: s.special_events || [],
      season_snapshots: s.season_snapshots || [],
      settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) },
      proposals: s.proposals || [],
      audit_log: s.audit_log || [],
      config: s.config || {}
    });
    this._fetchedAt = Date.now();
    this.updateAccountBadge();

    // Season yang sedang dilihat disimpan per perangkat (bukan dibagi ke semua orang)
    const ids = this.state.seasons.map(x => x.season_id);
    let want = null;
    try { want = localStorage.getItem('domino_season'); } catch (e) { /* abaikan */ }
    if (!ids.includes(want)) want = ids.includes(this.state.current_season_id) ? this.state.current_season_id : null;
    if (!want) {
      const active = this.state.seasons.find(x => x.status === 'active');
      want = active ? active.season_id : (ids[ids.length - 1] || '');
    }
    this.state.current_season_id = want;
  }

  selectSeason(id) {
    this.state.current_season_id = id;
    try { localStorage.setItem('domino_season', id); } catch (e) { /* abaikan */ }
  }

  setConnected(ok) {
    this.connected = ok;
    const el = document.getElementById('storage-status');
    if (!el) return;
    if (ok) {
      el.className = 'text-[10px] font-bold mt-2 text-emerald-700';
      el.textContent = '🟢 Terhubung ke server';
    } else {
      el.className = 'text-[10px] font-bold mt-2 text-domino-red';
      el.textContent = '⚠️ Server tidak terjangkau. Perubahan tidak bisa disimpan.';
    }
  }

  async cmd(command, payload = {}, extra = {}) {
    if (!this.token) { this.showLogin(); return { ok: false, code: 'AUTH' }; }
    let res, json;
    try {
      res = await fetch(this.apiUrl('command'), {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ command, payload, ...extra })
      });
    } catch (e) {
      this.setConnected(false);
      this.notify('Server tidak terjangkau\nPerubahan tidak tersimpan. Periksa koneksi lalu coba lagi.', 'error');
      return { ok: false, code: 'OFFLINE' };
    }
    if (res.status === 401) { this.handleAuthLost('Sesi berakhir. Silakan masuk lagi.'); return { ok: false, code: 'AUTH' }; }
    try {
      json = await res.json();
    } catch (e) {
      this.setConnected(false);
      this.notify(this.describeBadReply(res), 'error');
      return { ok: false, code: 'OFFLINE' };
    }
    this.setConnected(true);
    if (json && json.state) {
      this.applyServerState(json.state);
      if (!json.ok) this.renderIfIdle();
    }
    return json || { ok: false, error: 'Balasan server tidak valid.' };
  }

  // Notifikasi bergaya kartu (pengganti alert bawaan browser). "Judul\nKeterangan"; kind: success | error | warn | info.
  // Tanpa elemen #toast-host (mis. uji otomatis) otomatis memakai alert.
  notify(msg, kind) {
    const text = String(msg == null ? '' : msg).trim();
    const host = typeof document !== 'undefined' ? document.getElementById('toast-host') : null;
    if (!host || typeof host.appendChild !== 'function' || typeof document.createElement !== 'function') { alert(text); return; }
    let k = kind;
    if (!k) k = /^✅/.test(text) ? 'success' : /^(❌|Gagal)/.test(text) ? 'error' : /^(Peringatan|Masukkan|Nama sesi|URL harus|Belum ada|Masih ada|Season ini|Sesi ".*" berisi|Perubahan ini tidak|Game yang akan|File ini)/.test(text) ? 'warn' : 'info';
    const clean = text.replace(/^(✅|❌|⚠️?)\s*/, '');
    let [title, ...rest] = clean.split('\n');
    let desc = rest.join('\n').trim();
    if (!desc && title.length > 70) { const i = title.search(/[.!?]\s/); if (i > 10) { desc = title.slice(i + 2).trim(); title = title.slice(0, i + 1); } }
    const icons = {
      success: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path class="dl-check" d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
      error: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
      warn: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 7v6M12 17.2v.1"/></svg>',
      info: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 11v6M12 7.2v.1"/></svg>'
    };
    const ms = Math.min(9000, (k === 'error' || k === 'warn' ? 6500 : 3800) + (title.length + desc.length) * 35);
    const el = document.createElement('div');
    el.className = 'dl-toast dl-toast-' + k;
    el.setAttribute('role', k === 'error' ? 'alert' : 'status');
    el.innerHTML = `<div class="dl-toast-icon">${icons[k] || icons.info}</div>
      <div class="dl-toast-body"><div class="dl-toast-title">${this.esc(title)}</div>${desc ? `<div class="dl-toast-desc">${this.esc(desc)}</div>` : ''}</div>
      <button type="button" class="dl-toast-x" aria-label="Tutup">&times;</button>
      <span class="dl-toast-bar" style="animation-duration:${ms}ms"></span>`;
    let gone = false;
    const close = () => {
      if (gone) return; gone = true;
      el.classList.add('leaving');
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 230);
    };
    el.addEventListener('click', close);
    host.appendChild(el);
    while (host.children && host.children.length > 3) { const first = host.children[0]; if (first && first.parentNode) first.parentNode.removeChild(first); else break; }
    setTimeout(close, ms);
  }

  showError(res) {
    if (!res || ['OFFLINE', 'AUTH'].includes(res.code)) return;
    this.notify(res.error || 'Terjadi kesalahan.', 'error');
  }

  setupBackgroundSync() {
    const tick = async () => {
      if (document.visibilityState !== 'visible' || !this.token) return;
      const changed = await this.loadState();
      if (changed) this.renderIfIdle();
    };
    document.addEventListener('visibilitychange', tick);
    // Lewat internet (Supabase) cukup tiap 15 detik agar hemat kuota; di server sendiri tiap 4 detik
    setInterval(tick, this.remoteApi() ? 15000 : 4000);
  }

  // Jangan merender ulang saat ada form terbuka atau orang sedang mengetik
  renderIfIdle() {
    const host = document.getElementById('modal-host');
    const ae = document.activeElement;
    const typing = ae && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName);
    if ((host && host.innerHTML.trim()) || typing) { this._renderPending = true; return; }
    this.render();
  }

  renderOffline() {
    const el = document.getElementById(`view-${this.state.current_tab || 'dashboard'}`) || document.getElementById('view-dashboard');
    if (!el) return;
    el.classList.remove('hidden');
    el.innerHTML = `
      <div class="bg-white rounded-[26px] p-8 border border-domino-border shadow-card text-center">
        <p class="text-3xl mb-2">📡</p>
        <h3 class="text-lg font-black text-domino-black mb-2">Belum terhubung ke server</h3>
        <p class="text-xs text-amber-900 max-w-md mx-auto">${this.esc(this._loadErr || 'Menunggu koneksi ke server...')}</p>
        <p class="text-[11px] text-amber-800 mt-3">Aplikasi akan terbuka otomatis begitu server terjangkau.</p>
      </div>`;
  }

  // ---------- Login PIN ----------
  showLogin(msg = '') {
    this._pin = '';
    const el = document.getElementById('login-overlay');
    if (!el) return;
    el.classList.remove('hidden');
    const key = d => `<button type="button" onclick="app.pinKey('${d}')" class="w-20 h-20 mx-auto rounded-full text-4xl font-black text-domino-black hover:bg-amber-50 active:bg-amber-100">${d}</button>`;
    el.innerHTML = `
      <div class="w-full max-w-sm px-6 my-auto py-8 text-center">
        <h2 class="text-3xl font-black text-domino-black">Masukkan PIN</h2>
        <p class="text-base text-amber-800 mb-8">Gunakan PIN pemain Anda</p>
        <div id="pin-dots" class="flex justify-center gap-5 h-6 mb-3"></div>
        <p id="login-msg" class="text-sm text-domino-red font-bold min-h-[1.5rem] mb-4">${this.esc(msg)}</p>
        <div class="grid grid-cols-3 gap-y-4 mb-6">
          ${['1','2','3','4','5','6','7','8','9'].map(key).join('')}
          <button type="button" onclick="app.pinForgot()" class="mx-auto h-20 text-base font-bold text-slate-500">Lupa?</button>
          ${key('0')}
          <button type="button" onclick="app.pinBack()" class="w-20 h-20 mx-auto rounded-full text-4xl text-slate-500 hover:bg-amber-50" aria-label="Hapus">⌫</button>
        </div>
        <button type="button" onclick="app.submitLogin()" class="w-full py-4 bg-domino-red hover:bg-domino-redHover text-white rounded-2xl font-black text-xl shadow-pill">Masuk</button>
      </div>`;
    this.renderPinDots();
    if (!this._pinKeyBound) {
      this._pinKeyBound = true;
      document.addEventListener('keydown', (e) => {
        const ov = document.getElementById('login-overlay');
        if (!ov || ov.classList.contains('hidden')) return;
        if (/^\d$/.test(e.key)) this.pinKey(e.key);
        else if (e.key === 'Backspace') this.pinBack();
        else if (e.key === 'Enter') this.submitLogin();
      });
    }
  }

  hideLogin() {
    const el = document.getElementById('login-overlay');
    if (el) { el.classList.add('hidden'); el.innerHTML = ''; }
  }

  renderPinDots() {
    const el = document.getElementById('pin-dots');
    if (!el) return;
    const n = Math.max(4, (this._pin || '').length);
    el.innerHTML = Array.from({ length: n }, (_, i) =>
      `<span class="w-5 h-5 rounded-full ${i < this._pin.length ? 'bg-domino-red' : 'bg-amber-200'}"></span>`).join('');
  }

  setLoginMsg(text) {
    const el = document.getElementById('login-msg');
    if (el) el.textContent = text;
  }

  pinKey(d) {
    if ((this._pin || '').length >= 6) return;
    this._pin = (this._pin || '') + d;
    this.renderPinDots();
    this.setLoginMsg('');
  }

  pinBack() {
    this._pin = (this._pin || '').slice(0, -1);
    this.renderPinDots();
  }

  pinForgot() {
    this.notify('PIN bawaan adalah 4 angka dari nomor Player ID Anda.\nContoh: PL01 = 0001, PL02 = 0002, PL10 = 0010.\n\nJika sudah mengganti PIN dan lupa, minta ketua liga mereset PIN Anda.');
  }

  async submitLogin() {
    const pin = this._pin || '';
    if (pin.length < 4) { this.setLoginMsg('PIN minimal 4 angka.'); return; }
    this.setLoginMsg('Memeriksa...');
    let res, json;
    try {
      res = await fetch(this.apiUrl('login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
    } catch (e) {
      this._pin = ''; this.renderPinDots();
      this.setLoginMsg('Server tidak terjangkau. Pastikan server berjalan ("npm start").');
      return;
    }
    try {
      json = await res.json();
    } catch (e) {
      this._pin = ''; this.renderPinDots();
      this.setLoginMsg(this.describeBadReply(res));
      return;
    }
    if (!json.ok) {
      this._pin = ''; this.renderPinDots();
      this.setLoginMsg(json.error || 'PIN tidak dikenal.');
      return;
    }
    this.token = json.token;
    try { sessionStorage.setItem('domino_token', json.token); } catch (e) { /* abaikan */ }
    this._pin = '';
    this.hideLogin();
    this.state.rev = null;
    await this.loadState(true);
    this.render();
    if (this.state.rev !== null) { this.updateAccountBadge(); this.afterLogin(); }
  }

  handleAuthLost(msg) {
    this.token = null;
    try { sessionStorage.removeItem('domino_token'); } catch (e) { /* abaikan */ }
    this.state.rev = null;
    this.state.me = null;
    this.updateAccountBadge();
    this.showLogin(msg);
  }

  async logout() {
    try { await fetch(this.apiUrl('logout'), { method: 'POST', headers: this.authHeaders() }); } catch (e) { /* abaikan */ }
    this.closeModal();
    this.handleAuthLost('');
  }

  // ---------- Util ----------
  nextId(prefix, items, key, pad) {
    let max = 0;
    items.forEach(it => {
      const m = String(it[key] || '').match(/(\d+)$/);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + String(max + 1).padStart(pad, '0');
  }

  // Kode data internal tetap "S100"/"S1000"; yang tampil ke pengguna adalah "Ratus"/"Ribu"
  eventLabel(type) {
    return type === 'S1000' ? 'Ribu' : type === 'S100' ? 'Ratus' : type === 'DOM' ? 'Dom' : type;
  }

  // Untuk teks lama yang tersimpan (misal judul penghargaan di arsip)
  relabel(text) {
    return String(text ?? '').replace(/S1000/g, 'Ribu').replace(/S100/g, 'Ratus');
  }

  attr(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  isSeasonLocked(seasonId = this.state.current_season_id) {
    const s = this.state.seasons.find(x => x.season_id === seasonId);
    return !!s && s.status === 'finalized';
  }

  guardLocked() {
    if (this.isSeasonLocked()) {
      this.notify('Season ini sudah difinalisasi dan terkunci. Mulai season baru di menu "Arsip & Finalisasi" untuk lanjut mencatat game.');
      return true;
    }
    return false;
  }

  // Pembuat game boleh mengoreksi langsung selama masa koreksi cepat (dihitung server)
  isInGrace(m) {
    return !!(m && m.grace_left_ms > 0 && Date.now() - (this._fetchedAt || 0) < m.grace_left_ms);
  }

  // ---------- Akun & PIN ----------
  updateAccountBadge() {
    const me = this.state.me;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    const parts = me ? me.name.trim().split(/\s+/) : [];
    const initials = me ? (parts.length > 1 ? parts[0][0] + parts[1][0] : me.name.trim().slice(0, 2)).toUpperCase() : '?';
    set('actor-badge', me ? `👤 ${me.name} · akun` : '');
    set('account-avatar', initials);
    set('account-name', me ? me.name : 'Belum masuk');
    set('account-sub', me ? `Pemain · ${me.player_id}` : '');
  }

  openAccountModal() {
    const me = this.state.me;
    if (!me) return;
    this.showModal(`
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-sm w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-1">Akun: ${this.esc(me.name)}</h3>
          <p class="text-xs text-amber-800 mb-4">Semua perubahan yang Anda buat tercatat atas nama ini. ${me.pin_custom ? 'Anda memakai PIN sendiri.' : 'Anda masih memakai PIN bawaan (mudah ditebak), sebaiknya ganti.'}</p>
          <div class="space-y-2">
            <button onclick="app.openChangePinModal()" class="w-full px-4 py-3 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 rounded-2xl font-black text-xs text-left">🔐 Ubah PIN</button>
            <button onclick="app.logout()" class="w-full px-4 py-3 bg-domino-red hover:bg-domino-redHover text-white rounded-2xl font-black text-xs text-left">🚪 Keluar</button>
            <button data-close-modal class="w-full px-4 py-2 text-xs font-bold text-slate-400">Tutup</button>
          </div>
        </div>
      </div>`);
  }

  openChangePinModal() {
    this.showModal(`
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-sm w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-1">Ubah PIN</h3>
          <p class="text-xs text-amber-800 mb-4">PIN baru terdiri dari 5 atau 6 angka dan tidak boleh sama dengan PIN pemain lain.</p>
          <form onsubmit="app.submitChangePin(event)">
            <label class="block text-xs font-black text-amber-950 mb-1">PIN saat ini</label>
            <input type="password" id="pin-current" inputmode="numeric" maxlength="6" autocomplete="off" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-sm font-black tracking-widest text-domino-black mb-3">
            <label class="block text-xs font-black text-amber-950 mb-1">PIN baru (5 atau 6 angka)</label>
            <input type="password" id="pin-new" inputmode="numeric" maxlength="6" autocomplete="off" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-sm font-black tracking-widest text-domino-black mb-3">
            <label class="block text-xs font-black text-amber-950 mb-1">Ulangi PIN baru</label>
            <input type="password" id="pin-new2" inputmode="numeric" maxlength="6" autocomplete="off" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-sm font-black tracking-widest text-domino-black">
            <p id="pin-msg" class="text-[11px] text-domino-red font-bold mt-1 min-h-[1rem]"></p>
            <div class="flex justify-end gap-2 pt-3 border-t border-amber-100">
              <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
              <button type="submit" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Simpan PIN</button>
            </div>
          </form>
        </div>
      </div>`);
  }

  async submitChangePin(e) {
    e.preventDefault();
    const cur = (document.getElementById('pin-current')?.value || '').trim();
    const nw = (document.getElementById('pin-new')?.value || '').trim();
    const nw2 = (document.getElementById('pin-new2')?.value || '').trim();
    const msg = document.getElementById('pin-msg');
    const say = t => { if (msg) msg.textContent = t; };
    if (!/^\d{5,6}$/.test(nw)) { say('PIN baru harus 5 atau 6 angka.'); return; }
    if (nw !== nw2) { say('Pengulangan PIN baru tidak sama.'); return; }
    const res = await this.cmd('change_pin', { current_pin: cur, new_pin: nw });
    if (!res.ok) { if (!['OFFLINE', 'AUTH'].includes(res.code)) say(res.error || 'Gagal.'); return; }
    this.closeModal();
    this.notify('✅ PIN berhasil diubah\nGunakan PIN baru saat masuk berikutnya.');
    this.render();
  }

  // Data dari versi lama aplikasi (tersimpan di browser) ditawarkan untuk diimpor ke server
  async checkLegacyImport() {
    try {
      if (localStorage.getItem('domino_legacy_done')) return;
      const raw = localStorage.getItem('domino_league_data');
      if (!raw) { localStorage.setItem('domino_legacy_done', '1'); return; }
      const d = JSON.parse(raw);
      const hasData = d && !d.is_demo && Array.isArray(d.matches) && d.matches.length > 0;
      const serverHasReal = !this.state.is_demo && this.state.matches.length > 0;
      if (!hasData || serverHasReal) { localStorage.setItem('domino_legacy_done', '1'); return; }
      if (!confirm(`Ditemukan data lama di browser ini (${d.matches.length} game).\n\nImpor ke server sekarang? Data di server akan diganti dengan data ini.\n(Batal = lewati, akan ditanyakan lagi nanti)`)) return;
      const res = await this.cmd('import_legacy', { state: d }, { confirm: 'FINAL' });
      if (res.ok) {
        localStorage.setItem('domino_legacy_done', '1');
        this.render();
        this.notify('✅ Data lama berhasil diimpor ke server.');
      } else {
        this.showError(res);
      }
    } catch (e) { /* abaikan */ }
  }

  // ---------- Konfirmasi "FINAL" ----------
  askFinal(title, desc) {
    return new Promise(resolve => {
      this._finalResolve = resolve;
      this.showModal(`
        <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
            <h3 class="text-lg font-black text-domino-black mb-2">${this.esc(title)}</h3>
            <p class="text-xs text-amber-900 mb-4">${this.esc(desc)}</p>
            <form onsubmit="app.submitFinal(event)">
              <label class="block text-xs font-black text-domino-red mb-2">Jika Anda yakin dengan perubahan, ketik "FINAL" di box bawah ini</label>
              <input type="text" id="final-input" autocomplete="off" placeholder="FINAL" class="w-full bg-white border border-amber-300 rounded-xl p-2.5 text-sm font-black tracking-widest text-domino-black">
              <p id="final-msg" class="text-[11px] text-domino-red font-bold mt-1 min-h-[1rem]"></p>
              <div class="flex justify-end gap-2 pt-3">
                <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
                <button type="submit" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Lanjutkan</button>
              </div>
            </form>
          </div>
        </div>`);
      setTimeout(() => { const i = document.getElementById('final-input'); if (i && i.focus) i.focus(); }, 50);
    });
  }

  submitFinal(e) {
    e.preventDefault();
    const v = (document.getElementById('final-input')?.value || '').trim();
    if (v.toUpperCase() !== 'FINAL') {
      const m = document.getElementById('final-msg');
      if (m) m.textContent = 'Ketik persis: FINAL';
      return;
    }
    const r = this._finalResolve;
    this._finalResolve = null;
    this.closeModal();
    if (r) r(true);
  }

  // ---------- Edit/hapus game: usulan 2 pemain atau paksa dengan kata sandi ----------
  openGameChangeChoice(command, payload, title, desc) {
    this._change = { command, payload, title, desc };
    const force = this.state.config && this.state.config.force_enabled;
    this.showModal(`
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-2">${this.esc(title)}</h3>
          <p class="text-xs text-amber-900 mb-4">${this.esc(desc)}</p>
          <div class="space-y-2">
            <button onclick="app.submitProposal()" class="w-full px-4 py-3 bg-domino-red hover:bg-domino-redHover text-white rounded-2xl font-black text-xs shadow-pill text-left">
              📨 Ajukan persetujuan <span class="block font-bold opacity-90">Berlaku setelah ${(this.state.config && this.state.config.approvals_required) || 1} pemain lain di game ini mengesahkan</span>
            </button>
            ${force ? `<button onclick="app.openForceModal()" class="w-full px-4 py-3 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 rounded-2xl font-black text-xs text-left">
              🔑 Paksa dengan kata sandi <span class="block font-bold text-amber-800">Langsung berlaku, tercatat sebagai PAKSA di Riwayat</span>
            </button>` : ''}
            <button data-close-modal class="w-full px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
          </div>
        </div>
      </div>`);
  }

  async submitProposal() {
    const c = this._change;
    if (!c) return;
    const res = await this.cmd(c.command, c.payload, { mode: 'propose' });
    if (!res.ok) { this.showError(res); return; }
    this.closeModal();
    this.notify('✅ Usulan dikirim\nPerubahan berlaku setelah pemain lain di game ini mengesahkannya (ia harus masuk dengan PIN-nya sendiri).');
    this.switchTab('input-game');
    this.render();
  }

  openForceModal() {
    const c = this._change;
    if (!c) return;
    this.showModal(`
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-1">${this.esc(c.heading || 'Paksa: ' + c.title)}</h3>
          <p class="text-xs text-amber-900 mb-4">${this.esc(c.intro || 'Perubahan langsung berlaku tanpa pengesahan pemain.')} ${c.noReason ? 'Nama Anda dan waktu akan tercatat di Riwayat.' : 'Nama Anda, waktu, dan alasan akan tercatat dan terlihat oleh semua orang.'}</p>
          <form onsubmit="app.submitForce(event)">
            <label class="block text-xs font-black text-amber-950 mb-1">Kata sandi</label>
            <input type="password" id="force-password" autocomplete="off" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black mb-3">
            ${c.noReason ? '' : `<label class="block text-xs font-black text-amber-950 mb-1">Alasan (wajib)</label>
            <input type="text" id="force-reason" maxlength="200" required placeholder="Contoh: salah catat, pemain sudah pulang" class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">`}
            <p id="force-msg" class="text-[11px] text-domino-red font-bold mt-1 min-h-[1rem]"></p>
            <div class="flex justify-end gap-2 pt-3 border-t border-amber-100">
              <button type="button" onclick="${c.forceOnly ? 'app.closeModal()' : 'app.openGameChangeChoice(app._change.command, app._change.payload, app._change.title, app._change.desc)'}" class="px-4 py-2 text-xs font-bold text-slate-400">${c.forceOnly ? 'Batal' : 'Kembali'}</button>
              <button type="submit" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">${this.esc(c.submitLabel || 'Paksa Simpan')}</button>
            </div>
          </form>
        </div>
      </div>`);
  }

  async submitForce(e) {
    e.preventDefault();
    const c = this._change;
    if (!c) return;
    const password = document.getElementById('force-password')?.value || '';
    const reason = (document.getElementById('force-reason')?.value || '').trim();
    const res = await this.cmd(c.command, c.payload, { ...(c.extra || {}), mode: 'force', password, reason });
    // Galat kata sandi: kotak tetap terbuka. Galat lain pada aksi dengan onDone (mis. Google Sheets gagal): kata sandi sudah benar, tutup lalu tampilkan hasilnya.
    const stay = ['OFFLINE', 'AUTH', 'BAD_PASSWORD', 'LOCKED', 'REASON_REQUIRED', 'BAD_MODE', 'FORCE_DISABLED', 'RATE', 'BUSY'];
    if (!res.ok && (!c.onDone || stay.includes(res.code))) {
      const m = document.getElementById('force-msg');
      if (m && !['OFFLINE', 'AUTH'].includes(res.code)) m.textContent = res.error || 'Gagal.';
      return;
    }
    this.closeModal();
    if (c.onDone) { await c.onDone(res); return; }
    if (c.command === 'reset_pin') this.notify(`✅ PIN dikembalikan ke bawaan\nPIN sekarang: ${res.data.default_pin}. Tercatat di Riwayat.`);
    else if (c.command === 'export_all') this.saveJsonFile(res.data.backup);
    else this.notify('✅ Perubahan dipaksakan\nTercatat di Riwayat Perubahan dan terlihat oleh semua pemain.');
    this.render();
  }

  saveJsonFile(obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `domino-league-cadangan-${(this.state.today || new Date().toISOString().slice(0, 10))}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  downloadBackup() {
    if (!(this.state.config && this.state.config.force_enabled)) {
      this.notify('Unduh cadangan memakai kata sandi paksa. Atur FORCE_PASSWORD di server terlebih dahulu.');
      return;
    }
    this._change = { command: 'export_all', payload: {}, title: 'Unduh cadangan data', desc: '', forceOnly: true, intro: 'Seluruh data liga akan diunduh sebagai file JSON (tanpa PIN pemain).' };
    this.openForceModal();
  }

  openServerBackups() {
    if (!(this.state.config && this.state.config.force_enabled)) {
      this.notify('Cadangan otomatis memakai kata sandi paksa. Atur FORCE_PASSWORD di server terlebih dahulu.');
      return;
    }
    this._change = {
      command: 'list_backups', payload: {}, title: 'Cadangan otomatis server', heading: 'Kata sandi: Cadangan Otomatis',
      intro: 'Menampilkan daftar salinan cadangan yang disimpan server.', forceOnly: true, noReason: true, submitLabel: 'Lihat Daftar',
      onDone: async (res) => {
        if (!res.ok) { this.showError(res); return; }
        this.showBackupList(res.data.backups || []);
      }
    };
    this.openForceModal();
  }

  showBackupList(list) {
    const fmt = iso => { try { return new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return String(iso || '-'); } };
    const rows = list.length ? list.map(b => `
      <div class="flex items-center justify-between gap-3 py-2.5 border-b border-amber-100">
        <div class="text-xs">
          <div class="font-black text-domino-black">${this.esc(fmt(b.at))}</div>
          <div class="text-amber-800">Revisi ${this.esc(b.rev === null || b.rev === undefined ? '-' : b.rev)}${b.reason ? ' · ' + this.esc(b.reason) : ''}</div>
        </div>
        <button type="button" data-backup-id="${this.esc(b.id)}" onclick="app.restoreServerBackup(this.dataset.backupId)" class="px-3 py-1.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Pulihkan</button>
      </div>`).join('') : '<p class="text-xs text-amber-800 py-4">Belum ada salinan cadangan.</p>';
    this.showModal(`
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-1">Cadangan Otomatis Server</h3>
          <p class="text-xs text-amber-900 mb-3">Pilih salinan yang ingin dipulihkan. Data sekarang diganti isi salinan itu (riwayat perubahan tetap ada) dan PIN semua pemain kembali ke bawaan.</p>
          <div class="max-h-72 overflow-y-auto">${rows}</div>
          <div class="flex justify-end pt-3"><button type="button" data-close-modal class="px-4 py-2 bg-amber-100 text-amber-950 rounded-xl text-xs font-bold">Tutup</button></div>
        </div>
      </div>`);
  }

  async restoreServerBackup(id) {
    const ok = await this.askFinal('Pulihkan cadangan server', 'Seluruh data sekarang akan DIGANTI dengan isi salinan yang dipilih. PIN semua pemain kembali ke PIN bawaan. Keadaan sekarang tetap disimpan sebagai salinan baru.');
    if (!ok) return;
    this._change = {
      command: 'restore_backup', payload: { id }, extra: { confirm: 'FINAL' }, title: 'Pulihkan cadangan server', heading: 'Kata sandi: Pulihkan Cadangan',
      intro: 'Masukkan kata sandi untuk memulihkan salinan yang dipilih.', forceOnly: true, noReason: true, submitLabel: 'Pulihkan',
      onDone: async (res) => {
        if (!res.ok) { this.showError(res); return; }
        try { localStorage.removeItem('domino_season'); } catch (e) { /* abaikan */ }
        this.notify('✅ Cadangan dipulihkan\nPIN semua pemain kembali ke PIN bawaan.');
        await this.loadState(true);
        this.render();
      }
    };
    this.openForceModal();
  }

  async importBackupFile(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    let data = null;
    try { data = JSON.parse(await file.text()); } catch (e) { /* bukan JSON */ }
    input.value = '';
    if (!data || !Array.isArray(data.players) || !Array.isArray(data.matches) || !Array.isArray(data.seasons)) {
      this.notify('File ini bukan cadangan Domino League yang valid.');
      return;
    }
    const ok = await this.askFinal('Pulihkan dari cadangan', `Seluruh data sekarang akan DIGANTI dengan isi file (${data.players.length} pemain, ${data.matches.length} game). PIN semua pemain kembali ke PIN bawaan.`);
    if (!ok) return;
    const res = await this.cmd('import_legacy', { state: data }, { confirm: 'FINAL' });
    if (!res.ok) { this.showError(res); return; }
    this.notify('✅ Data berhasil dipulihkan dari file cadangan.');
    this.render();
  }

  openResetPin(pid) {
    const p = this.state.players.find(x => x.player_id === pid);
    if (!p) return;
    this._change = { command: 'reset_pin', payload: { player_id: pid }, title: `Reset PIN ${p.display_name}`, desc: '', forceOnly: true, intro: 'PIN pemain ini dikembalikan ke PIN bawaan (4 angka dari nomor ID).' };
    this.openForceModal();
  }

  // ---------- Persetujuan ----------
  pendingProposalsHtml() {
    const sid = this.state.current_season_id;
    const list = (this.state.proposals || []).filter(p => p.status === 'pending' && p.season_id === sid);
    if (!list.length) return '';
    const me = this.state.me;
    const canVote = p => !!me && p.eligible.some(e => e.player_id === me.player_id) && !p.approvals.includes(me.player_id) && !p.rejections.includes(me.player_id);
    const names = ids => ids.map(id => (this.state.players.find(p => p.player_id === id) || {}).display_name || id).join(', ');
    return `
      <div class="bg-white rounded-[26px] p-4 sm:p-5 shadow-card border-2 border-amber-400 mb-5">
        <h4 class="font-black text-domino-black text-sm mb-1">⏳ Menunggu Persetujuan (${list.length})</h4>
        <p class="text-[11px] text-amber-800 mb-3">Perubahan baru berlaku setelah ${(this.state.config && this.state.config.approvals_required) || 1} pemain lain di game itu mengesahkan. Satu penolakan membatalkan usulan.</p>
        ${list.map(p => {
          const hoursLeft = Math.max(1, Math.round((Date.parse(p.expires_at) - Date.now()) / 3600000));
          return `
          <div class="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 mb-3">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <p class="text-xs font-black text-domino-black">${this.esc(p.summary)} <span class="text-amber-800 font-bold">· diajukan ${this.esc(p.proposer)} · sisa ±${hoursLeft} jam</span></p>
                <p class="text-[11px] text-slate-500 mt-1"><b>Sebelum:</b> ${this.esc(p.before_text)}</p>
                <p class="text-[11px] text-slate-800"><b>Sesudah:</b> ${this.esc(p.after_text)}</p>
                <p class="text-[11px] font-black text-amber-900 mt-1">Persetujuan ${p.approvals.length}/${p.required}${p.approvals.length ? ' · ' + this.esc(names(p.approvals)) : ''}</p>
                ${p.mine ? '<p class="text-[10px] font-bold text-domino-red mt-0.5">Anda pengusul. Pemain lain yang harus mengesahkan (keluar, lalu masuk dengan PIN pemain itu).</p>' : ''}
                <p class="text-[10px] text-slate-400 mt-0.5">Yang boleh memberi suara: ${this.esc(p.eligible.map(e => e.name).join(', '))}</p>
              </div>
              <div class="flex flex-wrap gap-2">
                ${canVote(p) ? `<button onclick="app.openVoteModal('${p.id}','approve')" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs">✅ Sahkan</button>
                <button onclick="app.openVoteModal('${p.id}','reject')" class="px-3 py-2 bg-white hover:bg-rose-50 text-domino-red border border-rose-200 rounded-xl font-black text-xs">❌ Tolak</button>` : ''}
                ${p.mine ? `<button onclick="app.cancelProposal('${p.id}')" class="px-3 py-2 text-xs font-bold text-slate-400 hover:text-domino-black">Batalkan usulan</button>` : ''}
              </div>
            </div>
          </div>`;
        }).join('')}
      </div>`;
  }

  openVoteModal(proposalId, vote) {
    const p = (this.state.proposals || []).find(x => x.id === proposalId);
    const me = this.state.me;
    if (!p || !me) return;
    this._vote = { id: proposalId, vote };
    this.showModal(`
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-1">${vote === 'approve' ? '✅ Sahkan' : '❌ Tolak'} perubahan</h3>
          <p class="text-xs text-amber-900 mb-1">${this.esc(p.summary)} (diajukan ${this.esc(p.proposer)})</p>
          <p class="text-[11px] text-slate-500 mb-0.5"><b>Sebelum:</b> ${this.esc(p.before_text)}</p>
          <p class="text-[11px] text-slate-800 mb-4"><b>Sesudah:</b> ${this.esc(p.after_text)}</p>
          <p class="text-xs font-bold text-amber-950 mb-3">Anda memberi suara sebagai <span class="text-domino-red">${this.esc(me.name)}</span>.</p>
          <p id="vote-msg" class="text-[11px] text-domino-red font-bold min-h-[1rem]"></p>
          <div class="flex justify-end gap-2 pt-3 border-t border-amber-100">
            <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
            <button type="button" onclick="app.submitVote()" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Kirim Suara</button>
          </div>
        </div>
      </div>`);
  }

  async submitVote() {
    const v = this._vote;
    if (!v) return;
    const res = await this.cmd('vote', { proposal_id: v.id, vote: v.vote });
    if (!res.ok) {
      const m = document.getElementById('vote-msg');
      if (m && !['OFFLINE', 'AUTH'].includes(res.code)) m.textContent = res.error || 'Gagal.';
      return;
    }
    this.closeModal();
    const st = res.data.status;
    if (st === 'applied') this.notify('✅ Disahkan\nPerubahan sudah diterapkan dan tercatat di Riwayat.');
    else if (st === 'pending') this.notify(`✅ Suara tercatat (${res.data.approvals}/${res.data.required})\nMenunggu pemain lain.`);
    else if (st === 'rejected') this.notify('Usulan ditolak dan dibatalkan.');
    else if (st === 'stale') this.notify('Usulan batal: game sudah berubah sejak diajukan. Silakan ajukan ulang.');
    this.render();
  }

  async cancelProposal(id) {
    if (!confirm('Batalkan usulan ini?')) return;
    const res = await this.cmd('cancel_proposal', { proposal_id: id });
    if (!res.ok) { this.showError(res); return; }
    this.render();
  }

  // ---------- Riwayat perubahan ----------
  undoDescriptor(a) {
    if (!a.changed || !a.details || !a.match_id) return null;
    const exists = this.state.matches.some(m => m.match_id === a.match_id);
    if ((a.action === 'add_match' || a.action === 'restore_match') && exists) {
      return { command: 'delete_match', payload: { match_id: a.match_id }, title: `Batalkan game ${a.match_id}` };
    }
    if (a.action === 'edit_match' && exists && a.details.before_form) {
      return { command: 'edit_match', payload: { match_id: a.match_id, ...a.details.before_form }, title: `Kembalikan game ${a.match_id} ke kondisi sebelumnya` };
    }
    if (a.action === 'delete_match' && !exists && a.details.before_record) {
      return { command: 'restore_match', payload: { record: a.details.before_record }, title: `Pulihkan game ${a.match_id}` };
    }
    return null;
  }

  undoEntry(entryId) {
    const a = (this.state.audit_log || []).find(x => x.id === entryId);
    const d = a && this.undoDescriptor(a);
    if (!d) { this.notify('Perubahan ini tidak bisa dikembalikan lagi.'); return; }
    if (this.guardLocked()) return;
    this.openGameChangeChoice(d.command, d.payload, d.title, 'Mengembalikan perubahan juga harus disahkan pemain lain di game itu (atau dipaksa dengan kata sandi).');
  }

  renderHistory() {
    const c = document.getElementById('view-history');
    if (!c) return;
    const badge = {
      force: ['PAKSA', 'bg-rose-100 text-rose-800', 'bg-rose-100 text-rose-600'], approved: ['DISETUJUI', 'bg-emerald-100 text-emerald-800', 'bg-emerald-100 text-emerald-600'],
      grace: ['KOREKSI CEPAT', 'bg-sky-100 text-sky-800', 'bg-sky-100 text-sky-600'], proposal: ['USULAN', 'bg-amber-100 text-amber-900', 'bg-amber-100 text-amber-600'],
      vote: ['SUARA', 'bg-slate-100 text-slate-700', 'bg-slate-100 text-slate-500'], admin: ['ADMIN', 'bg-violet-100 text-violet-800', 'bg-violet-100 text-violet-600']
    };
    const iconFor = a => {
      const t = String(a.action || '');
      if (a.mode === 'force') return '⚡';
      if (/delete|remove|hapus/.test(t)) return '🗑️';
      if (/pin/.test(t)) return '🔑';
      if (/restore|import|load|backup/.test(t)) return '🗂️';
      if (/finalize|season|reopen/.test(t)) return '🏁';
      if (/setting|sync/.test(t)) return '⚙️';
      if (/vote|approve|reject|proposal|propose/.test(t)) return '🗳️';
      if (/add|create|open|start|new/.test(t)) return '➕';
      if (/toggle|rename|update|edit|change/.test(t)) return '✏️';
      return '📝';
    };
    const dayKey = d => d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
    const todayKey = dayKey(new Date()), yestKey = dayKey(new Date(Date.now() - 86400000));
    const dayLabel = d => { const k = dayKey(d); return k === todayKey ? 'Hari ini' : k === yestKey ? 'Kemarin' : d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
    let lastDay = '';
    const rows = (this.state.audit_log || []).map(a => {
      const b = badge[a.mode];
      const undo = this.undoDescriptor(a);
      const d = new Date(a.at);
      const day = dayLabel(d);
      const head = day !== lastDay ? `<div class="${lastDay ? 'pt-4' : 'pt-1'} pb-2 text-[11px] font-black uppercase tracking-wider text-amber-800/80">${this.esc(day)}</div>` : '';
      lastDay = day;
      const time = d.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
      const initial = String(a.actor || '?').trim().substring(0, 1).toUpperCase();
      return `${head}
        <div class="flex gap-3 rounded-2xl border border-amber-100 bg-amber-50/40 p-3 mb-2">
          <div class="shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-lg ${b ? b[2] : 'bg-amber-100 text-amber-700'}" aria-hidden="true">${iconFor(a)}</div>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5 mb-1">
              ${b ? `<span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${b[1]}">${b[0]}</span>` : ''}
              <span class="text-[11px] text-slate-400 font-semibold">${this.esc(time)}</span>
            </div>
            <p class="text-[13px] font-bold text-domino-black leading-snug break-words">${this.esc(a.summary)}</p>
            ${a.reason ? `<p class="mt-1.5 rounded-xl bg-rose-50 border border-rose-100 px-2.5 py-1.5 text-[11px] text-domino-red font-bold break-words">Alasan: ${this.esc(a.reason)}</p>` : ''}
            <div class="mt-2 flex items-center gap-1.5 text-[11px] text-amber-800">
              <span class="w-5 h-5 rounded-full bg-domino-yellow border border-amber-400 text-domino-red text-[9px] font-black flex items-center justify-center">${this.esc(initial)}</span>
              <span class="font-bold">${this.esc(a.actor)}</span>
            </div>
            ${undo ? `<button onclick="app.undoEntry('${a.id}')" class="mt-2.5 w-full sm:w-auto px-3.5 py-2 bg-white hover:bg-amber-100 text-amber-950 border border-amber-200 rounded-xl text-[11px] font-black">↩️ Kembalikan</button>` : ''}
          </div>
        </div>`;
    }).join('');
    c.innerHTML = `
      <div class="mb-5">
        <h3 class="text-xl font-black text-domino-black tracking-tight">Riwayat Perubahan</h3>
        <p class="text-xs text-amber-800 mt-1">Semua penambahan, usulan, persetujuan, dan perubahan paksa tercatat di sini dan terlihat oleh semua orang (100 terbaru).</p>
      </div>
      <div class="bg-white rounded-[26px] p-3.5 sm:p-5 shadow-card border border-domino-border">
        ${rows || '<p class="text-xs text-amber-800 py-6 text-center">Belum ada riwayat.</p>'}
      </div>`;
  }

  getCalculations() {
    const seasonId = this.state.current_season_id;
    const season = this.state.seasons.find(s => s.season_id === seasonId) || this.state.seasons[0];
    const seasonMatches = this.state.matches.filter(m => m.season_id === seasonId);
    
    const statsResult = calculateSeasonStats(
      seasonId,
      this.state.players,
      this.state.matches,
      this.state.loss_events,
      this.state.special_events,
      this.state.settings
    );

    const consistencyList = calculateConsistency(
      statsResult.playerStats,
      seasonMatches,
      this.state.loss_events,
      this.state.special_events,
      this.state.settings
    );

    const awards = calculateSeasonAwards(
      statsResult.playerStats,
      consistencyList,
      this.state.settings
    );

    return {
      season,
      seasonMatches,
      stats: statsResult.playerStats,
      totalSeasonMatches: statsResult.totalSeasonMatches,
      consistencyList,
      awards
    };
  }

  setupEventListeners() {
    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tab = e.currentTarget.getAttribute('data-tab');
        this.switchTab(tab);
        this.closeSidebarOnMobile();
      });
    });

    const seasonSelect = document.getElementById('season-selector');
    if (seasonSelect) {
      seasonSelect.addEventListener('change', (e) => {
        this.selectSeason(e.target.value);
        this.render();
      });
    }

    // Pop-up (formulir, konfirmasi, dll) hanya ditutup oleh tombolnya sendiri (X, Batal, Tutup, Simpan).
    // Mengetuk/mengklik di luar kotak TIDAK menutupnya, supaya isian yang belum disimpan tidak hilang.
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-modal]')) {
        this.closeModal();
      } else if (e.target.classList.contains('modal-backdrop')) {
        this.nudgeModal(e.target);
      }
    });

    // Peringatan bila halaman akan ditutup/dimuat ulang (mis. tarik-untuk-segarkan di HP) saat ada formulir yang terbuka
    window.addEventListener('beforeunload', (e) => {
      const modalHost = document.getElementById('modal-host');
      if (modalHost && typeof modalHost.querySelector === 'function' && modalHost.querySelector('form')) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // Menu samping: tombol panah di menu, tombol ☰ di header, Esc, dan penyesuaian saat layar berubah ukuran
    const arrow = document.getElementById('btn-toggle-menu');
    if (arrow) arrow.addEventListener('click', () => this.toggleSidebar());
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeSidebar(); });
    window.addEventListener('resize', () => { if (!this.isMobileLayout()) this.closeSidebar(); this.setMenuAria(); });
    this.restoreSidebarState();
  }

  // ---------- Menu samping (laci geser di HP, bisa disembunyikan di layar lebar) ----------
  isMobileLayout() {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023px)').matches;
  }

  setMenuAria() {
    const b = document.body;
    if (!b || !b.classList) return;
    const open = this.isMobileLayout() ? b.classList.contains('menu-open') : !b.classList.contains('menu-collapsed');
    ['btn-open-menu', 'btn-toggle-menu'].forEach(id => {
      const el = document.getElementById(id);
      if (el && el.setAttribute) el.setAttribute('aria-expanded', String(open));
    });
  }

  toggleSidebar() {
    const b = document.body;
    if (!b || !b.classList) return;
    if (this.isMobileLayout()) {
      b.classList.toggle('menu-open');
    } else {
      const collapsed = b.classList.toggle('menu-collapsed');
      try { localStorage.setItem('domino_menu_collapsed', collapsed ? '1' : '0'); } catch (e) { /* abaikan */ }
    }
    this.setMenuAria();
  }

  closeSidebar() {
    const b = document.body;
    if (!b || !b.classList) return;
    b.classList.remove('menu-open');
    this.setMenuAria();
  }

  closeSidebarOnMobile() {
    if (this.isMobileLayout()) this.closeSidebar();
  }

  restoreSidebarState() {
    const b = document.body;
    if (!b || !b.classList) return;
    try {
      if (!this.isMobileLayout() && localStorage.getItem('domino_menu_collapsed') === '1') b.classList.add('menu-collapsed');
    } catch (e) { /* abaikan */ }
    this.setMenuAria();
  }

  switchTab(tabName) {
    this._piDraft = null; // draf pengaturan PI yang belum disimpan tidak dibawa pindah tab
    this.state.current_tab = tabName;
    document.querySelectorAll('[data-tab]').forEach(el => {
      if (el.getAttribute('data-tab') === tabName) {
        el.className = 'nav-item w-full flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-bold transition bg-domino-black text-white shadow-darkPill';
      } else {
        el.className = 'nav-item w-full flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-bold text-slate-600 hover:bg-amber-50 hover:text-amber-900 transition';
      }
    });

    const views = ['dashboard', 'input-game', 'players', 'stats', 'h2h', 'awards', 'archive', 'history', 'settings'];
    views.forEach(v => {
      const container = document.getElementById(`view-${v}`);
      if (container) {
        if (v === tabName) {
          container.classList.remove('hidden');
        } else {
          container.classList.add('hidden');
        }
      }
    });

    const titles = {
      'dashboard': { title: 'Dashboard', subtitle: 'Ringkasan & Statistik Performa Domino' },
      'input-game': { title: 'Sesi & Input Skor', subtitle: 'Kelola sesi nongkrong & catat skor pertandingan meja' },
      'players': { title: 'Master Data Pemain', subtitle: 'Kelola 10 Anggota & Tambah Pemain Baru' },
      'stats': { title: 'Statistik & Rasio', subtitle: 'Komparasi Akumulatif vs Rasio per 100 Game' },
      'h2h': { title: 'Head to Head', subtitle: 'Duel Dua Pemain Khusus Game Bersama' },
      'awards': { title: '8 Penghargaan Season', subtitle: 'Kalkulasi Otomatis & Cetak Piagam Resmi' },
      'archive': { title: 'Arsip & Finalisasi', subtitle: 'Riwayat Juara Season & Snapshot Terkunci' },
      'history': { title: 'Riwayat Perubahan', subtitle: 'Siapa mengubah apa, kapan, dan atas persetujuan siapa' },
      'settings': { title: 'Pengaturan & Sync', subtitle: 'Sinkronisasi Google Sheets & Ambang Batas' }
    };

    const t = titles[tabName] || { title: 'Dashboard', subtitle: '' };
    const titleEl = document.getElementById('top-view-title');
    const subEl = document.getElementById('top-view-subtitle');
    if (titleEl) titleEl.innerText = t.title;
    if (subEl) subEl.innerText = t.subtitle;

    this.renderCurrentView();
  }

  render() {
    if (this.state.rev === null) { this.renderOffline(); return; }
    this.renderHeader();
    this.renderCurrentView();
  }

  renderHeader() {
    const seasonSelect = document.getElementById('season-selector');
    if (seasonSelect) {
      seasonSelect.innerHTML = this.state.seasons.map(s => `
        <option value="${s.season_id}" ${s.season_id === this.state.current_season_id ? 'selected' : ''}>
          ${s.season_name} (${s.status === 'active' ? 'Aktif' : 'Arsip'})
        </option>
      `).join('');
    }

    const demoBadge = document.getElementById('demo-mode-badge');
    if (demoBadge) {
      if (this.state.is_demo) {
        demoBadge.classList.remove('hidden');
      } else {
        demoBadge.classList.add('hidden');
      }
    }

    const syncBadge = document.getElementById('sidebar-sync-badge');
    if (syncBadge) {
      if (this.state.settings.sheets_webhook_set) {
        syncBadge.innerHTML = '<span class="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block animate-pulse" title="Google Sheets Terhubung"></span>';
      } else {
        syncBadge.innerHTML = '<span class="w-2.5 h-2.5 rounded-full bg-domino-red inline-block" title="Google Sheets Belum Terhubung"></span>';
      }
    }
  }

  renderCurrentView() {
    if (this.state.rev === null) { this.renderOffline(); return; }
    switch (this.state.current_tab) {
      case 'dashboard':
        this.renderDashboard();
        break;
      case 'input-game':
        this.renderInputGame();
        break;
      case 'players':
        this.renderPlayers();
        break;
      case 'stats':
        this.renderStats();
        break;
      case 'h2h':
        this.renderHeadToHead();
        break;
      case 'awards':
        this.renderAwards();
        break;
      case 'history':
        this.renderHistory();
        break;
      case 'archive':
        this.renderArchive();
        break;
      case 'settings':
        this.renderSettings();
        break;
    }
  }

  // ==========================================
  // VIEW 01: DASHBOARD (DOMINO ACBC THEME)
  // ==========================================
  renderDashboard() {
    const calc = this.getCalculations();
    const container = document.getElementById('view-dashboard');
    if (!container) return;

    const totalGames = calc.totalSeasonMatches;
    const sid = this.state.current_season_id;
    const settings = this.state.settings || {};
    const minG = settings.min_games_champion || 10;

    // ---- Kartu Aktivitas: jumlah batang mengikuti data (per tempat nongkrong) ----
    const seasonSessions = this.state.sessions.filter(x => x.season_id === sid);
    const act = groupActivityByLocation(seasonSessions, this.state.matches, 7);
    const maxBarGames = Math.max(1, ...act.bars.map(b => b.games));

    // ---- Kartu Dominasi Klasemen: murni dari data, tanpa angka contoh ----
    const eligibleList = calc.stats.filter(p => p.eligible_champion);
    let dom;
    if (totalGames === 0) dom = { kind: 'empty', leader: null };
    else if (eligibleList.length === 0) dom = { kind: 'progress', leader: null, top: [...calc.stats].sort((a, b) => b.total_matches - a.total_matches)[0] };
    else if (eligibleList.length === 1) dom = { kind: 'single', leader: eligibleList[0] };
    else dom = { kind: 'ranked', leader: eligibleList[0] };
    const leader = dom.leader;
    const trend = dom.kind === 'ranked'
      ? leaderTrend(sid, leader.player_id, this.state.players, this.state.sessions, this.state.matches, this.state.loss_events, this.state.special_events, settings, 7)
      : [];
    const plotted = trend.filter(pt => pt.pi !== null);
    const domPi = dom.kind === 'ranked' ? `${leader.performance_index.toFixed(1)}%` : '—';
    const domName = dom.kind === 'empty' ? 'Belum ada pemimpin' : dom.kind === 'progress' ? dom.top.display_name : leader.display_name;
    const domSub = dom.kind === 'empty' ? 'Belum ada game di season ini'
      : dom.kind === 'progress' ? `Terbanyak main: baru ${dom.top.total_matches} dari ${minG} game (syarat juara)`
      : dom.kind === 'single' ? 'Satu-satunya yang memenuhi syarat, belum ada pembanding'
      : 'Memegang skor tertinggi';
    const piOn = piFlags(settings);
    // Komponen yang ditampilkan mengikuti pengaturan; Loss Rate ditampilkan apa adanya (makin kecil makin baik)
    const domComps = [
      piOn.s100 && { label: 'Ratus Rate', tx: 'text-domino-red', bar: 'bg-domino-red', key: 's100_rate' },
      piOn.s1000 && { label: 'Ribu Rate', tx: 'text-domino-blue', bar: 'bg-domino-blue', key: 's1000_rate' },
      piOn.dom && { label: 'Dom Rate', tx: 'text-emerald-600', bar: 'bg-emerald-500', key: 'dom_rate' },
      piOn.loss && { label: 'Loss Rate', tx: 'text-amber-600', bar: 'bg-amber-500', key: 'loss_rate' }
    ].filter(Boolean);
    const domPct = v => (leader ? `${Math.round(v)}%` : '—');
    const domW = v => (leader ? Math.max(0, Math.min(100, v)) : 0);
    let domChart = '';
    let domAxis = '';
    if (plotted.length >= 2) {
      const W = 300, H = 80, PAD = 8, n = trend.length;
      const xAt = i => (n === 1 ? W / 2 : (i * W) / (n - 1));
      const yAt = v => H - PAD - (Math.max(0, Math.min(100, v)) / 100) * (H - 2 * PAD);
      const pts = trend.map((pt, i) => (pt.pi === null ? null : [xAt(i), yAt(pt.pi)])).filter(Boolean);
      const line = pts.map((q, i) => `${i ? 'L' : 'M'} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ');
      const area = `${line} L ${pts[pts.length - 1][0].toFixed(1)} ${H} L ${pts[0][0].toFixed(1)} ${H} Z`;
      const lastPct = Math.min(88, Math.max(12, (pts[pts.length - 1][0] / W) * 100));
      domChart = `
            <div class="relative mt-4 h-24">
              <div class="absolute -top-2 transform -translate-x-1/2 z-10" style="left: ${lastPct.toFixed(1)}%">
                <span class="px-2.5 py-1 rounded-xl bg-domino-red text-white text-[11px] font-black shadow-pill flex items-center gap-1.5">
                  <span class="w-2 h-2 rounded-full bg-domino-yellow"></span>
                  <span>PI: ${leader.performance_index}</span>
                </span>
                <div class="w-2 h-2 bg-amber-400 rounded-full border-2 border-white mx-auto mt-0.5 shadow-sm"></div>
              </div>
              <svg viewBox="0 0 ${W} ${H}" class="w-full h-full overflow-visible" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="dominoWaveGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#FACC15" stop-opacity="0.45"/>
                    <stop offset="100%" stop-color="#FACC15" stop-opacity="0.0"/>
                  </linearGradient>
                </defs>
                <path d="${area}" fill="url(#dominoWaveGradient)"></path>
                <path d="${line}" fill="none" stroke="#EAB308" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path>
              </svg>
            </div>`;
      domAxis = `
          <div class="flex justify-between text-[11px] font-black text-amber-900/60 pt-2 border-t border-amber-100">
            ${trend.map(pt => `<span title="${this.attr(pt.label)}">${pt.date ? `${pt.date.slice(8, 10)}/${pt.date.slice(5, 7)}` : '·'}</span>`).join('')}
          </div>`;
    } else {
      const msg = dom.kind === 'empty' ? 'Grafik muncul setelah ada game'
        : dom.kind === 'progress' ? `Grafik muncul setelah ada pemain yang memenuhi syarat (min. ${minG} game)`
        : dom.kind === 'single' ? 'Grafik muncul setelah ada pembanding (min. 2 pemain memenuhi syarat)'
        : 'Grafik tren muncul setelah beberapa sesi';
      domChart = `
            <div class="relative mt-4 h-24 flex items-center justify-center rounded-2xl border border-dashed border-amber-200 bg-amber-50/40">
              <p class="text-[11px] font-bold text-amber-800/70 text-center px-4">${msg}</p>
            </div>`;
    }

    // ---- Kartu Rasio: rata-rata pemain yang sudah bermain (— bila belum ada game) ----
    const played = calc.stats.filter(pl => pl.total_matches > 0);
    const avgOf = k => (played.length ? played.reduce((a, pl) => a + pl[k], 0) / played.length : null);
    const ringVal = v => (v === null ? 0 : Math.max(0, Math.min(100, v)));
    const ringLabel = v => (v === null ? '—' : `${Math.round(v)}%`);
    const ringComps = [
      piOn.s100 && { label: 'Ratus Rate', tx: 'text-domino-red', ring: 'text-domino-red', key: 's100_rate' },
      piOn.s1000 && { label: 'Ribu Rate', tx: 'text-domino-blue', ring: 'text-domino-blue', key: 's1000_rate' },
      piOn.dom && { label: 'Dom Rate', tx: 'text-emerald-600', ring: 'text-emerald-500', key: 'dom_rate' },
      piOn.loss && { label: 'Loss Rate', tx: 'text-amber-700', ring: 'text-amber-500', key: 'loss_rate' }
    ].filter(Boolean).map(c => { const v = avgOf(c.key); return { ...c, dash: ringVal(v).toFixed(0), text: ringLabel(v) }; });

    // Sesi terakhir yang punya pertandingan (terbaru menurut tanggal, lalu nomor sesi)
    const lastSession = this.state.sessions.filter(x => x.season_id === this.state.current_season_id)
      .sort((a, b) => String(b.session_date || '').localeCompare(String(a.session_date || '')) || String(b.session_id).localeCompare(String(a.session_id), 'id', { numeric: true }))
      .find(x => this.state.matches.some(m => m.session_id === x.session_id)) || null;
    const lastSessionMatchIds = new Set(lastSession ? this.state.matches.filter(m => m.session_id === lastSession.session_id).map(m => m.match_id) : []);
    const lastSessionMatchCount = lastSessionMatchIds.size;
    const lastRecap = this.sessionRatusRibuRecap(lastSessionMatchIds);

    // Ucapan menurut waktu saat dashboard dibuka (jam di perangkat pemain)
    const now = new Date();
    const greet = this.greetingFor(now);
    const meName = this.state.me && this.state.me.name ? String(this.state.me.name).trim() : '';
    const dateLine = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    container.innerHTML = `
      <div id="dashboard-greeting" class="mb-4 sm:mb-5 flex items-center gap-3">
        <span class="text-3xl sm:text-4xl leading-none shrink-0" aria-hidden="true">${greet.icon}</span>
        <div class="min-w-0">
          <h3 class="text-xl sm:text-2xl font-black text-domino-black tracking-tight leading-tight break-words">Selamat ${greet.word}${meName ? ', ' + this.esc(meName) : ''}</h3>
          <p class="text-xs text-amber-800 font-medium mt-0.5">${this.esc(dateLine)}</p>
        </div>
      </div>

      <!-- Urutan: MVP, Aktivitas, Dominasi, Rekap Sesi Terakhir, Rasio & Efisiensi, Musim Aktif -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">

        <!-- MVP HARI TERAKHIR BERMAIN -->
        <div class="lg:col-span-5 grid">
          ${this.mvpCardHtml()}
        </div>

        <!-- CARD 1: AKTIVITAS (batang per tempat nongkrong; jumlahnya mengikuti data) -->
        <div class="lg:col-span-7 bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border flex flex-col justify-between">
          <div class="flex items-center justify-between mb-6">
            <div>
              <h3 class="font-black text-lg text-domino-black tracking-tight">${act.mode === 'location' ? 'Aktivitas Tempat Nongkrong' : 'Aktivitas Sesi Nongkrong'}</h3>
              <p class="text-xs text-amber-800/80 mt-0.5">${act.mode === 'location' ? 'Jumlah game per lokasi nongkrong' : 'Jumlah game per sesi duduk. Isi lokasi pada sesi agar dikelompokkan per tempat'}</p>
            </div>
            <div class="flex items-baseline gap-1 bg-amber-50 px-3 py-1 rounded-xl border border-amber-200">
              <span class="text-xl font-black text-domino-red">${totalGames}</span>
              <span class="text-xs font-black text-amber-900">Total Game</span>
            </div>
          </div>

          ${act.bars.length === 0 ? `
          <div class="h-44 flex items-center justify-center rounded-2xl border border-dashed border-amber-200 bg-amber-50/40">
            <p class="text-xs font-bold text-amber-800/70">Belum ada sesi di season ini</p>
          </div>` : `
          <div style="display: grid; grid-template-columns: repeat(${act.bars.length}, minmax(0, 1fr));" class="gap-2.5 sm:gap-3 items-end h-44 pt-4 pb-2">
            ${act.bars.map(b => {
              const fillPct = b.games > 0 ? Math.max(18, Math.round((b.games / maxBarGames) * 100)) : 0;
              const barW = act.bars.length <= 3 ? 64 : 40;
              return `
                <div class="flex flex-col items-center h-full justify-end group min-w-0" title="${this.attr(b.label)}: ${b.games} game dalam ${b.sessions} sesi">
                  <span class="text-[10px] font-black ${b.active ? 'text-domino-red' : 'text-amber-800'} mb-1.5">${b.games} gm</span>
                  <div style="max-width: ${barW}px" class="w-full h-32 bg-domino-yellowLight rounded-2xl p-1 flex flex-col justify-end border border-amber-200/80 transition-all group-hover:bg-amber-100">
                    <div style="height: ${fillPct}%" class="w-full ${b.active ? 'bg-gradient-to-t from-domino-red to-rose-500 shadow-pill' : 'bg-domino-yellowDark'} rounded-xl transition-all duration-500 flex items-start justify-center pt-1.5 min-h-[6px]">
                      ${b.games > 0 ? `<span class="w-1.5 h-1.5 ${b.active ? 'bg-white' : 'bg-domino-red'} rounded-full"></span>` : ''}
                    </div>
                  </div>
                  <span class="text-xs font-black ${b.active ? 'text-domino-red' : 'text-slate-600'} mt-2 w-full text-center truncate">${this.esc(b.label)}</span>
                </div>`;
            }).join('')}
          </div>
          ${act.total > act.bars.length ? `<p class="text-[10px] text-amber-800/70 mt-1">Menampilkan ${act.bars.length} dari ${act.total} yang terbaru</p>` : ''}`}
        </div>

        <!-- CARD 2: DOMINASI KLASEMEN (murni dari data) -->
        <div class="lg:col-span-7 bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border flex flex-col justify-between">
          <div>
            <span class="text-[10px] font-black text-amber-800 uppercase tracking-widest block">Dominasi Klasemen</span>
            <div class="mt-2 flex items-center gap-2.5 min-w-0">
              ${dom.kind === 'ranked' || dom.kind === 'single' ? '<span class="text-3xl leading-none shrink-0" aria-hidden="true">👑</span>' : ''}
              <h3 id="dom-leader-name" class="min-w-0 break-words text-3xl sm:text-4xl font-black text-domino-black leading-none tracking-tight">${this.esc(domName)}</h3>
            </div>
            <div class="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span class="text-2xl font-black text-domino-red leading-none">${domPi}</span>
              ${dom.kind === 'ranked' ? '<span class="text-xs font-black text-domino-red px-2 py-0.5 bg-rose-50 rounded-full border border-rose-200">#1 Top</span>' : ''}
              <span class="text-xs text-slate-500 font-medium">${domSub}</span>
            </div>
            <div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5">
              ${domComps.map(c => `
                <div>
                  <div class="flex justify-between text-[11px] font-black text-slate-600 mb-1">
                    <span>${c.label}</span>
                    <span class="${c.tx} font-black">${leader ? domPct(leader[c.key]) : '—'}</span>
                  </div>
                  <div class="w-full h-1.5 bg-amber-100 rounded-full overflow-hidden">
                    <div style="width: ${leader ? domW(leader[c.key]) : 0}%" class="h-full ${c.bar} rounded-full"></div>
                  </div>
                </div>`).join('')}
            </div>
${domChart}
          </div>
${domAxis}
        </div>

        <!-- CARD 3: REKAP SESI PERTANDINGAN TERAKHIR (jumlah Ratus dan Ribu per pemain; tanpa kalah) -->
        <div class="lg:col-span-5 bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border flex flex-col">
          <div class="mb-4">
            <h3 class="text-lg font-black text-domino-black tracking-tight">Rekap Sesi Pertandingan Terakhir</h3>
            ${lastSession ? `
              <p class="mt-1.5 text-sm font-black text-domino-black break-words">${this.esc(lastSession.session_label || lastSession.session_id)}</p>
              <div class="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <span class="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-black px-2.5 py-1 rounded-full ${lastSession.status === 'active' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-slate-100 text-slate-500 border border-slate-200'}">${lastSession.status === 'active' ? '<span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true"></span>AKTIF' : 'DITUTUP'}</span>
                <span class="text-xs text-amber-800/80 font-medium">${this.esc(lastSession.session_date)}${lastSession.location ? ' · 📍 ' + this.esc(lastSession.location) : ''} · ${lastSessionMatchCount} game</span>
              </div>` : '<p class="text-xs text-amber-800 mt-1">Belum ada sesi dengan pertandingan.</p>'}
          </div>

          <div class="space-y-4">
            <div>
              <p class="text-[11px] font-black text-amber-800 uppercase tracking-wider mb-2">Ratus</p>
              <div class="flex flex-wrap gap-2">${lastRecap.ratus.length ? lastRecap.ratus.join('') : '<span class="text-xs text-amber-800 italic">Belum ada Ratus di sesi ini.</span>'}</div>
            </div>
            <div>
              <p class="text-[11px] font-black text-domino-blue uppercase tracking-wider mb-2">Ribu</p>
              <div class="flex flex-wrap gap-2">${lastRecap.ribu.length ? lastRecap.ribu.join('') : '<span class="text-xs text-amber-800 italic">Belum ada Ribu di sesi ini.</span>'}</div>
            </div>
          </div>

          <div class="mt-auto pt-4">
            <div class="pt-3 border-t border-amber-100 flex items-center justify-between text-xs text-amber-800">
              <span>${totalGames} pertandingan musim ini</span>
              <button onclick="app.switchTab('input-game')" class="text-domino-red hover:text-red-800 font-black flex items-center gap-1">Lihat Semua Sesi &rarr;</button>
            </div>
          </div>
        </div>

        <div class="lg:col-span-7 grid">
          <!-- CARD 4: PROGRESS CIRCULAR DONUTS (Domino Red, ACBC Blue, Domino Gold) -->
        <div class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border">
          <div class="flex items-center justify-between mb-5">
            <h3 class="font-black text-base text-domino-black tracking-tight">Rasio & Efisiensi Musim</h3>
            <span class="text-amber-800 font-black text-sm tracking-widest cursor-pointer">•••</span>
          </div>

          <!-- Cincin rasio: hanya komponen yang aktif di Pengaturan -->
          <div class="grid gap-2 text-center" style="grid-template-columns: repeat(${ringComps.length}, minmax(0, 1fr))">
            ${ringComps.map(c => `
            <div class="flex flex-col items-center">
              <div class="relative w-16 h-16 flex items-center justify-center">
                <svg class="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path class="text-amber-100" stroke-width="3.5" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                  <path class="${c.ring}" stroke-width="3.5" stroke-dasharray="${c.dash}, 100" stroke-linecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                </svg>
                <span class="absolute font-black text-xs text-domino-black">${c.text}</span>
              </div>
              <span class="text-[11px] font-black ${c.tx} mt-2">${c.label}</span>
            </div>`).join('')}
          </div>
        </div>
        </div>

        <div class="lg:col-span-5 grid">
            <!-- CARD 5: DARK CARD (Charcoal Black ala Kartu Domino) -->
            <div class="bg-domino-black text-white rounded-[24px] p-4 sm:p-5 shadow-lg flex flex-col justify-between relative overflow-hidden border border-stone-800">
              <div class="flex items-center justify-between mb-3">
                <span class="text-xs font-bold text-amber-400">Musim Aktif</span>
                <!-- Mini Bar Sparkline in Yellow & Red -->
                <div class="flex items-end gap-1 h-6">
                  <div class="w-1.5 h-3 bg-domino-yellow rounded-full"></div>
                  <div class="w-1.5 h-5 bg-domino-red rounded-full"></div>
                  <div class="w-1.5 h-4 bg-domino-blue rounded-full"></div>
                  <div class="w-1.5 h-6 bg-domino-yellow rounded-full"></div>
                </div>
              </div>

              <div class="space-y-3">
                <div>
                  <h4 class="text-2xl font-black text-white leading-none">${totalGames}+</h4>
                  <span class="text-[11px] text-amber-200/70 font-semibold">Pertandingan Resmi</span>
                </div>
                <div>
                  <h4 class="text-xl font-black text-white leading-none">${this.state.players.length}</h4>
                  <span class="text-[11px] text-amber-200/70 font-semibold">Anggota Terdaftar</span>
                </div>
              </div>

              <div class="mt-4 pt-2 border-t border-stone-800 flex items-center justify-between text-[10px] text-amber-300">
                <span>Domino League</span>
                <span class="text-domino-yellow font-bold">100% Valid</span>
              </div>
            </div>
        </div>

      </div>
    `;
  }

  // ==========================================
  // VIEW: INPUT SKOR & SESI NONGKRONG (TERPADU)
  // Alur: Tambah Sesi Dulu -> Lalu Input Skor di Sesi Tersebut
  // ==========================================
  handleQuickInputSkor() {
    if (this.guardLocked()) return;
    const seasonId = this.state.current_season_id;
    const seasonSessions = this.state.sessions.filter(s => s.season_id === seasonId);
    const activeSession = seasonSessions.find(s => s.status === 'active');

    if (activeSession) {
      this.openInputMatchModal(activeSession.session_id);
    } else {
      this.switchTab('input-game');
      if (seasonSessions.length === 0) {
        this.openNewSessionModal();
      } else {
        this.notify('Belum ada sesi nongkrong yang sedang aktif. Silakan buat sesi baru atau buka kembali sesi sebelumnya untuk memasukkan skor!');
      }
    }
  }

  renderInputGame() {
    const container = document.getElementById('view-input-game');
    if (!container) return;
    const locked = this.isSeasonLocked();

    const seasonId = this.state.current_season_id;
    // Sesi terbaru di atas: menurut tanggal sesi, lalu nomor sesi (yang dibuat belakangan lebih dulu)
    const seasonSessions = this.state.sessions.filter(s => s.season_id === seasonId)
      .sort((a, b) => String(b.session_date || '').localeCompare(String(a.session_date || '')) || String(b.session_id).localeCompare(String(a.session_id), 'id', { numeric: true }));

    container.innerHTML = `
      <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 class="text-xl font-black text-domino-black tracking-tight">Sesi Nongkrong & Input Skor</h3>
          <p class="text-xs text-amber-800 font-medium mt-0.5">
            Buat sesi nongkrong terlebih dahulu saat mulai kumpul, lalu klik tombol "+ Input Skor Game" pada sesi yang aktif.
          </p>
          ${locked ? '<p class="text-xs font-black text-domino-red mt-1.5">🔒 Season ini sudah difinalisasi dan terkunci. Mulai season baru di menu Arsip & Finalisasi untuk lanjut mencatat game.</p>' : ''}
        </div>
        ${locked ? '' : `<button onclick="app.openNewSessionModal()" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white font-black text-xs rounded-2xl shadow-pill transition flex items-center gap-1.5 active:scale-95">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>
          <span>+ Buat Sesi Nongkrong Baru</span>
        </button>`}
      </div>

      ${this.pendingProposalsHtml()}

      ${seasonSessions.length === 0 ? `
        <!-- Empty State: Wajib Tambah Sesi Terlebih Dahulu -->
        <div class="bg-white rounded-[26px] p-10 text-center shadow-card border border-domino-border max-w-lg mx-auto my-6">
          <div class="w-16 h-16 rounded-full bg-amber-100 text-domino-red flex items-center justify-center text-3xl mx-auto mb-4 border border-amber-300">
            📅
          </div>
          <h4 class="text-lg font-black text-domino-black">Belum Ada Sesi Nongkrong</h4>
          <p class="text-xs text-amber-900/80 mt-1 mb-6 leading-relaxed">
            Untuk mulai memasukkan skor pertandingan, Anda harus membuat sesi nongkrong terlebih dahulu (misal: "Nongkrong Warkop Sabar Malam Ini").
          </p>
          <button onclick="app.openNewSessionModal()" class="px-6 py-3 bg-domino-red hover:bg-domino-redHover text-white font-black text-xs rounded-2xl shadow-pill transition">
            + Buat Sesi Nongkrong Pertama
          </button>
        </div>
      ` : `
        <!-- List Sesi Nongkrong dengan Tombol Input Skor Terintegrasi -->
        <div class="space-y-5">
          ${seasonSessions.map(session => {
            const sMatches = this.state.matches.filter(m => m.session_id === session.session_id);
            const sMatchIds = new Set(sMatches.map(m => m.match_id));
            
            // Rekap total kalah pemain di sesi ini
            // Rekap Ratus dan Ribu per pemain pada sesi ini
            const recapRR = this.sessionRatusRibuRecap(sMatchIds);
            const sessionRecap = [...recapRR.ratus, ...recapRR.ribu];

            // Rekap Dom (menang) per pemain pada sesi ini
            const sessionPlayerDom = {};
            this.state.special_events.forEach(se => {
              if (se.event_type === 'DOM' && sMatchIds.has(se.match_id)) {
                sessionPlayerDom[se.player_id] = (sessionPlayerDom[se.player_id] || 0) + (Number(se.quantity) || 0);
              }
            });

            const isActive = session.status === 'active';

            return `
              <div class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border ${isActive ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-domino-border'} transition">
                
                <!-- Sesi Header Bar -->
                <div class="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 pb-4 mb-4">
                  <div class="flex items-start gap-3.5 min-w-0">
                    <span class="shrink-0 px-3 py-1.5 text-xs font-mono font-black rounded-xl ${isActive ? 'bg-domino-yellow text-amber-950 border border-amber-400' : 'bg-slate-100 text-slate-600'}">
                      ${session.session_id}
                    </span>
                    <div class="min-w-0">
                      <h4 class="font-black text-domino-black text-base leading-snug break-words">${this.esc(session.session_label || 'Sesi Tanpa Judul')}</h4>
                      <div class="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        ${isActive
                          ? '<span class="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-black px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300"><span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true"></span>AKTIF</span>'
                          : '<span class="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-black px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 border border-slate-200"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>DITUTUP</span>'}
                        <p class="text-xs text-amber-800/80 font-medium">Tanggal: ${session.session_date}${session.location ? ' · 📍 ' + this.esc(session.location) : ''}</p>
                      </div>
                    </div>
                  </div>

                  <!-- Actions Tombol Input Skor di Sesi Ini -->
                  <div class="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                    ${locked ? '<span class="text-[11px] font-black text-slate-400">🔒 Season terkunci</span>' : isActive ? `
                      <button onclick="app.openInputMatchModal('${session.session_id}')" class="w-full sm:w-auto justify-center px-5 py-3 sm:py-2.5 bg-domino-red hover:bg-domino-redHover text-white font-black text-xs rounded-2xl shadow-pill transition flex items-center gap-2 active:scale-95">
                        <span class="text-sm">⚡</span>
                        <span>+ Input Skor Game di Sesi Ini</span>
                      </button>
                      <button onclick="app.toggleSessionStatus('${session.session_id}')" title="Tutup Sesi jika nongkrong selesai" class="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs rounded-2xl transition">
                        Tutup Sesi
                      </button>
                    ` : `
                      <button onclick="app.toggleSessionStatus('${session.session_id}')" class="px-4 py-2 bg-amber-100 hover:bg-amber-200 text-amber-950 font-black text-xs rounded-2xl border border-amber-300 transition">
                        Buka Kembali Sesi
                      </button>
                    `}
                    ${locked ? '' : `
                      <button onclick="app.openEditSessionModal('${session.session_id}')" title="Ubah nama, tanggal, dan catatan sesi" class="w-9 h-9 rounded-2xl bg-white hover:bg-amber-50 border border-amber-200 text-sm transition">✏️</button>
                      <button onclick="app.deleteSession('${session.session_id}')" title="Hapus sesi" class="w-9 h-9 rounded-2xl bg-white hover:bg-rose-50 border border-amber-200 text-sm transition">🗑️</button>
                    `}
                  </div>
                </div>

                ${session.notes ? `<p class="text-xs text-amber-900/80 italic mb-3.5">Catatan: "${this.esc(session.notes)}"</p>` : ''}

                <!-- Rekap Total Kalah Pemain pada Sesi Ini -->
                <div class="bg-domino-yellowLight p-4 rounded-2xl border border-amber-200/90 mb-4">
                  <div class="flex items-center justify-between mb-2">
                    <p class="text-[11px] font-black text-amber-900 uppercase tracking-wider">
                      Rekap Ratus &amp; Ribu di Sesi Ini:
                    </p>
                    <span class="text-xs font-black text-amber-950">${sMatches.length} Game Dimainkan</span>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    ${sessionRecap.length > 0 ? sessionRecap.join('')
                      : sMatches.length > 0 ? '<span class="text-xs text-amber-800 italic">Belum ada Ratus atau Ribu di sesi ini.</span>'
                      : '<span class="text-xs text-amber-800 italic">Belum ada game yang dicatat di sesi ini. Klik tombol merah di atas untuk input skor!</span>'}
                  </div>
                  ${Object.keys(sessionPlayerDom).length > 0 ? `
                  <p class="text-[11px] font-black text-emerald-800 uppercase tracking-wider mt-3 mb-2">Rekap Dom (Menang) di Sesi Ini:</p>
                  <div class="flex flex-wrap gap-2">
                    ${Object.entries(sessionPlayerDom).sort((a, b) => b[1] - a[1]).map(([pId, count]) => {
                      const p = this.state.players.find(pl => pl.player_id === pId) || { display_name: pId };
                      return `<span class="inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-black bg-white text-emerald-700 border border-emerald-300 shadow-sm"><strong class="mr-1.5 text-domino-black">${this.esc(p.display_name)}:</strong> ${count} Dom</span>`;
                    }).join('')}
                  </div>` : ''}
                </div>

                <!-- Daftar Pertandingan di Sesi Ini -->
                ${sMatches.length > 0 ? `
                  <div class="mt-3">
                    <p class="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2">Game yang Telah Tercatat:</p>
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      ${sMatches.map(m => {
                        const mLoss = this.state.loss_events.filter(le => le.match_id === m.match_id);
                        const mSpecial = this.state.special_events.filter(se => se.match_id === m.match_id);
                        const pNames = m.players.map(pId => {
                          const p = this.state.players.find(pl => pl.player_id === pId);
                          return p ? p.display_name : pId;
                        });

                        return `
                          <div class="bg-white border border-slate-200 p-3 rounded-2xl flex items-center justify-between shadow-sm">
                            <div>
                              <div class="flex items-center gap-1.5">
                                <span class="font-black text-xs text-domino-black font-mono">${m.match_id}</span>
                                <span class="text-[10px] text-slate-400">• ${m.played_at ? m.played_at.split(' ')[1] : ''}</span>
                              </div>
                              <p class="text-[11px] font-bold text-slate-700 truncate max-w-[170px]">${pNames.join(', ')}</p>
                              <p class="text-[10px] text-domino-red font-black mt-0.5">
                                ${mLoss.reduce((a,b)=>a+Number(b.loss_count),0)} kalah
                                ${mSpecial.some(e => e.event_type !== 'DOM') ? `• <span class="text-domino-blue">${mSpecial.filter(e => e.event_type !== 'DOM').reduce((a,b)=>a+Number(b.quantity),0)} Ratus/Ribu</span>` : ''}
                                ${mSpecial.some(e => e.event_type === 'DOM') ? `• <span class="text-emerald-700">${mSpecial.filter(e => e.event_type === 'DOM').reduce((a,b)=>a+Number(b.quantity),0)} Dom</span>` : ''}
                              </p>
                            </div>
                            ${locked ? '' : `<div class="flex items-center">
                              <button onclick="app.openInputMatchModal('${session.session_id}', '${m.match_id}')" title="Edit Game" class="w-9 h-9 sm:w-7 sm:h-7 rounded-xl hover:bg-amber-50 text-slate-400 hover:text-amber-900 flex items-center justify-center transition text-sm sm:text-xs">✏️</button>
                              <button onclick="app.deleteMatch('${m.match_id}')" title="Hapus Game" class="w-9 h-9 sm:w-7 sm:h-7 text-lg sm:text-base rounded-xl hover:bg-rose-50 text-slate-400 hover:text-domino-red flex items-center justify-center transition">&times;</button>
                            </div>`}
                          </div>
                        `;
                      }).join('')}
                    </div>
                  </div>
                ` : ''}

              </div>
            `;
          }).join('')}
        </div>
      `}
    `;
  }

  // ==========================================
  // MODAL FORM INPUT SKOR PERTANDINGAN
  // ==========================================
  openInputMatchModal(sessionId, matchId = null) {
    if (this.guardLocked()) return;
    const session = this.state.sessions.find(s => s.session_id === sessionId);
    const editMatch = matchId ? this.state.matches.find(m => m.match_id === matchId) : null;
    // Saat edit, pemain nonaktif yang ikut game tetap harus muncul di daftar
    const activePlayers = this.state.players.filter(p => p.is_active || (editMatch && editMatch.players.includes(p.player_id)));

    // Kursi: mulai 4, bisa ditambah (maks MAX_SEATS) bila main bergantian
    this._seatOptions = activePlayers;
    this._seatPlayers = editMatch ? [...editMatch.players] : activePlayers.slice(0, MIN_SEATS).map(p => p.player_id);
    while (this._seatPlayers.length < MIN_SEATS) this._seatPlayers.push('');
    this._eventDraft = {};
    if (editMatch) {
      this.state.loss_events.filter(le => le.match_id === editMatch.match_id).forEach(le => {
        this._eventDraft[`loss-${le.player_id}`] = (this._eventDraft[`loss-${le.player_id}`] || 0) + (Number(le.loss_count) || 0);
      });
      this.state.special_events.filter(se => se.match_id === editMatch.match_id).forEach(se => {
        const key = (se.event_type === 'S1000' ? 's1000-' : se.event_type === 'DOM' ? 'dom-' : 's100-') + se.player_id;
        this._eventDraft[key] = (this._eventDraft[key] || 0) + (Number(se.quantity) || 0);
      });
    }

    const modalHtml = `
      <div class="modal-backdrop fixed inset-0 bg-black/60 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
        <div class="bg-white rounded-[28px] max-w-2xl w-full p-4 sm:p-6 sm:p-7 shadow-2xl border border-domino-border my-8">
          
          <!-- Header Modal -->
          <div class="border-b border-amber-100 pb-4 mb-5 flex items-center justify-between">
            <div>
              <div class="flex items-center gap-2">
                <span class="w-7 h-7 rounded-xl bg-domino-red text-white flex items-center justify-center font-black text-xs shadow-sm">⚡</span>
                <h3 class="text-xl font-black text-domino-black tracking-tight">${editMatch ? 'Edit Game ' + editMatch.match_id : 'Input Skor Game'}</h3>
              </div>
              <p class="text-xs text-amber-900 font-bold mt-1">
                Sesi: <span class="text-domino-red">${session ? session.session_id + ' - ' + (session.session_label || 'Sesi') : sessionId}</span> (${session ? session.session_date : ''})
              </p>
            </div>
            <button data-close-modal class="text-slate-400 hover:text-domino-black text-xl font-bold">&times;</button>
          </div>

          <form id="form-add-match" onsubmit="app.handleSaveMatch(event, '${sessionId}', ${editMatch ? `'${editMatch.match_id}'` : 'null'})">
            ${editMatch && !this.isInGrace(editMatch) ? '<div class="mb-4 p-3 rounded-2xl bg-amber-50 border border-amber-300 text-[11px] font-bold text-amber-900">ℹ️ Game ini sudah lewat masa koreksi cepat. Perubahan akan diajukan dan baru berlaku setelah pemain lain di game ini mengesahkan.</div>' : ''}
            <!-- Pemain di meja (4 sampai 8 kursi) -->
            <div class="mb-6" id="match-seats">${this.renderMatchSeats()}</div>

            <!-- Detail Kekalahan & Ratus/Ribu per Pemain -->
            <div class="mb-6">
              <label class="block text-xs font-black text-amber-950 uppercase tracking-wider mb-2">
                Catat Kalah, Dom (Menang), Ratus & Ribu
              </label>
              <div class="space-y-3" id="match-events-container"></div>
            </div>

            <!-- Catatan Game -->
            <div class="mb-6">
              <label class="block text-xs font-black text-amber-950 uppercase tracking-wider mb-1.5">
                Catatan Pertandingan (Opsional)
              </label>
              <input type="text" id="match-notes" value="${editMatch ? this.attr(editMatch.notes) : ''}" placeholder="Contoh: Balak 6 jatuh, Andi Ratus spektakuler" class="w-full bg-amber-50/70 border border-amber-200 rounded-2xl px-4 py-2.5 text-xs text-domino-black font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30">
            </div>

            <!-- Buttons -->
            <div class="pt-4 border-t border-amber-100 flex items-center justify-end gap-3">
              <button type="button" data-close-modal class="px-5 py-2.5 text-xs font-black text-slate-500 hover:text-domino-black transition">
                Batal
              </button>
              <button type="submit" id="btn-submit-match" class="px-6 py-2.5 bg-domino-red hover:bg-domino-redHover text-white font-black text-xs rounded-2xl shadow-pill transition active:scale-95 flex items-center gap-2">
                <span>💾</span> ${editMatch ? (this.isInGrace(editMatch) ? 'Simpan Perubahan' : 'Lanjut: Ajukan Perubahan') : 'Simpan Hasil Game'}
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    this.showModal(modalHtml);
    this.updateMatchEventsUI();
  }

  async deleteMatch(matchId) {
    if (this.guardLocked()) return;
    const m = this.state.matches.find(x => x.match_id === matchId);
    if (!m) return;
    if (this.isInGrace(m)) {
      if (!confirm(`Hapus game ${matchId}? Tindakan ini mengubah statistik.`)) return;
      const res = await this.cmd('delete_match', { match_id: matchId }, { mode: 'direct' });
      if (res.ok) { this.render(); return; }
      if (res.code !== 'NEEDS_APPROVAL') { this.showError(res); return; }
    }
    this.openGameChangeChoice('delete_match', { match_id: matchId }, `Hapus game ${matchId}`, 'Game ini sudah lewat masa koreksi cepat, jadi penghapusan harus disahkan pemain lain di game ini.');
  }

  async toggleSessionStatus(sessionId) {
    if (this.guardLocked()) return;
    const res = await this.cmd('toggle_session', { session_id: sessionId });
    if (!res.ok) { this.showError(res); return; }
    this.render();
  }

  // Nilai kursi dari layar (cadangan: dari state bila elemen belum ada)
  readSeatValues() {
    const n = (this._seatPlayers && this._seatPlayers.length) || MIN_SEATS;
    return Array.from({ length: n }, (_, i) => {
      const v = document.getElementById(`match-player-${i + 1}`)?.value;
      return typeof v === 'string' ? v : ((this._seatPlayers && this._seatPlayers[i]) || '');
    });
  }

  seatsValid(values) {
    return values.length >= MIN_SEATS && values.length <= MAX_SEATS && !values.includes('') && new Set(values).size === values.length;
  }

  renderMatchSeats() {
    const seats = this._seatPlayers || [];
    const options = this._seatOptions || [];
    const valid = this.seatsValid(seats);
    const canAdd = seats.length < Math.min(MAX_SEATS, options.length);
    return `
      <label class="block text-xs font-black text-amber-950 uppercase tracking-wider mb-2">
        Pemain di Meja: ${seats.length} Kursi <span class="text-domino-red">*</span>
      </label>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${seats.map((chosen, i) => {
          const seat = i + 1;
          return `
          <div class="p-3 rounded-2xl bg-domino-yellowLight border border-amber-200">
            <div class="flex items-center justify-between mb-1">
              <span class="text-[11px] font-black text-amber-900 uppercase">Kursi ${seat}</span>
              ${seat > MIN_SEATS
                ? `<button type="button" onclick="app.removeMatchSeat(${i})" aria-label="Hapus kursi ${seat}" class="px-2 h-7 rounded-lg text-[11px] font-black text-domino-red bg-white border border-rose-200 hover:bg-rose-50">✕ Hapus</button>`
                : `<span class="text-[10px] text-amber-700 font-mono font-bold">Seat #${seat}</span>`}
            </div>
            <select id="match-player-${seat}" onchange="app.validateMatchPlayerSelections()" class="match-player-select w-full bg-white border border-amber-300 rounded-xl px-3 py-2 text-xs font-bold text-domino-black focus:outline-none focus:ring-2 focus:ring-domino-yellow">
              <option value="">-- Pilih Pemain --</option>
              ${options.map(p => `
                <option value="${p.player_id}" ${chosen === p.player_id ? 'selected' : ''} ${seats.some((x, j) => j !== i && x === p.player_id) ? 'disabled' : ''}>
                  ${this.esc(p.display_name)} (${p.player_id})
                </option>`).join('')}
            </select>
          </div>`;
        }).join('')}
      </div>
      ${canAdd ? `<button type="button" onclick="app.addMatchSeat()" class="mt-3 w-full sm:w-auto px-4 h-11 sm:h-10 rounded-xl text-xs font-black text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-300 border-dashed">➕ Tambah Kursi (main bergantian)</button>` : ''}
      <p class="text-[11px] text-amber-800 mt-2">Satu game diikuti ${MIN_SEATS} sampai ${MAX_SEATS} pemain berbeda. Kursi tambahan dipakai bila pemain bergantian di meja.</p>
      <p id="player-validation-msg" class="text-xs text-domino-red font-bold mt-2 ${valid ? 'hidden' : ''}">
        ⚠️ Setiap kursi harus diisi pemain yang berbeda!
      </p>`;
  }

  rerenderSeats() {
    const box = document.getElementById('match-seats');
    if (box) box.innerHTML = this.renderMatchSeats();
    const submitBtn = document.getElementById('btn-submit-match');
    if (submitBtn) submitBtn.disabled = !this.seatsValid(this._seatPlayers || []);
    this.updateMatchEventsUI();
  }

  addMatchSeat() {
    const cur = this.readSeatValues();
    const options = this._seatOptions || [];
    if (cur.length >= Math.min(MAX_SEATS, options.length)) return;
    const free = options.find(p => !cur.includes(p.player_id));
    this._seatPlayers = [...cur, free ? free.player_id : ''];
    this.rerenderSeats();
  }

  removeMatchSeat(index) {
    const cur = this.readSeatValues();
    if (cur.length <= MIN_SEATS) return;
    cur.splice(index, 1);
    this._seatPlayers = cur;
    this.rerenderSeats();
  }

  updateMatchEventsUI() {
    const container = document.getElementById('match-events-container');
    if (!container) return;

    // Simpan angka yang sudah diisi supaya tidak hilang saat pemain di kursi diganti
    container.querySelectorAll('input[type="number"]').forEach(inp => {
      this._eventDraft[inp.id] = parseInt(inp.value, 10) || 0;
    });

    const selectedPlayerIds = this.readSeatValues().filter(Boolean);

    if (selectedPlayerIds.length === 0) {
      container.innerHTML = `<p class="text-xs text-amber-800 italic p-3 text-center">Pilih pemain di kursi atas untuk memasukkan hasil.</p>`;
      return;
    }

    // Satu penghitung: label di atas, tombol -/+ besar di kiri-kanan, angka di tengah
    const ctr = (kind, label, tx, box, press) => pId => `
              <div class="min-w-0">
                <label for="${kind}-${pId}" class="block text-[11px] font-black ${tx} mb-1">${label}</label>
                <div class="flex items-stretch rounded-xl border ${box} overflow-hidden">
                  <button type="button" onclick="app.adjustCounter('${kind}-${pId}', -1)" aria-label="Kurangi ${label}" class="w-11 h-11 sm:w-9 sm:h-9 shrink-0 ${press} ${tx} font-black text-lg sm:text-sm">-</button>
                  <input type="number" inputmode="numeric" id="${kind}-${pId}" value="${this._eventDraft[kind + '-' + pId] || 0}" min="0" class="flex-1 min-w-0 w-full h-11 sm:h-9 bg-transparent text-center text-base sm:text-sm font-black ${tx} focus:outline-none">
                  <button type="button" onclick="app.adjustCounter('${kind}-${pId}', 1)" aria-label="Tambah ${label}" class="w-11 h-11 sm:w-9 sm:h-9 shrink-0 ${press} ${tx} font-black text-lg sm:text-sm">+</button>
                </div>
              </div>`;
    container.innerHTML = selectedPlayerIds.map(pId => {
      const player = this.state.players.find(p => p.player_id === pId) || { display_name: pId };
      return `
        <div class="p-3.5 rounded-2xl bg-white border border-amber-200 shadow-sm">
          <div class="flex items-baseline justify-between gap-2 mb-2.5">
            <p class="font-black text-sm text-domino-black truncate">${this.esc(player.display_name)}</p>
            <span class="text-[10px] text-amber-700 font-mono font-bold shrink-0">${pId}</span>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            ${ctr('loss', 'Kalah', 'text-domino-red', 'bg-rose-50 border-rose-200', 'active:bg-rose-200 hover:bg-rose-200')(pId)}
            ${ctr('dom', 'Dom (menang)', 'text-emerald-700', 'bg-emerald-50 border-emerald-300', 'active:bg-emerald-200 hover:bg-emerald-200')(pId)}
            ${ctr('s100', 'Ratus', 'text-amber-800', 'bg-amber-50 border-amber-300', 'active:bg-amber-200 hover:bg-amber-200')(pId)}
            ${ctr('s1000', 'Ribu', 'text-domino-blue', 'bg-sky-50 border-sky-300', 'active:bg-sky-200 hover:bg-sky-200')(pId)}
          </div>
        </div>
      `;
    }).join('');
  }

  adjustCounter(id, delta) {
    const el = document.getElementById(id);
    if (!el) return;
    const current = parseInt(el.value, 10) || 0;
    el.value = Math.max(0, current + delta);
  }

  validateMatchPlayerSelections() {
    this._seatPlayers = this.readSeatValues();
    this.rerenderSeats();
  }

  collectMatchForm(sessionId) {
    const players = this.readSeatValues();
    if (!this.seatsValid(players)) {
      this.notify(`Peringatan: Satu game diikuti ${MIN_SEATS} sampai ${MAX_SEATS} pemain berbeda, dan setiap kursi harus terisi!`);
      return null;
    }
    const n = id => Math.max(0, parseInt(document.getElementById(id)?.value || '0', 10) || 0);
    const losses = {}, ratus = {}, ribu = {}, dom = {};
    players.forEach(p => { losses[p] = n(`loss-${p}`); ratus[p] = n(`s100-${p}`); ribu[p] = n(`s1000-${p}`); dom[p] = n(`dom-${p}`); });
    return {
      session_id: sessionId || document.getElementById('match-session-id')?.value,
      players, notes: document.getElementById('match-notes')?.value || '', losses, ratus, ribu, dom
    };
  }

  async handleSaveMatch(event, targetSessionId, editMatchId = null) {
    event.preventDefault();
    if (this.guardLocked()) return;
    const form = this.collectMatchForm(targetSessionId);
    if (!form) return;

    const btn = document.getElementById('btn-submit-match');
    const label = editMatchId ? '<span>💾</span> Simpan Perubahan' : '<span>💾</span> Simpan Hasil Game';
    const busy = (b) => { if (btn) { btn.disabled = b; btn.innerHTML = b ? 'Menyimpan...' : label; } };

    if (!editMatchId) {
      busy(true);
      const res = await this.cmd('add_match', form);
      if (!res.ok) { busy(false); this.showError(res); return; }
      this.closeModal();
      this.notify(`✅ Game ${res.data.match_id} tersimpan\nDicatat pada sesi ${form.session_id}.`);
      this.render();
      return;
    }

    const m = this.state.matches.find(x => x.match_id === editMatchId);
    if (!m) { this.notify('Game yang akan diedit tidak ditemukan.'); this.closeModal(); return; }
    const payload = { match_id: editMatchId, ...form, session_id: m.session_id };

    if (this.isInGrace(m)) {
      busy(true);
      const res = await this.cmd('edit_match', payload, { mode: 'direct' });
      if (res.ok) { this.closeModal(); this.notify(`✅ Game ${editMatchId} diperbarui\nTercatat di Riwayat.`); this.render(); return; }
      busy(false);
      if (res.code !== 'NEEDS_APPROVAL') { this.showError(res); return; }
    }
    this.openGameChangeChoice('edit_match', payload, `Ubah game ${editMatchId}`, 'Game ini sudah lewat masa koreksi cepat, jadi perubahan harus disahkan pemain lain di game ini.');
  }

  openNewSessionModal() {
    if (this.guardLocked()) return;
    const nextId = this.nextId('SES', this.state.sessions, 'session_id', 3);
    const today = this.state.today || new Date().toISOString().split('T')[0];

    const modalHtml = `
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-4">Buat Sesi Nongkrong Baru</h3>
          <form onsubmit="app.handleCreateSession(event)">
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-900 mb-1">Session ID</label>
              <input type="text" id="new-ses-id" value="Otomatis" readonly class="w-full bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 text-xs text-amber-900 font-mono font-bold">
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Tanggal</label>
              <input type="date" id="new-ses-date" value="${today}" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Nama / Label Sesi</label>
              <input type="text" id="new-ses-label" placeholder="Contoh: Malam Minggu Warkop Sabar" class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs text-domino-black font-semibold">
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Lokasi / Tempat Nongkrong</label>
              <input type="text" id="new-ses-location" list="location-options" maxlength="60" placeholder="Contoh: Warkop Sabar" class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs text-domino-black font-semibold">
              <datalist id="location-options">${this.knownLocations().map(l => `<option value="${this.attr(l)}"></option>`).join('')}</datalist>
              <p class="text-[10px] text-amber-800/70 mt-1">Opsional. Grafik di Dashboard dikelompokkan per lokasi.</p>
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Catatan</label>
              <textarea id="new-ses-notes" rows="2" placeholder="Catatan tambahan..." class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs text-domino-black font-medium"></textarea>
            </div>
            <div class="flex justify-end gap-2 pt-3 border-t border-amber-100">
              <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
              <button type="submit" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Simpan Sesi</button>
            </div>
          </form>
        </div>
      </div>
    `;
    this.showModal(modalHtml);
  }

  openEditSessionModal(sessionId) {
    if (this.guardLocked()) return;
    const s = this.state.sessions.find(x => x.session_id === sessionId);
    if (!s) return;
    this.showModal(`
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-4">Ubah Sesi ${this.esc(s.session_id)}</h3>
          <form onsubmit="app.handleEditSession(event, '${s.session_id}')">
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Tanggal</label>
              <input type="date" id="edit-ses-date" value="${this.attr(s.session_date)}" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Nama / Label Sesi</label>
              <input type="text" id="edit-ses-label" value="${this.attr(s.session_label)}" maxlength="80" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs text-domino-black font-semibold">
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Lokasi / Tempat Nongkrong</label>
              <input type="text" id="edit-ses-location" list="location-options" value="${this.attr(s.location || '')}" maxlength="60" placeholder="Contoh: Warkop Sabar" class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs text-domino-black font-semibold">
              <datalist id="location-options">${this.knownLocations().map(l => `<option value="${this.attr(l)}"></option>`).join('')}</datalist>
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Keterangan / Catatan</label>
              <textarea id="edit-ses-notes" rows="3" maxlength="200" class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs text-domino-black font-medium">${this.esc(s.notes || '')}</textarea>
            </div>
            <div class="flex justify-end gap-2 pt-3 border-t border-amber-100">
              <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
              <button type="submit" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Simpan Perubahan</button>
            </div>
          </form>
        </div>
      </div>`);
  }

  async handleEditSession(e, sessionId) {
    e.preventDefault();
    if (this.guardLocked()) return;
    const label = (document.getElementById('edit-ses-label')?.value || '').trim();
    if (!label) { this.notify('Nama sesi wajib diisi.'); return; }
    const res = await this.cmd('edit_session', {
      session_id: sessionId, label,
      location: (document.getElementById('edit-ses-location')?.value || '').trim(),
      date: document.getElementById('edit-ses-date')?.value,
      notes: document.getElementById('edit-ses-notes')?.value || ''
    });
    if (!res.ok) { this.showError(res); return; }
    this.closeModal();
    this.render();
  }

  async deleteSession(sessionId) {
    if (this.guardLocked()) return;
    const s = this.state.sessions.find(x => x.session_id === sessionId);
    if (!s) return;
    const n = this.state.matches.filter(m => m.session_id === sessionId).length;
    const name = s.session_label || s.session_id;
    if (n === 0) {
      if (!confirm(`Hapus sesi "${name}"? Sesi ini belum memiliki game.`)) return;
      const res = await this.cmd('delete_session', { session_id: sessionId });
      if (!res.ok) { this.showError(res); return; }
      this.render();
      return;
    }
    if (!(this.state.config && this.state.config.force_enabled)) {
      this.notify(`Sesi "${name}" berisi ${n} game, jadi tidak bisa dihapus langsung.\n\nHapus game-nya satu per satu (butuh pengesahan pemain lain), lalu hapus sesinya.`);
      return;
    }
    this._change = {
      command: 'delete_session', payload: { session_id: sessionId }, title: `Hapus sesi ${name}`, desc: '', forceOnly: true,
      intro: `Sesi "${name}" dan SEMUA ${n} game di dalamnya akan dihapus permanen. Server membuat backup otomatis sebelum menghapus.`
    };
    this.openForceModal();
  }

  // Lokasi yang pernah dipakai (untuk saran isian, agar penulisannya seragam)
  knownLocations() {
    const seen = new Map();
    (this.state.sessions || []).forEach(x => {
      const l = String(x.location || '').trim().replace(/\s+/g, ' ');
      if (l && !seen.has(l.toLowerCase())) seen.set(l.toLowerCase(), l);
    });
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }

  async handleCreateSession(e) {
    e.preventDefault();
    if (this.guardLocked()) return;
    const res = await this.cmd('add_session', {
      season_id: this.state.current_season_id,
      date: document.getElementById('new-ses-date')?.value,
      label: (document.getElementById('new-ses-label')?.value || '').trim(),
      location: (document.getElementById('new-ses-location')?.value || '').trim(),
      notes: document.getElementById('new-ses-notes')?.value || ''
    });
    if (!res.ok) { this.showError(res); return; }
    this.closeModal();
    this.render();
  }

  formatDay(d) {
    const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return d;
    return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // Karakter domino: bersorak melompat (MVP ada) atau tertidur (belum ada game)
  mascotSvg(mode) {
    const cheer = mode === 'cheer';
    const ink = '#1c1917';
    const confetti = ['#dc2626', '#facc15', '#2563eb', '#16a34a', '#f97316', '#db2777', '#facc15', '#2563eb']
      .map((c, i) => `<rect class="mvp-conf c${i + 1}" x="${10 + i * 14}" y="0" width="5" height="8" rx="1.5" fill="${c}"/>`).join('');
    const star = (x, y, cls) => `<path class="mvp-star ${cls}" d="M${x} ${y - 7} L${x + 2} ${y - 2} L${x + 7} ${y} L${x + 2} ${y + 2} L${x} ${y + 7} L${x - 2} ${y + 2} L${x - 7} ${y} L${x - 2} ${y - 2} Z" fill="#facc15" stroke="#f59e0b" stroke-width="1"/>`;
    const eyes = cheer
      ? `<path d="M43 52 Q49 43 55 52" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><path d="M65 52 Q71 43 77 52" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`
      : `<path d="M43 51 Q49 57 55 51" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><path d="M65 51 Q71 57 77 51" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
    const mouth = cheer
      ? `<path d="M46 75 Q60 98 74 75 Z" fill="#7f1d1d" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><ellipse cx="60" cy="87" rx="7" ry="3.5" fill="#fb7185"/>`
      : `<path d="M52 78 Q60 84 68 78" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`;
    const hand = (x, y) => `<circle class="mv-limb" cx="${x}" cy="${y}" r="6.5" fill="#fde047" stroke="${ink}" stroke-width="2.5"/>`;
    const arms = cheer
      ? `<g class="mvp-arm-l"><path class="mv-limb" d="M34 60 Q22 54 15 36" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>${hand(14, 33)}</g>
         <g class="mvp-arm-r"><path class="mv-limb" d="M86 60 Q98 54 105 36" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>${hand(106, 33)}</g>`
      : `<path class="mv-limb" d="M34 62 Q24 74 22 88" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>${hand(22, 91)}
         <path class="mv-limb" d="M86 62 Q96 74 98 88" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>${hand(98, 91)}`;
    const crown = cheer
      ? `<g class="mvp-crown"><path class="mv-limb" d="M43 36 L46 20 L54 29 L60 15 L66 29 L74 20 L77 36 Z" fill="#facc15" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><circle cx="60" cy="26" r="2.6" fill="#dc2626"/></g>`
      : `<text class="mvp-zzz" x="84" y="32" font-size="15" font-weight="900" fill="#b45309">z</text><text class="mvp-zzz z2" x="96" y="20" font-size="11" font-weight="900" fill="#b45309">z</text>`;
    return `
      <svg class="mvp-svg ${cheer ? '' : 'mvp-idle'}" viewBox="0 -12 120 142" width="112" height="132" role="img" aria-label="${cheer ? 'Karakter domino bersorak gembira' : 'Karakter domino tertidur'}">
        ${cheer ? confetti + star(12, 20, 's1') + star(108, 16, 's2') + star(104, 72, 's3') : ''}
        <ellipse class="mvp-shadow" cx="60" cy="124" rx="24" ry="4.5" fill="rgba(28,25,23,0.15)"/>
        <g class="mvp-char">
          <path class="mv-limb" d="M50 96 L47 113" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>
          <path class="mv-limb" d="M70 96 L73 113" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>
          <ellipse class="mv-limb-fill" cx="44" cy="116" rx="8" ry="4.5" fill="${ink}"/><ellipse class="mv-limb-fill" cx="76" cy="116" rx="8" ry="4.5" fill="${ink}"/>
          ${arms}
          <rect class="mv-limb" x="34" y="34" width="52" height="64" rx="13" fill="#fffbeb" stroke="${ink}" stroke-width="4"/>
          <line x1="40" y1="66" x2="80" y2="66" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>
          ${eyes}
          <circle cx="41" cy="60" r="4.5" fill="#fda4af" opacity="0.75"/><circle cx="79" cy="60" r="4.5" fill="#fda4af" opacity="0.75"/>
          ${mouth}
          ${crown}
        </g>
      </svg>`;
  }

  mvpCardHtml() {
    const sid = this.state.current_season_id;
    const days = this.state.matches.filter(m => m.season_id === sid).map(m => matchDay(m, this.state.sessions));
    const date = pickMvpDate(days, this.state.today || '');
    const res = date
      ? calculateDailyMVP(sid, date, this.state.players, this.state.matches, this.state.sessions, this.state.loss_events, this.state.special_events, 3, this.state.settings)
      : null;
    const mvp = res && res.mvp;

    if (!mvp) {
      return `
            <div class="bg-white rounded-[24px] p-4 sm:p-5 shadow-card border border-domino-border flex flex-col">
              <div class="flex items-center justify-between mb-1">
                <h4 class="font-black text-sm text-domino-black tracking-tight">MVP Hari Ini</h4>
                <span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">MVP</span>
              </div>
              <p class="text-[10px] text-amber-800 font-semibold">Belum ada game di season ini</p>
              <div class="flex justify-center mt-3 -mb-1">${this.mascotSvg('idle')}</div>
              <p class="text-center text-[11px] font-bold text-amber-900">Mulai input skor, MVP muncul setelah ada game.</p>
            </div>`;
    }

    const isToday = date === this.state.today;
    const title = isToday ? 'MVP Hari Ini' : `MVP ${this.formatDay(date)}`;
    const sub = isToday
      ? `${res.totalGames} game dimainkan hari ini`
      : `Belum ada game hari ini · game terakhir ${this.formatDay(date)}`;
    const score = res.comparable ? `Skor ${mvp.performance_index.toFixed(1)}` : 'Belum ada pembanding';
    const chip = (text, cls) => `<span class="px-2 py-0.5 rounded-full text-[10px] font-black ${cls}">${text}</span>`;
    return `
            <div class="bg-gradient-to-b from-amber-50 to-white rounded-[24px] p-4 sm:p-5 shadow-card border border-amber-300 flex flex-col relative overflow-hidden">
              <div class="flex items-center justify-between mb-1">
                <h4 class="font-black text-sm text-domino-black tracking-tight">${this.esc(title)}</h4>
                <span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-domino-yellow text-amber-950 border border-amber-400">👑 MVP</span>
              </div>
              <p class="text-[10px] text-amber-800 font-semibold">${this.esc(sub)}</p>
              <div class="flex justify-center mt-3 -mb-1">${this.mascotSvg('cheer')}</div>
              <div class="text-center">
                <p class="text-xl font-black text-domino-black leading-tight truncate" title="${this.attr(mvp.display_name)}">${this.esc(mvp.display_name)}</p>
                <p class="text-[11px] font-bold text-amber-800">${score}</p>
                <div class="flex flex-wrap justify-center gap-1.5 mt-2">
                  ${chip(`${mvp.games} game`, 'bg-stone-100 text-stone-700')}
                  ${chip(`Ratus ${mvp.ratus}`, 'bg-rose-100 text-domino-red')}
                  ${chip(`Ribu ${mvp.ribu}`, 'bg-sky-100 text-domino-blue')}
                  ${chip(`Kalah ${mvp.loss}`, 'bg-amber-100 text-amber-900')}
                </div>
              </div>
              <p class="text-[9px] text-amber-800/70 text-center mt-2">Dinilai dari game pada hari itu: Ratus dan Ribu tinggi, kalah rendah.</p>
            </div>`;
  }

  renderPlayers() {
    const container = document.getElementById('view-players');
    if (!container) return;

    container.innerHTML = `
      <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 class="text-xl font-black text-domino-black tracking-tight">Master Data Anggota (${this.state.players.length} Pemain)</h3>
          <p class="text-xs text-amber-800 font-medium mt-0.5">Konfigurasi 10 anggota awal, dapat ditambah kapan saja dengan Player ID stabil.</p>
        </div>
        <button onclick="app.openNewPlayerModal()" class="px-4 py-2.5 bg-domino-red hover:bg-domino-redHover text-white font-black text-xs rounded-2xl shadow-pill transition">
          + Tambah Anggota
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        ${this.state.players.map(p => {
          const pMatches = this.state.matches.filter(m => m.players.includes(p.player_id));
          return `
            <div class="bg-white rounded-[24px] p-4 sm:p-5 shadow-card border border-domino-border flex items-center justify-between">
              <div class="flex items-center gap-3.5">
                <div class="w-11 h-11 rounded-2xl bg-domino-yellow border border-amber-400 flex items-center justify-center font-black text-domino-red text-sm shadow-sm">
                  ${p.display_name.substring(0, 2).toUpperCase()}
                </div>
                <div>
                  <h4 class="font-black text-domino-black text-sm">${p.display_name}</h4>
                  <p class="text-[10px] text-amber-800 font-mono font-bold">${p.player_id} • ${pMatches.length} game</p>
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <button onclick="app.openEditPlayerModal('${p.player_id}')" title="Ubah nama" class="w-9 h-9 sm:w-7 sm:h-7 rounded-xl hover:bg-amber-50 text-slate-400 hover:text-amber-900 flex items-center justify-center text-sm">✏️</button>
                ${pMatches.length === 0 && !(this.state.me && this.state.me.player_id === p.player_id) ? `<button onclick="app.deletePlayer('${p.player_id}')" title="Hapus pemain (hanya bila belum punya game)" class="w-7 h-7 rounded-xl hover:bg-rose-50 text-slate-400 hover:text-domino-red flex items-center justify-center text-sm">🗑️</button>` : ''}
                <button onclick="app.togglePlayerStatus('${p.player_id}')" class="px-3 py-1 text-xs rounded-xl font-black ${p.is_active !== false ? 'bg-amber-100 text-amber-950 border border-amber-300' : 'bg-slate-100 text-slate-400'}">
                ${p.is_active !== false ? 'Aktif' : 'Nonaktif'}
              </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  openNewPlayerModal() {
    const nextId = this.nextId('PL', this.state.players, 'player_id', 2);

    const modalHtml = `
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-sm w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-4">Tambah Anggota Baru</h3>
          <form onsubmit="app.handleCreatePlayer(event)">
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-900 mb-1">Player ID</label>
              <input type="text" id="new-p-id" value="Otomatis" readonly class="w-full bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 text-xs text-amber-900 font-mono font-bold">
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Nama Tampilan</label>
              <input type="text" id="new-p-name" placeholder="Nama pemain" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
            <div class="flex justify-end gap-2 pt-3 border-t border-amber-100">
              <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
              <button type="submit" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Simpan</button>
            </div>
          </form>
        </div>
      </div>
    `;
    this.showModal(modalHtml);
  }

  async handleCreatePlayer(e) {
    e.preventDefault();
    const name = (document.getElementById('new-p-name')?.value || '').trim();
    if (!name) return;
    const res = await this.cmd('add_player', { name });
    if (!res.ok) { this.showError(res); return; }
    this.closeModal();
    this.render();
    this.notify(`✅ ${name} ditambahkan\nPIN bawaan untuk masuk: ${res.data.default_pin}`);
  }

  openEditPlayerModal(pId) {
    const p = this.state.players.find(x => x.player_id === pId);
    if (!p) return;
    const modalHtml = `
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-sm w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-4">Ubah Nama Anggota</h3>
          <form onsubmit="app.handleEditPlayer(event, '${p.player_id}')">
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-900 mb-1">Player ID</label>
              <input type="text" value="${p.player_id}" readonly class="w-full bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 text-xs text-amber-900 font-mono font-bold">
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Nama Tampilan</label>
              <input type="text" id="edit-p-name" value="${this.attr(p.display_name)}" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
            <p class="text-[11px] text-amber-800 mb-4">Hanya nama yang berubah. Player ID dan seluruh riwayat game tetap sama.</p>
            ${this.state.config && this.state.config.force_enabled ? `<button type="button" onclick="app.openResetPin('${p.player_id}')" class="mb-4 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 rounded-xl text-[11px] font-black">🔑 Reset PIN ke bawaan (kata sandi paksa)</button>` : ''}
            <div class="flex justify-end gap-2 pt-3 border-t border-amber-100">
              <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
              <button type="submit" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Simpan</button>
            </div>
          </form>
        </div>
      </div>
    `;
    this.showModal(modalHtml);
  }

  async handleEditPlayer(e, pId) {
    e.preventDefault();
    const name = (document.getElementById('edit-p-name')?.value || '').trim();
    if (!name) return;
    const res = await this.cmd('rename_player', { player_id: pId, name });
    if (!res.ok) { this.showError(res); return; }
    this.closeModal();
    this.render();
  }

  async deletePlayer(pId) {
    const p = this.state.players.find(x => x.player_id === pId);
    if (!p) return;
    const ok = await this.askFinal(`Hapus ${p.display_name}`, `${p.display_name} (${p.player_id}) akan dihapus permanen. Hanya bisa untuk pemain yang belum punya game. Bila ia sudah pernah bermain, gunakan tombol Aktif/Nonaktif.`);
    if (!ok) return;
    const res = await this.cmd('delete_player', { player_id: pId }, { confirm: 'FINAL' });
    if (!res.ok) { this.showError(res); return; }
    this.render();
  }

  async togglePlayerStatus(pId) {
    const res = await this.cmd('toggle_player', { player_id: pId });
    if (!res.ok) { this.showError(res); return; }
    this.render();
  }

  renderStats() {
    const calc = this.getCalculations();
    const container = document.getElementById('view-stats');
    if (!container) return;
    const cols = this.statsColumns();
    const view = this.statsView();
    const sort = this.activeStatsSort(cols);
    const rows = this.sortedStats(calc.stats, sort);

    container.innerHTML = `
      <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 class="text-xl font-black text-domino-black tracking-tight">Statistik Akumulatif & Rasio Pemain</h3>
          <p class="text-xs text-amber-800 font-medium mt-0.5">Statistik absolut dan rasio per 100 game ditampilkan berdampingan. <span class="hidden md:inline">Klik judul kolom untuk mengurutkan.</span></p>
          <p class="text-[11px] text-amber-900 font-bold mt-1.5">${this.esc(piFormulaText(this.state.settings))}</p>
        </div>
        <button onclick="app.exportToExcel()" class="px-4 py-2 bg-white border border-amber-300 hover:bg-amber-50 text-amber-950 text-xs font-black rounded-2xl shadow-sm transition flex items-center gap-1.5">
          <span>📥</span> Unduh Format Excel
        </button>
      </div>

      <div class="md:hidden mb-3 flex gap-1 rounded-2xl bg-amber-50 border border-amber-200 p-1" role="group" aria-label="Tampilan statistik">
        <button type="button" onclick="app.setStatsView('table')" aria-pressed="${view === 'table'}" class="flex-1 h-10 rounded-xl text-xs font-black transition ${view === 'table' ? 'bg-domino-black text-white shadow' : 'text-amber-900'}">📊 Tabel</button>
        <button type="button" onclick="app.setStatsView('cards')" aria-pressed="${view === 'cards'}" class="flex-1 h-10 rounded-xl text-xs font-black transition ${view === 'cards' ? 'bg-domino-black text-white shadow' : 'text-amber-900'}">🃏 Satu-satu</button>
      </div>
      ${view === 'table' ? '<p class="md:hidden text-[11px] text-amber-800 font-medium mb-2">Geser tabel ke kanan untuk kolom lainnya. Ketuk judul kolom untuk mengurutkan.</p>' : ''}

      <div class="${view === 'cards' ? 'md:hidden flex items-center gap-2 mb-3' : 'hidden'}">
        <label for="stats-sort-select" class="text-[11px] font-black text-amber-900 shrink-0">Urutkan</label>
        <select id="stats-sort-select" onchange="app.sortStatsSelect(this.value)" class="flex-1 min-w-0 h-11 bg-amber-50 border border-amber-200 rounded-xl px-3 text-xs font-bold text-domino-black">
          ${this.statsSortOptions(cols).map(o => `<option value="${o.key}" ${(sort ? sort.key : '') === o.key ? 'selected' : ''}>${o.label}</option>`).join('')}
        </select>
        <button type="button" onclick="app.sortStatsToggleDir()" aria-label="Balik urutan" class="w-11 h-11 shrink-0 rounded-xl bg-amber-50 border border-amber-200 text-domino-black font-black text-sm">${sort && sort.dir === 'asc' ? '▲' : '▼'}</button>
      </div>

      <div class="${view === 'cards' ? 'md:hidden space-y-3' : 'hidden'}">
        ${rows.map(p => `
          <div class="bg-white rounded-[22px] p-4 shadow-card border border-domino-border ${!p.eligible_champion ? 'opacity-80' : ''}">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h4 class="font-black text-domino-black text-base leading-tight break-words">${this.esc(p.display_name)}</h4>
                ${!p.eligible_champion ? '<span class="text-[10px] text-amber-700 font-semibold">Belum bersyarat</span>' : ''}
              </div>
              <div class="text-right shrink-0">
                <div class="text-[9px] uppercase font-black tracking-wider text-amber-800/70">Indeks</div>
                <div class="font-black ${p.eligible_champion ? 'text-domino-red text-xl' : 'text-slate-400 text-xl'}">${p.eligible_champion ? p.performance_index : '-'}</div>
              </div>
            </div>
            <div class="mt-3 grid gap-1.5 text-center" style="grid-template-columns: repeat(${cols.abs.length}, minmax(0, 1fr))">
              ${cols.abs.map(c => `<div class="rounded-xl ${c.tile} py-1.5"><div class="font-mono font-black ${c.tv}">${p[c.key]}</div><div class="text-[9px] font-bold uppercase ${c.tl}">${c.label}</div></div>`).join('')}
            </div>
            <div class="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              ${cols.rate.map(c => `<div class="flex justify-between"><span class="text-slate-500 font-semibold">${c.label}</span><span class="font-mono font-black ${c.tv}">${p[c.key]}${c.suffix === undefined ? '%' : c.suffix}</span></div>`).join('')}
              ${cols.worst ? `<div class="flex justify-between col-span-2"><span class="text-slate-500 font-semibold">Worst Record</span><span class="font-mono font-black text-domino-red">${p.worst_record.count} <span class="text-amber-800 font-semibold">/ sesi</span></span></div>` : ''}
            </div>
          </div>`).join('')}
      </div>

      <div class="${view === 'table' ? '' : 'hidden md:block'} bg-white rounded-[26px] overflow-hidden shadow-card border border-domino-border">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs whitespace-nowrap">
            <thead>
              <tr class="bg-amber-50/80 border-b border-amber-200 text-amber-900 text-[10px] uppercase font-black tracking-wider">
                <th rowspan="2" aria-sort="${this.ariaSort(sort, 'display_name')}" class="sticky left-0 z-20 bg-amber-50 py-3 px-2 sm:px-3.5 border-r border-amber-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.12)]">${this.sortBtn(sort, 'display_name', 'Pemain', 'justify-start')}</th>
                <th colspan="${cols.abs.length}" class="py-2 px-3 text-center bg-domino-yellowLight border-r border-amber-200 text-amber-950 font-black">Statistik Akumulatif</th>
                <th colspan="${cols.rate.length}" class="py-2 px-3 text-center bg-sky-50 border-r border-sky-200 text-domino-blue font-black">Statistik Rasio (per 100 Game)</th>
                <th colspan="${cols.worst ? 2 : 1}" class="py-2 px-3 text-center bg-rose-50 text-domino-red font-black">${cols.worst ? 'Rekor & Indeks' : 'Indeks'}</th>
              </tr>
              <tr class="bg-amber-50/40 border-b border-amber-200 text-amber-900/80 text-[9px] uppercase font-bold">
                ${cols.abs.map((c, i) => `<th aria-sort="${this.ariaSort(sort, c.key)}" class="py-1 px-1 text-center ${c.th} ${i === cols.abs.length - 1 ? 'border-r border-amber-200' : ''}">${this.sortBtn(sort, c.key, c.label)}</th>`).join('')}
                ${cols.rate.map((c, i) => `<th aria-sort="${this.ariaSort(sort, c.key)}" class="py-1 px-1 text-center ${c.th} ${i === cols.rate.length - 1 ? 'border-r border-sky-200' : ''}">${this.sortBtn(sort, c.key, c.label)}</th>`).join('')}
                ${cols.worst ? `<th aria-sort="${this.ariaSort(sort, 'worst')}" class="py-1 px-1 text-center">${this.sortBtn(sort, 'worst', 'Worst Record')}</th>` : ''}
                <th aria-sort="${this.ariaSort(sort, 'performance_index')}" class="py-1 px-1 text-right font-black text-domino-black">${this.sortBtn(sort, 'performance_index', 'PI', 'justify-end')}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-amber-100/60 text-slate-700 font-semibold">
              ${rows.map(p => `
                <tr class="hover:bg-amber-50/40 transition ${!p.eligible_champion ? 'opacity-70' : ''}">
                  <td class="sticky left-0 z-10 bg-white py-3 px-3 sm:px-3.5 font-black text-domino-black border-r border-amber-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.12)]">
                    ${this.esc(p.display_name)}
                    ${!p.eligible_champion ? '<span class="block text-[8px] text-amber-700 font-normal">Belum bersyarat</span>' : ''}
                  </td>
                  ${cols.abs.map((c, i) => `<td class="py-3 px-2.5 text-center font-mono ${c.td} ${i === cols.abs.length - 1 ? 'border-r border-amber-200' : ''}">${p[c.key]}</td>`).join('')}
                  ${cols.rate.map((c, i) => `<td class="py-3 px-2.5 text-center font-mono ${c.td} ${i === cols.rate.length - 1 ? 'border-r border-sky-200' : ''}">${p[c.key]}${c.suffix === undefined ? '%' : c.suffix}</td>`).join('')}
                  ${cols.worst ? `<td class="py-3 px-2.5 text-center text-[10px]"><span class="font-black text-domino-red">${p.worst_record.count}</span> <span class="text-amber-800">/ sesi</span></td>` : ''}
                  <td class="py-3 px-2.5 text-right font-black ${p.eligible_champion ? 'text-domino-red text-sm' : 'text-slate-300'}">
                    ${p.eligible_champion ? p.performance_index : '-'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // Tampilan Statistik di HP: 'table' (bawaan; sama seperti layar lebar, bisa digeser) atau 'cards' (satu-satu)
  statsView() {
    let v = this._statsViewPref;
    if (!v) { try { v = localStorage.getItem('domino_stats_view'); } catch (e) { /* abaikan */ } }
    return v === 'cards' ? 'cards' : 'table';
  }

  setStatsView(v) {
    this._statsViewPref = v === 'cards' ? 'cards' : 'table';
    try { localStorage.setItem('domino_stats_view', this._statsViewPref); } catch (e) { /* abaikan */ }
    this.renderStats();
  }

  // ---- Pengurutan tabel Statistik (klik judul kolom; di HP lewat pilihan "Urutkan") ----
  // Klik pertama: terbesar dulu (nama: A ke Z); klik kedua: dibalik; klik ketiga: kembali ke urutan awal (peringkat PI).
  statsSortKeys(cols) {
    return ['display_name', ...cols.abs.map(c => c.key), ...cols.rate.map(c => c.key), ...(cols.worst ? ['worst'] : []), 'performance_index'];
  }

  activeStatsSort(cols) {
    const cur = this._statsSort;
    if (!cur) return null;
    return this.statsSortKeys(cols).includes(cur.key) ? cur : null; // kolom yang disembunyikan pengaturan tidak dipakai lagi
  }

  statsSortValue(p, key) {
    if (key === 'display_name') return String(p.display_name || '').toLowerCase();
    if (key === 'worst') return Number(p.worst_record ? p.worst_record.count : 0);
    if (key === 'performance_index') return p.eligible_champion ? Number(p.performance_index) : null; // belum bersyarat selalu di bawah
    return Number(p[key]) || 0;
  }

  sortedStats(list, sort) {
    if (!sort) return list;
    const mul = sort.dir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      const va = this.statsSortValue(a, sort.key), vb = this.statsSortValue(b, sort.key);
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      if (typeof va === 'string') return va.localeCompare(vb, 'id') * mul;
      return (va - vb) * mul;
    });
  }

  ariaSort(sort, key) {
    return sort && sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  }

  sortBtn(sort, key, label, justify = 'justify-center') {
    const active = sort && sort.key === key;
    const ind = active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕';
    return `<button type="button" onclick="app.sortStats('${key}')" title="Urutkan menurut ${this.attr(label)}" class="w-full flex items-center ${justify} gap-1 px-1.5 py-2 rounded-lg uppercase font-bold hover:bg-amber-100/80 ${active ? 'bg-amber-100 text-domino-black' : ''}"><span>${label}</span><span class="text-[8px] ${active ? 'opacity-100' : 'opacity-40'}" aria-hidden="true">${ind}</span></button>`;
  }

  sortStats(key) {
    const cur = this._statsSort;
    const first = key === 'display_name' ? 'asc' : 'desc';
    const second = first === 'asc' ? 'desc' : 'asc';
    if (!cur || cur.key !== key) this._statsSort = { key, dir: first };
    else if (cur.dir === first) this._statsSort = { key, dir: second };
    else this._statsSort = null;
    this.renderStats();
  }

  statsSortOptions(cols) {
    const label = k => (k === 'display_name' ? 'Nama pemain' : k === 'worst' ? 'Worst Record' : k === 'performance_index' ? 'Indeks (PI)'
      : (cols.abs.concat(cols.rate).find(c => c.key === k) || {}).label || k);
    return [{ key: '', label: 'Peringkat awal' }, ...this.statsSortKeys(cols).map(k => ({ key: k, label: label(k) }))];
  }

  sortStatsSelect(key) {
    this._statsSort = key ? { key, dir: key === 'display_name' ? 'asc' : 'desc' } : null;
    this.renderStats();
  }

  sortStatsToggleDir() {
    const cur = this._statsSort || { key: 'performance_index', dir: 'desc' };
    this._statsSort = { key: cur.key, dir: cur.dir === 'asc' ? 'desc' : 'asc' };
    this.renderStats();
  }

  // Kolom tabel Statistik mengikuti komponen perhitungan yang aktif di Pengaturan
  statsColumns() {
    const f = piFlags(this.state.settings);
    const abs = [
      { key: 'total_matches', label: 'Main', th: '', td: 'font-bold', tile: 'bg-amber-50', tv: 'text-domino-black', tl: 'text-amber-800/80' },
      { key: 'total_sessions', label: 'Sesi', th: '', td: '', tile: 'bg-amber-50', tv: 'text-domino-black', tl: 'text-amber-800/80' },
      f.s100 && { key: 'total_s100', label: 'Ratus', th: 'text-amber-700', td: 'text-amber-700 font-bold', tile: 'bg-amber-50', tv: 'text-amber-700', tl: 'text-amber-800/80' },
      f.s1000 && { key: 'total_s1000', label: 'Ribu', th: 'text-domino-blue', td: 'text-domino-blue font-bold', tile: 'bg-sky-50', tv: 'text-domino-blue', tl: 'text-sky-800/80' },
      f.dom && { key: 'total_dom', label: 'Dom', th: 'text-emerald-700', td: 'text-emerald-700 font-bold', tile: 'bg-emerald-50', tv: 'text-emerald-700', tl: 'text-emerald-800/80' },
      f.loss && { key: 'total_loss', label: 'Kalah', th: 'text-domino-red', td: 'text-domino-red font-bold', tile: 'bg-rose-50', tv: 'text-domino-red', tl: 'text-rose-800/80' }
    ].filter(Boolean);
    const rate = [
      f.s100 && { key: 's100_rate', label: 'Ratus Rate', th: 'text-amber-700', td: 'font-black text-amber-800', tv: 'text-amber-800' },
      f.s1000 && { key: 's1000_rate', label: 'Ribu Rate', th: 'text-domino-blue', td: 'font-black text-domino-blue', tv: 'text-domino-blue' },
      f.dom && { key: 'dom_rate', label: 'Dom Rate', th: 'text-emerald-700', td: 'font-black text-emerald-700', tv: 'text-emerald-700' },
      f.loss && { key: 'loss_rate', label: 'Loss Rate', th: 'text-domino-red', td: 'font-black text-domino-red', tv: 'text-domino-red' },
      { key: 'participation_rate', label: 'Partisipasi', th: '', td: '', tv: 'text-domino-black' }
    ].filter(Boolean);
    if (piMode(this.state.settings) === 'poin') {
      abs.push({ key: 'score_points', label: 'Poin', th: 'text-domino-black', td: 'text-domino-black font-black', tile: 'bg-domino-yellowLight', tv: 'text-domino-black', tl: 'text-amber-800/80' });
      rate.splice(rate.length - 1, 0, { key: 'score_per_game', label: 'Skor/Game', suffix: '', th: 'text-domino-black', td: 'font-black text-domino-black', tv: 'text-domino-black' });
    }
    return { abs, rate, worst: f.loss };
  }

  // ==========================================
  // VIEW 08: HEAD TO HEAD
  // ==========================================
  renderHeadToHead() {
    const container = document.getElementById('view-h2h');
    if (!container) return;

    const p1Id = this.state.h2h_player1;
    const p2Id = this.state.h2h_player2;

    const h2h = calculateHeadToHead(
      p1Id, 
      p2Id, 
      this.state.matches.filter(m => m.season_id === this.state.current_season_id),
      this.state.loss_events,
      this.state.special_events
    );

    const player1 = this.state.players.find(p => p.player_id === p1Id) || { display_name: p1Id };
    const player2 = this.state.players.find(p => p.player_id === p2Id) || { display_name: p2Id };

    container.innerHTML = `
      <div class="max-w-3xl mx-auto">
        <div class="mb-6 text-center">
          <h3 class="text-xl font-black text-domino-black tracking-tight">Head to Head (Duel Statistik)</h3>
          <p class="text-xs text-amber-800 font-medium mt-1">Perbandingan khusus pada game yang mereka mainkan bersama.</p>
        </div>

        <div class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border mb-6">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label class="block text-xs font-black text-domino-blue uppercase mb-1">Pemain 1</label>
              <select onchange="app.state.h2h_player1 = this.value; app.renderHeadToHead();" class="w-full bg-amber-50/70 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-xs text-domino-black font-black">
                ${this.state.players.map(p => `
                  <option value="${p.player_id}" ${p.player_id === p1Id ? 'selected' : ''}>${p.display_name} (${p.player_id})</option>
                `).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-black text-domino-red uppercase mb-1">Pemain 2</label>
              <select onchange="app.state.h2h_player2 = this.value; app.renderHeadToHead();" class="w-full bg-amber-50/70 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-xs text-domino-black font-black">
                ${this.state.players.map(p => `
                  <option value="${p.player_id}" ${p.player_id === p2Id ? 'selected' : ''}>${p.display_name} (${p.player_id})</option>
                `).join('')}
              </select>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border">
          <div class="text-center pb-6 border-b border-amber-100">
            <span class="px-4 py-1.5 rounded-full text-xs font-black bg-amber-100 text-amber-950 border border-amber-300">
              ${h2h.shared_matches_count} Pertandingan Bersama
            </span>
          </div>

          <div class="py-6 space-y-6">
            <div>
              <div class="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-xs font-black mb-1.5">
                <span class="text-domino-blue">${player1.display_name}: ${h2h.player_a.losses} kalah</span>
                <span class="text-amber-900 order-first w-full text-center sm:order-none sm:w-auto">Total Kalah di Game Bersama</span>
                <span class="text-domino-red">${player2.display_name}: ${h2h.player_b.losses} kalah</span>
              </div>
              <div class="w-full h-3 bg-amber-100 rounded-full overflow-hidden flex">
                <div style="width: ${h2h.player_a.losses + h2h.player_b.losses > 0 ? (h2h.player_a.losses / (h2h.player_a.losses + h2h.player_b.losses)) * 100 : 50}%" class="bg-domino-blue h-full"></div>
                <div style="width: ${h2h.player_a.losses + h2h.player_b.losses > 0 ? (h2h.player_b.losses / (h2h.player_a.losses + h2h.player_b.losses)) * 100 : 50}%" class="bg-domino-red h-full"></div>
              </div>
            </div>

            <div>
              <div class="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-xs font-black mb-1.5">
                <span class="text-amber-800">${player1.display_name}: ${h2h.player_a.s100} kali</span>
                <span class="text-amber-900 order-first w-full text-center sm:order-none sm:w-auto">Ratus di Game Bersama</span>
                <span class="text-amber-800">${player2.display_name}: ${h2h.player_b.s100} kali</span>
              </div>
              <div class="w-full h-3 bg-amber-100 rounded-full overflow-hidden flex">
                <div style="width: ${h2h.player_a.s100 + h2h.player_b.s100 > 0 ? (h2h.player_a.s100 / (h2h.player_a.s100 + h2h.player_b.s100)) * 100 : 50}%" class="bg-domino-yellowDark h-full"></div>
                <div style="width: ${h2h.player_a.s100 + h2h.player_b.s100 > 0 ? (h2h.player_b.s100 / (h2h.player_a.s100 + h2h.player_b.s100)) * 100 : 50}%" class="bg-amber-400 h-full"></div>
              </div>
            </div>

            <div>
              <div class="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-xs font-black mb-1.5">
                <span class="text-domino-blue">${player1.display_name}: ${h2h.player_a.s1000} kali</span>
                <span class="text-amber-900 order-first w-full text-center sm:order-none sm:w-auto">Ribu di Game Bersama</span>
                <span class="text-domino-blue">${player2.display_name}: ${h2h.player_b.s1000} kali</span>
              </div>
              <div class="w-full h-3 bg-amber-100 rounded-full overflow-hidden flex">
                <div style="width: ${h2h.player_a.s1000 + h2h.player_b.s1000 > 0 ? (h2h.player_a.s1000 / (h2h.player_a.s1000 + h2h.player_b.s1000)) * 100 : 50}%" class="bg-domino-blue h-full"></div>
                <div style="width: ${h2h.player_a.s1000 + h2h.player_b.s1000 > 0 ? (h2h.player_b.s1000 / (h2h.player_a.s1000 + h2h.player_b.s1000)) * 100 : 50}%" class="bg-sky-400 h-full"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==========================================
  // VIEW 09: PENGHARGAAN
  // ==========================================
  renderAwards() {
    const calc = this.getCalculations();
    const container = document.getElementById('view-awards');
    if (!container) return;
    // Piagam hanya bisa dicetak setelah season berakhir (difinalisasi); sebelumnya hanya pratinjau (ikon mata)
    const ended = this.isSeasonLocked();
    const eye = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

    container.innerHTML = `
      <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 class="text-xl font-black text-domino-black tracking-tight">Delapan Penghargaan Season</h3>
          <p class="text-xs text-amber-800 font-medium mt-0.5">Dihitung otomatis sesuai kriteria matematis & persentil Domino League v1.0.</p>
        </div>
      </div>
      ${ended ? '' : `
      <div class="mb-5 flex items-start gap-3 p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900">
        <span class="shrink-0 mt-0.5">${eye}</span>
        <p class="text-xs font-medium leading-relaxed"><strong class="font-black">Season belum berakhir.</strong> Hasil di bawah masih sementara dan piagam hanya bisa dipratinjau. Cetak atau simpan PDF terbuka setelah season difinalisasi.</p>
      </div>`}

      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        ${calc.awards.map(aw => `
          <div class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between mb-2">
                <h4 class="font-black text-domino-black text-base flex items-center gap-2">
                  <span class="text-xl">${this.getAwardEmoji(aw.id)}</span> ${aw.title}
                </h4>
                ${aw.is_tie ? '<span class="text-[10px] bg-amber-100 text-amber-950 px-2.5 py-0.5 rounded-full font-black border border-amber-300">SERI</span>' : ''}
              </div>
              <p class="text-xs text-amber-900/80 mb-4 leading-relaxed font-medium">${aw.desc}</p>

              ${aw.winners.length > 0 ? `
                <div class="space-y-2 mb-4">
                  ${aw.winners.map(w => `
                    <div class="bg-domino-yellowLight border border-amber-200 p-3.5 rounded-2xl flex items-center justify-between">
                      <div>
                        <span class="text-sm font-black text-domino-black">${w.name}</span>
                        <p class="text-[11px] text-amber-800 font-bold">${w.extra}</p>
                      </div>
                      <span class="text-sm font-black text-domino-red px-3 py-1 bg-white rounded-xl shadow-sm border border-amber-200">
                        ${w.value}
                      </span>
                    </div>
                  `).join('')}
                </div>
              ` : `
                <div class="p-4 rounded-2xl bg-amber-50/50 border border-dashed border-amber-300 text-center text-xs text-amber-800 font-medium mb-4">
                  ${aw.note || 'Belum memenuhi syarat ambang batas minimal'}
                </div>
              `}
            </div>

            ${aw.winners.length > 0 ? `
              ${ended ? '' : `<button onclick="app.openPiagamModal('${aw.id}')" aria-label="Pratinjau piagam ${this.attr(aw.title)}" class="w-full h-11 flex items-center justify-center gap-2 bg-white hover:bg-sky-50 text-sky-800 font-black text-xs rounded-2xl border border-sky-300 transition">${eye}<span>Pratinjau Piagam</span></button>`}
              ${ended ? `<button onclick="app.openPiagamModal('${aw.id}')" class="w-full py-2.5 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-amber-950 font-black text-xs rounded-2xl shadow-sm transition flex items-center justify-center gap-1.5 active:scale-95 border border-amber-400">
                <span>📜</span> Cetak Piagam Digital
              </button>` : ''}
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  getAwardEmoji(id) {
    const map = {
      domino_champion: '👑',
      s100_master: '⚡',
      s1000_master: '💎',
      most_unlucky: '🔥',
      worst_record: '💀',
      lowest_performance: '📉',
      most_active: '🏃',
      most_consistent: '🛡️'
    };
    return map[id] || '🏆';
  }

  // Mode malam: pilihan disimpan di peramban (domino_theme = dark atau light)
  isDarkTheme() {
    return !!(document.documentElement && document.documentElement.classList && document.documentElement.classList.contains('dark'));
  }

  applyTheme(dark) {
    const root = document.documentElement;
    if (root && root.classList) root.classList.toggle('dark', !!dark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && meta.setAttribute) meta.setAttribute('content', dark ? '#14110E' : '#F6F3E7');
    try { localStorage.setItem('domino_theme', dark ? 'dark' : 'light'); } catch (e) { /* abaikan */ }
  }

  toggleTheme() {
    this.applyTheme(!this.isDarkTheme());
  }

  // Ucapan menurut jam: pagi 04.00-10.59, siang 11.00-14.59, sore 15.00-17.59, malam 18.00-03.59
  greetingFor(date) {
    const h = date.getHours();
    if (h >= 4 && h < 11) return { word: 'pagi', icon: '🌅' };
    if (h >= 11 && h < 15) return { word: 'siang', icon: '☀️' };
    if (h >= 15 && h < 18) return { word: 'sore', icon: '🌇' };
    return { word: 'malam', icon: '🌙' };
  }

  // Rekap Ratus dan Ribu per pemain untuk sekumpulan game (satu sesi): { ratus: [html...], ribu: [html...] }
  sessionRatusRibuRecap(matchIds) {
    const s100 = {}, s1000 = {};
    this.state.special_events.forEach(se => {
      if (!matchIds.has(se.match_id)) return;
      const map = se.event_type === 'S100' ? s100 : se.event_type === 'S1000' ? s1000 : null;
      if (map) map[se.player_id] = (map[se.player_id] || 0) + (Number(se.quantity) || 0);
    });
    const chips = (map, label, cls) => Object.entries(map).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).map(([pId, count]) => {
      const pl = this.state.players.find(x => x.player_id === pId) || { display_name: pId };
      return `<span class="inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-black bg-white ${cls} shadow-sm"><strong class="mr-1.5 text-domino-black">${this.esc(pl.display_name)}:</strong> ${count}x ${label}</span>`;
    });
    return { ratus: chips(s100, 'Ratus', 'text-amber-700 border border-amber-300'), ribu: chips(s1000, 'Ribu', 'text-domino-blue border border-sky-300') };
  }

  // Hiasan sudut piagam (pojok kiri atas; tiga pojok lain dibalik lewat CSS). Titik (0,0) = sudut bingkai emas.
  piagamCornerSvg() {
    const g = '#D4A843';
    const rays = [12, 23, 34, 45, 56, 67, 78].map(deg => { const r = deg * Math.PI / 180; return `<line x1="${(15 * Math.cos(r)).toFixed(1)}" y1="${(15 * Math.sin(r)).toFixed(1)}" x2="${(46 * Math.cos(r)).toFixed(1)}" y2="${(46 * Math.sin(r)).toFixed(1)}"/>`; }).join('');
    return `<svg class="pg-corner" viewBox="0 0 214 214" aria-hidden="true" focusable="false">
      <g fill="none" stroke="${g}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M200 0V10Q200 22 188 22L150 22A185 185 0 0 0 22 150L22 188Q22 200 10 200H0"/>
        <path d="M82 34A205 205 0 0 0 34 82" stroke-width="2" stroke-dasharray="7 6"/>
        <path d="M52 0A52 52 0 0 1 0 52"/><path d="M62 0A62 62 0 0 1 0 62" stroke-width="2"/>
        <circle cx="105" cy="0" r="38"/><circle cx="105" cy="0" r="26" stroke-width="2.2"/>
        <circle cx="0" cy="105" r="38"/><circle cx="0" cy="105" r="26" stroke-width="2.2"/>
        <g stroke-width="2.2">${rays}</g>
      </g>
      <g fill="${g}"><path d="M0 0H10A10 10 0 0 1 0 10Z"/><circle cx="105" cy="0" r="10"/><circle cx="0" cy="105" r="10"/></g>
    </svg>`;
  }

  // Lambang liga: medali bulat berbingkai emas berisi kartu domino
  piagamEmblemSvg() {
    const pip = (x, y) => `<circle cx="${x}" cy="${y}" r="2.3" fill="#B91C1C"/>`;
    const half = [[-5.2, -17], [5.2, -17], [-5.2, -10.5], [5.2, -10.5], [-5.2, -4], [5.2, -4]];
    const pips = half.map(([x, y]) => pip(x, y)).join('') + half.map(([x, y]) => pip(x, -y)).join('');
    return `<svg viewBox="0 0 80 80" class="pg-emblem" aria-hidden="true" focusable="false">
      <defs><linearGradient id="pgGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FBE08A"/><stop offset="1" stop-color="#E0B33C"/></linearGradient></defs>
      <circle cx="40" cy="40" r="37.5" fill="#fff" stroke="#D4A843" stroke-width="3"/>
      <circle cx="40" cy="40" r="32" fill="none" stroke="#D4A843" stroke-width="1.1"/>
      <g transform="translate(40 40)">
        <rect x="-13" y="-25" width="26" height="50" rx="6" fill="url(#pgGold)" stroke="#B8860B" stroke-width="1.8"/>
        <line x1="-9" y1="0" x2="9" y2="0" stroke="#B8860B" stroke-width="1.8" stroke-linecap="round"/>
        ${pips}
      </g>
    </svg>`;
  }

  openPiagamModal(awardId) {
    // Data penghargaan diambil dari hitungan, bukan dari teks di atribut HTML (aman dari nama berbahaya)
    const calc = this.getCalculations();
    const idx = calc.awards.findIndex(a => a.id === awardId);
    const aw = calc.awards[idx];
    if (!aw || !aw.winners.length) return;
    const name = String(aw.winners[0].name || '');
    const title = this.esc(aw.title);
    const winnerName = this.esc(name);
    const value = this.esc(aw.winners[0].value);
    const desc = this.esc(aw.desc);
    const season = this.state.seasons.find(s => s.season_id === this.state.current_season_id);
    const seasonName = season ? this.esc(season.season_name) : '';
    const yearM = season ? String(season.season_name || '').match(/\b(20\d{2})\b/) : null;
    const year = yearM ? yearM[1] : String(new Date().getFullYear());
    const dateStr = new Date().toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' });
    const league = this.esc(String(this.state.settings.league_name || 'Domino League').toUpperCase());
    const organizer = this.esc(this.state.settings.organizer_name || 'Panitia Domino League');
    const seqNo = String(idx + 1).padStart(3, '0');
    const nomor = this.esc(`${seqNo}/DL/${season ? season.season_id : 'SEASON'}/${year}`);
    const nameSize = name.length > 26 ? 'pg-name-s' : name.length > 17 ? 'pg-name-m' : '';
    const preview = !this.isSeasonLocked(); // season belum berakhir: pratinjau saja, tanpa cetak

    const modalHtml = `
      <div class="modal-backdrop fixed inset-0 bg-black/60 backdrop-blur-md z-50 flex items-center justify-center p-4 overflow-y-auto">
        <div class="cert-modal bg-white rounded-[28px] w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <div class="flex items-center justify-between pb-3 border-b border-amber-100 mb-4">
            <h3 class="text-base font-black text-domino-black">${preview ? 'Pratinjau Piagam' : 'Piagam Digital Resmi'}</h3>
            <button data-close-modal class="w-9 h-9 text-slate-400 hover:text-domino-black text-2xl leading-none" aria-label="Tutup">&times;</button>
          </div>

          <p class="sm:hidden text-[11px] text-amber-800 mb-2">${preview ? 'Pratinjau diperkecil agar muat di layar.' : 'Pratinjau diperkecil agar muat di layar. Tekan Cetak / Simpan PDF untuk ukuran penuh (A4 lanskap).'}</p>
          <div class="cert-scroll">
            <div id="printable-piagam">
              ${preview ? '<div class="pg-watermark" aria-hidden="true">PRATINJAU</div>' : ''}
              <div class="pg-red"></div>
              <div class="pg-panel"></div>
              <div class="pg-frame">${this.piagamCornerSvg().replace('class="pg-corner"', 'class="pg-corner tl"')}${this.piagamCornerSvg().replace('class="pg-corner"', 'class="pg-corner tr"')}${this.piagamCornerSvg().replace('class="pg-corner"', 'class="pg-corner bl"')}${this.piagamCornerSvg().replace('class="pg-corner"', 'class="pg-corner br"')}</div>
              <div class="pg-content">
                <div class="pg-head">
                  ${this.piagamEmblemSvg()}
                  <div class="pg-league">${league}</div>
                  <div class="pg-season"><span class="pg-season-year">${this.esc(year)}</span><span class="pg-season-label">SEASON</span></div>
                </div>
                <div class="pg-main">
                  <h2 class="pg-title">PIAGAM PENGHARGAAN</h2>
                  <svg class="pg-divider" viewBox="0 0 200 12" aria-hidden="true" focusable="false"><g fill="none" stroke="#D4A843" stroke-width="1.4"><path d="M0 6H86M114 6H200"/></g><path d="M100 1L106 6L100 11L94 6Z" fill="#D4A843"/></svg>
                  <p class="pg-nomor">Nomor: ${nomor}</p>
                  <p class="pg-given">Diberikan Kepada:</p>
                  <p class="pg-name ${nameSize}">${winnerName}</p>
                  <div class="pg-rule"></div>
                  <p class="pg-for">Atas Pencapaiannya Sebagai</p>
                  <p class="pg-desc"><strong>${title}</strong> pada ${seasonName}.<br>${desc} <span class="pg-score">(Pencapaian: ${value})</span></p>
                </div>
                <div class="pg-foot">
                  <p class="pg-date">${this.esc(dateStr)}</p>
                  <div class="pg-sign-line"></div>
                  <p class="pg-sign">${organizer}</p>
                  <p class="pg-sign-label">Ketua / Penyelenggara</p>
                </div>
              </div>
            </div>
          </div>

          <div class="mt-6 flex flex-wrap justify-between items-center gap-3 pt-3 border-t border-amber-100">
            <span class="text-xs text-amber-800">${preview ? 'Season belum berakhir: ini baru pratinjau. Cetak atau simpan PDF terbuka setelah season difinalisasi.' : 'Siap cetak atau simpan ke PDF (kertas A4 lanskap).'}</span>
            <div class="flex gap-2">
              <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-500">Tutup</button>
              ${preview ? '' : `<button onclick="window.print()" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white font-black text-xs rounded-xl shadow transition">
                🖨️ Cetak / Simpan PDF
              </button>`}
            </div>
          </div>
        </div>
      </div>
    `;
    this.showModal(modalHtml);
  }

  // ==========================================
  // VIEW 10: ARSIP SEASON
  // ==========================================
  renderArchive() {
    const container = document.getElementById('view-archive');
    if (!container) return;

    container.innerHTML = `
      <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 class="text-xl font-black text-domino-black tracking-tight">Pengelolaan & Arsip Season</h3>
          <p class="text-xs text-amber-800 font-medium mt-0.5">Finalisasi season mengunci statistik dan mencatat snapshot permanen.</p>
        </div>
        ${this.archiveActionsHtml()}
      </div>

      <div class="space-y-4">
        ${this.state.season_snapshots.map(snap => `
          <div class="bg-white rounded-[24px] p-4 sm:p-5 shadow-card border border-domino-border">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-3 mb-3">
              <div>
                <h4 class="font-black text-domino-black text-base">${snap.season_name}</h4>
                <p class="text-xs text-amber-800/80">Finalisasi: ${snap.finalized_at || 'Selesai'}</p>
              </div>
              <span class="px-3.5 py-1 bg-domino-yellow text-amber-950 rounded-full text-xs font-black border border-amber-400">
                👑 Juara: ${snap.champion || snap.awards?.[0]?.winner || '-'}
              </span>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              ${snap.awards ? snap.awards.map(aw => `
                <div class="p-2.5 rounded-xl bg-domino-yellowLight border border-amber-200">
                  <span class="text-[10px] text-amber-800 block">${this.relabel(aw.title)}</span>
                  <span class="font-black text-domino-black">${aw.winner}</span>
                </div>
              `).join('') : ''}
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  openFinalizeModal() {
    if (this.guardLocked()) return;
    const calc = this.getCalculations();
    if (calc.totalSeasonMatches === 0) {
      this.notify('Season ini belum memiliki game sama sekali, jadi belum bisa difinalisasi.');
      return;
    }
    const modalHtml = `
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-2">Konfirmasi Finalisasi Season</h3>
          <p class="text-xs text-amber-900 mb-4">
            Proses ini akan mengunci season <strong>${calc.season ? calc.season.season_name : ''}</strong> dan menyimpan snapshot hasil akhir.
          </p>
          <div class="bg-amber-50 p-3.5 rounded-2xl border border-amber-200 text-xs text-amber-900 mb-4 space-y-1 font-semibold">
            <p><strong>Total Pertandingan:</strong> ${calc.totalSeasonMatches} game</p>
            <p><strong>Calon Juara:</strong> ${calc.awards[0]?.winners[0]?.name || 'Belum ada'}</p>
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
            <button onclick="app.executeFinalizeSeason()" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">
              Ya, Finalisasi & Kunci
            </button>
          </div>
        </div>
      </div>
    `;
    this.showModal(modalHtml);
  }

  archiveActionsHtml() {
    const locked = this.isSeasonLocked();
    const hasActive = this.state.seasons.some(s => s.status === 'active');
    const btnNew = `<button onclick="app.openNewSeasonModal()" class="px-4 py-2.5 bg-domino-red hover:bg-domino-redHover text-white font-black text-xs rounded-2xl shadow transition">＋ Mulai Season Baru</button>`;
    const btnFinalize = `<button onclick="app.openFinalizeModal()" class="px-4 py-2.5 bg-domino-red hover:bg-domino-redHover text-white font-black text-xs rounded-2xl shadow transition">🔒 Finalisasi Season Ini</button>`;
    const btnReopen = `<button onclick="app.reopenSeason()" class="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 font-black text-xs rounded-2xl transition">↩️ Buka Kunci Season</button>`;

    if (locked) {
      if (hasActive) return '<span class="text-xs font-bold text-amber-800">Season ini terkunci. Pilih season aktif di menu atas untuk lanjut mencatat game.</span>';
      return `<div class="flex flex-wrap items-center gap-2">${btnNew}${btnReopen}</div>`;
    }
    return `<div class="flex flex-wrap items-center gap-2">${btnFinalize}${hasActive ? '' : btnNew}</div>`;
  }

  async executeFinalizeSeason() {
    const season = this.state.seasons.find(s => s.season_id === this.state.current_season_id);
    if (!season || season.status === 'finalized') {
      this.notify('Season ini sudah difinalisasi.');
      this.closeModal();
      return;
    }
    const ok = await this.askFinal(`Finalisasi ${season.season_name}`, 'Season akan dikunci (input, edit, dan hapus game dimatikan) dan hasil akhirnya disimpan sebagai arsip.');
    if (!ok) return;
    const res = await this.cmd('finalize_season', { season_id: season.season_id }, { confirm: 'FINAL' });
    if (!res.ok) { this.showError(res); return; }
    this.render();
    if (confirm('✅ Season berhasil difinalisasi!\n\nMulai season baru sekarang?')) {
      this.openNewSeasonModal();
    }
  }

  openNewSeasonModal() {
    if (this.state.seasons.some(s => s.status === 'active')) {
      this.notify('Masih ada season yang aktif. Finalisasi season tersebut terlebih dahulu.');
      return;
    }
    const n = this.state.seasons.length + 1;
    const today = new Date().toISOString().split('T')[0];
    const modalHtml = `
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[26px] max-w-md w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <h3 class="text-lg font-black text-domino-black mb-1">Mulai Season Baru</h3>
          <p class="text-xs text-amber-800 mb-4">Semua pemain dibawa ke season baru. Statistik dimulai dari nol; riwayat season lama tetap aman di arsip.</p>
          <form onsubmit="app.handleCreateSeason(event)">
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Nama Season</label>
              <input type="text" id="new-season-name" value="Season ${n} - ${new Date().getFullYear()}" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
            <div class="mb-4">
              <label class="block text-xs font-black text-amber-950 mb-1">Tanggal Mulai</label>
              <input type="date" id="new-season-start" value="${today}" required class="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
            <div class="flex justify-end gap-2 pt-3 border-t border-amber-100">
              <button type="button" data-close-modal class="px-4 py-2 text-xs font-bold text-slate-400">Batal</button>
              <button type="submit" class="px-5 py-2.5 bg-domino-red hover:bg-domino-redHover text-white rounded-xl font-black text-xs shadow-pill">Mulai Season</button>
            </div>
          </form>
        </div>
      </div>
    `;
    this.showModal(modalHtml);
  }

  async handleCreateSeason(e) {
    e.preventDefault();
    const name = (document.getElementById('new-season-name')?.value || '').trim();
    const start = document.getElementById('new-season-start')?.value;
    if (!name) return;
    const res = await this.cmd('create_season', { name, start });
    if (!res.ok) { this.showError(res); return; }
    this.selectSeason(res.data.season_id);
    this.closeModal();
    this.renderHeader();
    this.switchTab('input-game');
    this.openNewSessionModal();
  }

  async saveSeasonName() {
    const sn = this.state.seasons.find(x => x.season_id === this.state.current_season_id);
    if (!sn) return;
    const name = (document.getElementById('setting-season-name')?.value || '').trim().replace(/\s+/g, ' ');
    if (name.length < 3) { this.notify('Peringatan: Nama season minimal 3 huruf.'); return; }
    if (name === sn.season_name) { this.notify('Nama season sama dengan yang sekarang.'); return; }
    const ok = await this.askFinal('Ubah nama season', `Nama "${sn.season_name}" akan menjadi "${name}". Nama baru tampil di header, arsip, dan piagam.`);
    if (!ok) return;
    const res = await this.cmd('rename_season', { season_id: sn.season_id, name }, { confirm: 'FINAL' });
    if (!res.ok) { this.showError(res); return; }
    this.notify('✅ Nama season diubah\n' + name);
    this.renderHeader();
    this.render();
  }

  async reopenSeason() {
    const season = this.state.seasons.find(s => s.season_id === this.state.current_season_id);
    if (!season || season.status !== 'finalized') return;
    const ok = await this.askFinal(`Buka kunci ${season.season_name}?`, 'Snapshot hasil akhirnya akan dihapus dan Anda perlu finalisasi ulang nanti.');
    if (!ok) return;
    const res = await this.cmd('reopen_season', { season_id: season.season_id }, { confirm: 'FINAL' });
    if (!res.ok) { this.showError(res); return; }
    this.render();
  }

  renderSettings() {
    const container = document.getElementById('view-settings');
    if (!container) return;

    container.innerHTML = `
      <div class="max-w-3xl mx-auto space-y-6">
        <div>
          <h3 class="text-xl font-black text-domino-black tracking-tight">Pengaturan Liga & Auto-Sync Google Sheets</h3>
          <p class="text-xs text-amber-800 font-medium mt-1">Konfigurasi URL Webhook Google Apps Script, nama season, perhitungan PI, dan ambang batas.</p>
        </div>

        ${(() => {
          const sn = this.state.seasons.find(x => x.season_id === this.state.current_season_id);
          if (!sn) return '';
          const editable = sn.status === 'active';
          return `
        <div id="season-name-card" class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border">
          <h4 class="font-black text-domino-black text-base mb-1">Nama Season</h4>
          <p class="text-xs text-amber-800 font-medium mb-4">Nama tampil di header, Arsip Season, dan Piagam Penghargaan.</p>
          ${editable ? `
          <label for="setting-season-name" class="block text-[11px] font-black text-amber-950 uppercase tracking-wider mb-1.5">Nama season yang sedang berjalan</label>
          <div class="flex flex-col sm:flex-row gap-2.5">
            <input type="text" id="setting-season-name" maxlength="80" value="${this.attr(sn.season_name)}" class="flex-1 min-w-0 h-11 bg-domino-yellowBg border border-amber-200 rounded-xl px-3.5 text-sm font-bold text-domino-black focus:outline-none focus:ring-2 focus:ring-domino-yellow">
            <button type="button" onclick="app.saveSeasonName()" class="h-11 px-5 bg-domino-black text-white font-black text-xs rounded-xl shadow-pill">Simpan Nama</button>
          </div>
          <p class="text-[11px] text-amber-800 mt-2">Contoh: Season 1 - Desember 2026. Perubahan tercatat di Riwayat Perubahan.</p>` : `
          <p class="text-sm font-black text-domino-black break-words">${this.esc(sn.season_name)}</p>
          <p class="text-[11px] text-amber-800 mt-2">🔒 Season ini sudah final, jadi namanya dikunci agar sama dengan arsip dan piagam. Untuk mengubahnya, buka kunci season di tab Arsip Season, ubah nama di sini, lalu finalisasi lagi.</p>`}
        </div>
        `;
        })()}

        <div class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border">
          <div class="flex items-center justify-between pb-4 border-b border-amber-100 mb-4">
            <div class="flex items-center gap-3">
              <span class="w-10 h-10 rounded-2xl bg-amber-100 text-domino-red flex items-center justify-center font-black text-lg border border-amber-300">📊</span>
              <div>
                <h4 class="font-black text-domino-black text-base">Sinkronisasi Otomatis Google Sheets</h4>
                <p class="text-xs text-amber-800">Data otomatis terkirim setiap kali game disimpan.</p>
              </div>
            </div>
            <label class="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" id="setting-auto-sync" ${this.state.settings.auto_sync_sheets ? 'checked' : ''} onchange="app.toggleAutoSync(this.checked, this)" class="sr-only peer">
              <div class="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-domino-red"></div>
            </label>
          </div>

          <div class="space-y-4">
            <div>
              <label class="block text-xs font-black text-amber-950 uppercase mb-1">
                Google Apps Script Webhook URL${this.state.settings.sheets_webhook_set ? ' (tersimpan ' + this.esc(this.state.settings.sheets_webhook_hint) + ', isi ulang untuk mengganti)' : ''}
              </label>
              <div class="flex gap-2">
                <input type="url" id="setting-webhook-url" value="" placeholder="https://script.google.com/macros/s/.../exec" class="flex-1 bg-amber-50/70 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-xs text-domino-black font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/30">
                <button onclick="app.saveWebhookUrl()" class="px-5 py-2.5 bg-domino-black text-white rounded-2xl text-xs font-black shadow-pill">
                  Simpan URL
                </button>
              </div>
            </div>

            <div class="flex flex-wrap gap-2 pt-2">
              <button onclick="app.testSheetsConnection()" class="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-xs font-black rounded-2xl transition flex items-center gap-1.5">
                <span>⚡</span> Uji Koneksi (Ping)
              </button>
              <button onclick="app.syncToGoogleSheets(true)" class="px-4 py-2 bg-domino-red hover:bg-domino-redHover text-white text-xs font-black rounded-2xl shadow transition flex items-center gap-1.5">
                <span>🔄</span> Sinkronkan Seluruh Data Sekarang
              </button>
              <button onclick="app.openScriptGuideModal()" class="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-xs font-black rounded-2xl transition flex items-center gap-1.5">
                <span>📋</span> Salin Skrip Apps Script
              </button>
            </div>

            <div id="sync-result-box" class="hidden p-3.5 rounded-2xl text-xs"></div>
          </div>
        </div>

        <div id="pi-card" class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border">
          <h4 class="font-black text-domino-black text-base mb-1">Perhitungan Indeks Performa (PI)</h4>
          <p class="text-xs text-amber-800 font-medium mb-4">Pilih model, komponen yang ikut, dan bobotnya. Rumus dan pratinjau peringkat menyesuaikan otomatis sebelum disimpan.</p>
          ${(() => {
            const d = this._piDraft || this.state.settings;
            const f = piFlags(d), mode = piMode(d), w = piWeights(d);
            const modeRow = (val, title, hint) => `
              <label class="flex items-start gap-3 p-3 rounded-2xl border border-amber-100 bg-amber-50/40 has-[:checked]:border-domino-red has-[:checked]:bg-rose-50/60 cursor-pointer">
                <input type="radio" name="pi-mode" id="pi-mode-${val}" value="${val}" ${mode === val ? 'checked' : ''} onchange="app.onPiToggle(this)" class="mt-1 accent-red-600 w-4 h-4 shrink-0">
                <span class="min-w-0"><span class="block font-black text-sm text-domino-black">${title}</span><span class="block text-[11px] text-amber-800">${hint}</span></span>
              </label>`;
            const rows = [
              ['pi-use-s100', 's100', 'pt-s100', 'Ratus', 'Ratus Rate tinggi menaikkan skor'],
              ['pi-use-s1000', 's1000', 'pt-s1000', 'Ribu', 'Ribu Rate tinggi menaikkan skor'],
              ['pi-use-dom', 'dom', 'pt-dom', 'Dom (menang)', 'Dom Rate tinggi menaikkan skor'],
              ['pi-use-loss', 'loss', 'pt-loss', 'Kalah', 'Kalah mengurangi skor']
            ];
            return `
            <div class="space-y-2 mb-4">
              ${modeRow('persentil', 'Persentil (peringkat)', 'Rata-rata peringkat tiap komponen. Satu kejadian langka bisa mengubah nilai cukup besar.')}
              ${modeRow('poin', 'Poin setara Dom (disarankan)', 'Ratus dan Ribu dinilai sebagai kelipatan Dom (misalnya 1 Ratus = 6 Dom, 1 Ribu = 9 Dom), lalu dibagi jumlah game.')}
            </div>
            <div class="space-y-2.5">${rows.map(([id, key, wid, label, hint]) => `
              <div class="flex items-center justify-between gap-3 p-3 rounded-2xl bg-amber-50/60 border border-amber-100">
                <label class="flex items-center gap-3 min-w-0 cursor-pointer flex-1">
                  <span class="relative inline-flex items-center shrink-0">
                    <input type="checkbox" id="${id}" ${f[key] ? 'checked' : ''} onchange="app.onPiToggle(this)" class="sr-only peer">
                    <div class="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-domino-red"></div>
                  </span>
                  <span class="min-w-0"><span class="block font-black text-sm text-domino-black">${label}</span><span class="block text-[11px] text-amber-800">${hint}</span></span>
                </label>
                <div class="pi-weight flex items-center gap-1.5 shrink-0 ${mode === 'poin' ? '' : 'opacity-40'}">
                  <span class="text-[11px] font-black text-amber-900">${key === 'loss' ? '−' : '×'}</span>
                  <input type="number" id="${wid}" inputmode="decimal" min="0" max="99" step="0.5" value="${w[key]}" ${mode === 'poin' ? '' : 'disabled'} onchange="app.onPiToggle(this)" aria-label="Bobot ${label}" class="w-16 h-10 bg-white border border-amber-200 rounded-xl text-center text-sm font-black text-domino-black">
                </div>
              </div>`).join('')}</div>`;
          })()}
          <button type="button" onclick="app.applyPiPreset()" class="mt-3 w-full sm:w-auto px-4 h-11 sm:h-10 rounded-xl text-xs font-black text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-300 border-dashed">✨ Pakai model poin: Dom 1 · Ratus 6 · Ribu 9 · Kalah −1</button>
          <div class="mt-4 p-3.5 rounded-2xl bg-domino-yellowLight border border-amber-200">
            <p class="text-[11px] font-black text-amber-900 uppercase tracking-wider mb-1">Rumus yang berlaku</p>
            <p id="pi-formula-preview" class="text-sm font-black text-domino-black break-words">${this.esc(piFormulaText(this._piDraft || this.state.settings))}</p>
          </div>
          <div class="mt-4">
            <p class="text-[11px] font-black text-amber-900 uppercase tracking-wider mb-2">Pratinjau peringkat season ini <span class="normal-case font-semibold text-amber-800">(baru, dibanding sekarang)</span></p>
            <div id="pi-rank-preview" class="space-y-1.5">${this.piRankPreviewHtml(this._piDraft || this.state.settings)}</div>
          </div>
          <p class="text-[11px] text-amber-800 mt-3">Berlaku untuk PI, peringkat, Domino Champion, MVP Hari Ini, dan Most Consistent di Dashboard dan Statistik. Arsip Season memakai hasil yang tersimpan saat finalisasi. Minimal satu komponen harus aktif.</p>
          <button onclick="app.savePiComponents()" class="mt-4 px-4 py-2.5 bg-domino-black text-white font-black text-xs rounded-xl shadow-pill">
            Simpan Pengaturan PI
          </button>
        </div>

        <div class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border">
          <h4 class="font-black text-domino-black text-base mb-4">Pengaturan Ambang Batas Minimal</h4>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label class="block text-xs font-black text-amber-950 mb-1">Min. Game Champion</label>
              <input type="number" id="setting-min-champ" value="${this.state.settings.min_games_champion}" min="1" class="w-full bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
            <div>
              <label class="block text-xs font-black text-amber-950 mb-1">Min. Sesi Worst Record</label>
              <input type="number" id="setting-min-worst" value="${this.state.settings.min_sessions_worst_record}" min="1" class="w-full bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
            <div>
              <label class="block text-xs font-black text-amber-950 mb-1">Min. Sesi Consistent</label>
              <input type="number" id="setting-min-cons-ses" value="${this.state.settings.min_sessions_consistent}" min="1" class="w-full bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 text-xs font-bold text-domino-black">
            </div>
          </div>
          <button onclick="app.saveThresholds()" class="mt-4 px-4 py-2 bg-domino-black text-white font-black text-xs rounded-xl shadow-pill">
            Simpan Ambang Batas
          </button>
        </div>

        <div class="bg-white rounded-[26px] p-4 sm:p-6 shadow-card border border-domino-border">
          <h4 class="font-black text-domino-black text-base mb-2">Cadangan Data</h4>
          <p class="text-xs text-amber-800 font-medium mb-4">
            Unduh seluruh data liga sebagai file JSON dan simpan di tempat lain (misalnya Google Drive). Bila data hilang,
            file ini bisa dipulihkan lewat tombol di samping. PIN pemain tidak ikut tersimpan.
          </p>
          <div class="flex flex-wrap gap-3">
            <button onclick="app.downloadBackup()" class="px-4 py-2.5 bg-domino-yellow hover:bg-amber-300 text-amber-950 font-black text-xs rounded-2xl border border-amber-400">
              💾 Unduh Cadangan (kata sandi paksa)
            </button>
            <label class="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 font-black text-xs rounded-2xl cursor-pointer">
              📥 Pulihkan dari File Cadangan
              <input type="file" accept="application/json,.json" class="hidden" onchange="app.importBackupFile(this)">
            </label>
            <button onclick="app.openServerBackups()" class="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 font-black text-xs rounded-2xl">
              🗂️ Cadangan Otomatis Server
            </button>
          </div>
          <p class="text-[11px] text-amber-800 mt-3">Cadangan Otomatis Server: server menyimpan 40 salinan terbaru sebelum aksi penting. Bila data rusak atau salah hapus, pilih salinan lalu pulihkan di sini (kata sandi paksa dan FINAL). PIN semua pemain kembali ke bawaan.</p>
        </div>
      </div>
    `;
  }

  // Semua pengaturan sinkronisasi Google Sheets wajib kata sandi paksa (anti salah pencet)
  askSyncPassword(opts) {
    if (!(this.state.config && this.state.config.force_enabled)) {
      this.notify('Pengaturan sinkronisasi memakai kata sandi paksa. Atur FORCE_PASSWORD di server terlebih dahulu.');
      return false;
    }
    this._change = { forceOnly: true, noReason: true, submitLabel: 'Lanjutkan', ...opts };
    this.openForceModal();
    return true;
  }

  async saveWebhookUrl() {
    const url = (document.getElementById('setting-webhook-url')?.value || '').trim();
    if (url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) {
      this.notify('URL harus berupa alamat Google Apps Script (https://script.google.com/macros/s/.../exec).');
      return;
    }
    if (!url && this.state.settings.sheets_webhook_set && !confirm('Kolom kosong akan MENGHAPUS URL yang tersimpan. Lanjutkan?')) return;
    this.askSyncPassword({
      command: 'update_settings',
      payload: { settings: { sheets_webhook_url: url } },
      title: 'Simpan URL Webhook',
      heading: 'Kata sandi: Simpan URL Webhook',
      intro: 'URL ini menentukan ke Google Spreadsheet mana data liga dikirim.',
      submitLabel: 'Simpan URL',
      onDone: async (res) => {
        if (!res.ok) { this.showError(res); return; }
        this.notify('✅ URL Google Apps Script Webhook berhasil disimpan!');
        this.render();
      }
    });
  }

  // Membaca pengaturan PI (model, saklar komponen, bobot) dari layar; yang tidak ada di layar memakai pengaturan tersimpan
  readPiToggles() {
    const el = id => document.getElementById(id);
    const on = id => !!el(id)?.checked;
    const cur = this.state.settings || {};
    const num = (id, d) => { const v = el(id)?.value; const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : d; };
    const w = piWeights(cur);
    return {
      pi_mode: el('pi-mode-poin') && on('pi-mode-poin') ? 'poin' : (el('pi-mode-persentil') && on('pi-mode-persentil') ? 'persentil' : piMode(cur)),
      pi_use_s100: on('pi-use-s100'), pi_use_s1000: on('pi-use-s1000'), pi_use_loss: on('pi-use-loss'), pi_use_dom: on('pi-use-dom'),
      pt_dom: num('pt-dom', w.dom), pt_s100: num('pt-s100', w.s100), pt_s1000: num('pt-s1000', w.s1000), pt_loss: num('pt-loss', w.loss)
    };
  }

  // Pratinjau peringkat: model baru (draf di layar) dibanding model yang sedang berlaku
  piRankPreviewHtml(draft) {
    const run = st => calculateSeasonStats(this.state.current_season_id, this.state.players, this.state.matches, this.state.loss_events, this.state.special_events, { ...DEFAULT_SETTINGS, ...(this.state.settings || {}), ...st }).playerStats.filter(p => p.eligible_champion);
    const now = run({});
    const next = run(draft || {});
    if (next.length < 2) return '<p class="text-xs text-amber-800 italic">Belum cukup pemain yang memenuhi syarat (minimal 2) untuk membandingkan peringkat.</p>';
    const nowRank = Object.fromEntries(now.map((p, i) => [p.player_id, i + 1]));
    return next.map((p, i) => {
      const before = nowRank[p.player_id], diff = before - (i + 1);
      const move = diff > 0 ? `<span class="text-emerald-600 font-black">▲${diff}</span>` : diff < 0 ? `<span class="text-domino-red font-black">▼${-diff}</span>` : '<span class="text-slate-400">–</span>';
      return `<div class="flex items-center gap-2 text-xs px-3 py-2 rounded-xl ${i === 0 ? 'bg-domino-yellowLight border border-amber-200' : 'bg-amber-50/50'}">
        <span class="w-5 font-black text-amber-900">${i + 1}</span>
        <span class="flex-1 min-w-0 truncate font-black text-domino-black">${this.esc(p.display_name)}</span>
        <span class="font-mono font-black text-domino-red">${p.performance_index}</span>
        <span class="w-10 text-right" title="Peringkat sekarang: ${before}">${move}</span>
      </div>`;
    }).join('');
  }

  onPiToggle(el) {
    const t = this.readPiToggles();
    if (!t.pi_use_s100 && !t.pi_use_s1000 && !t.pi_use_loss && !t.pi_use_dom) {
      if (el) el.checked = true;
      this.notify('Peringatan: Minimal satu komponen harus aktif.');
      return;
    }
    this._piDraft = { ...this.state.settings, ...t };
    const box = document.getElementById('pi-formula-preview');
    if (box) box.textContent = piFormulaText(this._piDraft);
    const prev = document.getElementById('pi-rank-preview');
    if (prev) prev.innerHTML = this.piRankPreviewHtml(this._piDraft);
    // bobot hanya berlaku di model poin
    const poin = t.pi_mode === 'poin';
    ['pt-dom', 'pt-s100', 'pt-s1000', 'pt-loss'].forEach(id => { const inp = document.getElementById(id); if (inp) { inp.disabled = !poin; if (inp.parentNode && inp.parentNode.classList) inp.parentNode.classList.toggle('opacity-40', !poin); } });
  }

  // Satu ketukan: model poin setara Dom (Dom 1, Ratus 6, Ribu 9, Kalah -1), semua komponen aktif. Belum tersimpan sebelum menekan Simpan.
  applyPiPreset() {
    const setC = (id, v) => { const e = document.getElementById(id); if (e) e.checked = v; };
    const setV = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    setC('pi-mode-poin', true); setC('pi-mode-persentil', false);
    ['pi-use-s100', 'pi-use-s1000', 'pi-use-loss', 'pi-use-dom'].forEach(id => setC(id, true));
    setV('pt-dom', 1); setV('pt-s100', 6); setV('pt-s1000', 9); setV('pt-loss', 1);
    this.onPiToggle(null);
  }

  async savePiComponents() {
    const settings = this.readPiToggles();
    const bad = ['pt_dom', 'pt_s100', 'pt_s1000', 'pt_loss'].find(k => !(settings[k] >= 0 && settings[k] <= 99));
    if (bad) { this.notify('Peringatan: Bobot poin harus angka 0 sampai 99.'); return; }
    const ok = await this.askFinal('Ubah perhitungan PI', 'Rumus PI akan menjadi: ' + piFormulaText(settings) + '. Ini langsung mengubah PI, peringkat, Domino Champion, MVP Hari Ini, dan Most Consistent pada Dashboard dan Statistik. Arsip Season tidak berubah.');
    if (!ok) return;
    const res = await this.cmd('update_settings', { settings }, { confirm: 'FINAL' });
    if (!res.ok) { this.showError(res); return; }
    this._piDraft = null;
    this.notify('✅ Perhitungan PI diperbarui\n' + piFormulaText(this.state.settings));
    this.render();
  }

  async saveThresholds() {
    const settings = {
      min_games_champion: parseInt(document.getElementById('setting-min-champ')?.value, 10) || 10,
      min_sessions_worst_record: parseInt(document.getElementById('setting-min-worst')?.value, 10) || 3,
      min_sessions_consistent: parseInt(document.getElementById('setting-min-cons-ses')?.value, 10) || 3
    };
    const ok = await this.askFinal('Ubah ambang batas', 'Ambang batas memengaruhi siapa yang memenuhi syarat juara dan penghargaan.');
    if (!ok) return;
    const res = await this.cmd('update_settings', { settings }, { confirm: 'FINAL' });
    if (!res.ok) { this.showError(res); return; }
    this.notify('✅ Pengaturan ambang batas berhasil diperbarui!');
    this.render();
  }

  async toggleAutoSync(checked, el) {
    // Saklar dikembalikan dulu; baru berubah setelah kata sandi benar dan server menyimpan
    if (el) el.checked = !checked;
    this.askSyncPassword({
      command: 'update_settings',
      payload: { settings: { auto_sync_sheets: checked } },
      title: checked ? 'Aktifkan Auto-Sync' : 'Matikan Auto-Sync',
      heading: 'Kata sandi: ' + (checked ? 'Aktifkan Auto-Sync' : 'Matikan Auto-Sync'),
      intro: 'Auto-Sync mengirim data liga ke Google Spreadsheet setiap ada perubahan.',
      submitLabel: checked ? 'Aktifkan' : 'Matikan',
      onDone: async (res) => {
        if (!res.ok) { this.showError(res); return; }
        this.render();
      }
    });
  }

  openScriptGuideModal() {
    const modalHtml = `
      <div class="modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="bg-white rounded-[28px] max-w-2xl w-full p-4 sm:p-6 shadow-2xl border border-domino-border">
          <div class="flex items-center justify-between pb-3 border-b border-amber-100 mb-4">
            <h3 class="text-base font-black text-domino-black">Panduan Skrip Google Apps Script</h3>
            <button data-close-modal class="text-slate-400 hover:text-domino-black">&times;</button>
          </div>

          <div class="text-xs text-amber-950 font-medium space-y-2 mb-4 leading-relaxed">
            <p>1. Buka Google Spreadsheet baru.</p>
            <p>2. Klik menu <strong>Extensions > Apps Script</strong>.</p>
            <p>3. Tempelkan seluruh kode skrip di bawah ini.</p>
            <p>4. Klik <strong>Deploy > New deployment</strong>, pilih jenis <strong>Web app</strong>.</p>
            <p>5. Atur akses: <em>Who has access:</em> <strong>Anyone</strong>.</p>
            <p>6. Salin Web App URL dan simpan di form Pengaturan Web App ini.</p>
          </div>

          <div class="relative mb-4">
            <textarea id="script-code-box" readonly class="w-full h-48 bg-amber-50/70 border border-amber-200 rounded-2xl p-3 text-[11px] font-mono text-domino-red font-bold">Loading script...</textarea>
            <button onclick="app.copyScriptCode()" class="absolute top-2 right-2 px-3 py-1 bg-domino-black text-white rounded-xl font-bold text-xs shadow-pill">
              Salin Skrip
            </button>
          </div>

          <div class="flex justify-end">
            <button type="button" data-close-modal class="px-4 py-2 bg-amber-100 text-amber-950 rounded-xl text-xs font-bold">Tutup</button>
          </div>
        </div>
      </div>
    `;
    this.showModal(modalHtml);
    this.loadScriptFileContent();
  }

  async loadScriptFileContent() {
    try {
      const res = await fetch('google-apps-script.js');
      const text = await res.text();
      const el = document.getElementById('script-code-box');
      if (el) el.value = text;
    } catch (e) {
      console.error(e);
    }
  }

  copyScriptCode() {
    const el = document.getElementById('script-code-box');
    if (el) {
      el.select();
      navigator.clipboard.writeText(el.value);
      this.notify('✅ Skrip Google Apps Script berhasil disalin!');
    }
  }

  testSheetsConnection() {
    if (!this.state.settings.sheets_webhook_set) {
      this.notify('Masukkan Webhook URL terlebih dahulu!');
      return;
    }
    this.askSyncPassword({
      command: 'ping_sheets',
      payload: {},
      title: 'Uji Koneksi Google Sheets',
      heading: 'Kata sandi: Uji Koneksi',
      intro: 'Mengirim ping ke Google Apps Script untuk memeriksa koneksi.',
      submitLabel: 'Uji Koneksi',
      onDone: async (res) => {
        const box = document.getElementById('sync-result-box');
        if (!box) return;
        box.classList.remove('hidden');
        if (res.ok) {
          box.className = 'p-3.5 rounded-2xl text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold';
          box.innerHTML = '✅ Berhasil terhubung ke Google Sheets!';
        } else {
          box.className = 'p-3.5 rounded-2xl text-xs bg-rose-50 border border-rose-200 text-rose-800 font-bold';
          box.innerHTML = `❌ Gagal menghubungi Webhook: ${this.esc(res.error || 'tidak diketahui')}`;
        }
      }
    });
  }

  syncToGoogleSheets(showNotification = true) {
    if (!this.state.settings.sheets_webhook_set) {
      if (showNotification) this.notify('URL Google Apps Script belum diisi di menu Pengaturan!');
      return;
    }
    this.askSyncPassword({
      command: 'sync_sheets',
      payload: {},
      title: 'Sinkronkan Seluruh Data',
      heading: 'Kata sandi: Sinkronkan Data',
      intro: 'Seluruh data liga akan dikirim ke Google Spreadsheet.',
      submitLabel: 'Sinkronkan',
      onDone: async (res) => {
        if (res.ok) {
          if (showNotification) this.notify('✅ Seluruh data berhasil disinkronkan ke Google Spreadsheet!');
        } else if (showNotification) {
          this.showError({ ...res, error: 'Gagal menyinkronkan ke Google Sheets: ' + (res.error || 'alasan tidak diketahui') });
        }
      }
    });
  }

  exportToExcel() {
    const calc = this.getCalculations();
    const seasonId = this.state.current_season_id;
    const seasonName = calc.season ? calc.season.season_name : seasonId;
    const q = v => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const row = arr => arr.map(q).join(',') + '\n';
    const nameOf = id => (this.state.players.find(p => p.player_id === id) || {}).display_name || id;
    const matchIds = new Set(calc.seasonMatches.map(m => m.match_id));

    let csv = row([`=== DOMINO LEAGUE - ${seasonName} ===`]) + '\n';

    csv += row(['=== 01 DASHBOARD LEADERBOARD ===']);
    csv += row(['Peringkat', 'Player ID', 'Nama Pemain', 'Total Main', 'Total Sesi', 'Total Ratus', 'Total Ribu', 'Total Dom', 'Total Kalah', 'Ratus Rate %', 'Ribu Rate %', 'Dom Rate %', 'Loss Rate %', 'Performance Index']);
    calc.stats.forEach((p, i) => {
      csv += row([i + 1, p.player_id, p.display_name, p.total_matches, p.total_sessions, p.total_s100, p.total_s1000, p.total_dom, p.total_loss, p.s100_rate, p.s1000_rate, p.dom_rate, p.loss_rate, p.eligible_champion ? p.performance_index : 'Belum memenuhi syarat']);
    });

    csv += '\n' + row(['=== 02 DATA PEMAIN ===']);
    csv += row(['Player ID', 'Nama Pemain', 'Status']);
    this.state.players.forEach(p => { csv += row([p.player_id, p.display_name, p.is_active ? 'Aktif' : 'Nonaktif']); });

    csv += '\n' + row(['=== 03 DATA SESI ===']);
    csv += row(['Session ID', 'Tanggal', 'Label', 'Lokasi', 'Status', 'Catatan']);
    this.state.sessions.filter(s => s.season_id === seasonId).forEach(s => {
      csv += row([s.session_id, s.session_date, s.session_label, s.location || '', s.status, s.notes]);
    });

    csv += '\n' + row(['=== 04 PERTANDINGAN ===']);
    csv += row(['Match ID', 'Session ID', 'No', 'Pemain 1', 'Pemain 2', 'Pemain 3', 'Pemain 4', 'Waktu Main', 'Catatan', 'Pemain Tambahan']);
    calc.seasonMatches.forEach(m => {
      csv += row([m.match_id, m.session_id, m.match_number, ...[0, 1, 2, 3].map(i => nameOf(m.players[i])), m.played_at, m.notes, m.players.slice(4).map(nameOf).join(', ')]);
    });

    csv += '\n' + row(['=== 05 DETAIL KEKALAHAN ===']);
    csv += row(['Loss ID', 'Match ID', 'Pemain', 'Jumlah Kalah']);
    this.state.loss_events.filter(l => matchIds.has(l.match_id)).forEach(l => {
      csv += row([l.loss_id, l.match_id, nameOf(l.player_id), l.loss_count]);
    });

    csv += '\n' + row(['=== 06 DETAIL KEJADIAN (Ratus / Ribu / Dom) ===']);
    csv += row(['Event ID', 'Match ID', 'Pemain', 'Jenis', 'Jumlah']);
    this.state.special_events.filter(e => matchIds.has(e.match_id)).forEach(e => {
      csv += row([e.event_id, e.match_id, nameOf(e.player_id), this.eventLabel(e.event_type), e.quantity]);
    });

    csv += '\n' + row(['=== 07 PENGHARGAAN SEASON ===']);
    csv += row(['Penghargaan', 'Pemenang', 'Nilai']);
    calc.awards.forEach(a => {
      csv += row([a.title, a.winners.map(w => w.name).join(', ') || '-', a.winners[0]?.value || '-']);
    });

    // BOM agar Excel membaca UTF-8 dengan benar
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Domino_League_${seasonId}_Export.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  showModal(html) {
    const modalHost = document.getElementById('modal-host');
    if (modalHost) modalHost.innerHTML = html;
  }

  // Isyarat singkat (kotak bergetar) bahwa klik di luar tidak menutup pop-up
  nudgeModal(backdrop) {
    const box = backdrop && backdrop.firstElementChild;
    if (!box || !box.classList) return;
    box.classList.remove('modal-nudge');
    void box.offsetWidth; // memulai ulang animasi bila diketuk beruntun
    box.classList.add('modal-nudge');
    setTimeout(() => box.classList.remove('modal-nudge'), 400);
  }

  closeModal() {
    const modalHost = document.getElementById('modal-host');
    if (modalHost) modalHost.innerHTML = '';
    const r = this._finalResolve;
    this._finalResolve = null;
    if (r) r(false);
    if (this._renderPending) { this._renderPending = false; this.render(); }
  }
}

window.app = new DominoLeagueApp();
