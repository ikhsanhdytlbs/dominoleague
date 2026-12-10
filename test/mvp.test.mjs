import { calculateDailyMVP, pickMvpDate, matchDay, calculateSeasonStats, calculateConsistency, piFlags, piFormulaText, computePI, piMode, piWeights, pointScore, scaleScores, DEFAULT_SETTINGS } from '../dominoLogic.js';
let ok = 0, bad = 0;
const t = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  -> ' + JSON.stringify(x).slice(0, 250))); };
const P = id => ({ player_id: id, display_name: id.replace('PL', 'P') });
const players = ['PL01','PL02','PL03','PL04','PL05'].map(P);
const sessions = [{ session_id: 'S1', session_date: '2026-11-20' }, { session_id: 'S2', session_date: '2026-11-21' }];
let n = 0;
const mk = (day, ps, sid = 'S1', season = 'X') => ({ match_id: 'M' + (++n), session_id: sid, season_id: season, players: ps, played_at: day + ' 20:00' });
// Hari 20: PL01 menang telak (ratus+ribu, tak kalah), PL02 sering kalah
const d20 = [mk('2026-11-20', ['PL01','PL02','PL03','PL04']), mk('2026-11-20', ['PL01','PL02','PL03','PL05']), mk('2026-11-20', ['PL01','PL02','PL04','PL05']), mk('2026-11-20', ['PL03','PL04','PL05','PL02'])];
const d21 = [mk('2026-11-21', ['PL03','PL04','PL05','PL01'], 'S2'), mk('2026-11-21', ['PL03','PL04','PL05','PL02'], 'S2')];
const other = mk('2026-11-20', ['PL01','PL02','PL03','PL04'], 'S1', 'LAIN');
const matches = [...d20, ...d21, other];
const loss = [
  { match_id: d20[0].match_id, player_id: 'PL02', loss_count: 1 }, { match_id: d20[1].match_id, player_id: 'PL02', loss_count: 1 },
  { match_id: d20[2].match_id, player_id: 'PL02', loss_count: 1 }, { match_id: d20[3].match_id, player_id: 'PL04', loss_count: 1 },
  { match_id: other.match_id, player_id: 'PL01', loss_count: 9 }
];
const special = [
  { match_id: d20[0].match_id, player_id: 'PL01', event_type: 'S100', quantity: 2 }, { match_id: d20[1].match_id, player_id: 'PL01', event_type: 'S1000', quantity: 1 },
  { match_id: d20[2].match_id, player_id: 'PL01', event_type: 'S100', quantity: 1 }, { match_id: d20[3].match_id, player_id: 'PL05', event_type: 'S100', quantity: 1 },
  { match_id: other.match_id, player_id: 'PL02', event_type: 'S1000', quantity: 50 }
];
let r = calculateDailyMVP('X', '2026-11-20', players, matches, sessions, loss, special, 3);
t('MVP hari 20 = PL01 (Ratus+Ribu tinggi, tak pernah kalah)', r.mvp && r.mvp.player_id === 'PL01', r.ranking.map(x => [x.player_id, x.performance_index]));
t('hanya game hari itu & season itu yang dihitung (data season lain diabaikan)', r.totalGames === 4 && r.mvp.loss === 0 && r.mvp.ratus === 3 && r.mvp.ribu === 1 && r.mvp.games === 3, r.mvp);
t('pembanding tersedia & skor 0-100', r.comparable && r.ranking.every(x => x.performance_index >= 0 && x.performance_index <= 100));
t('PL02 (sering kalah) bukan MVP & berada di bawah', r.ranking.findIndex(x => x.player_id === 'PL02') > r.ranking.findIndex(x => x.player_id === 'PL01'));
t('ambang min 3 game: PL02 (4 game) dan PL01 (3) memenuhi', r.threshold === 3 && r.ranking.some(x => x.player_id === 'PL01'));

r = calculateDailyMVP('X', '2026-11-21', players, matches, sessions, loss, special, 3);
t('hari dengan 2 game: ambang turun menyesuaikan, tetap ada MVP', r.totalGames === 2 && r.threshold === 2 && !!r.mvp, r);
t('pemain yang main 1 game tidak ikut dinilai bila ambang 2', !r.ranking.some(x => x.player_id === 'PL01'));

r = calculateDailyMVP('X', '2026-11-22', players, matches, sessions, loss, special, 3);
t('hari tanpa game: tidak ada MVP', r.mvp === null && r.totalGames === 0);
r = calculateDailyMVP('KOSONG', '2026-11-20', players, matches, sessions, loss, special, 3);
t('season tanpa game: tidak ada MVP', r.mvp === null);

// seri: nilai sama persis -> kalah lebih sedikit menang, lalu nama
const m2 = [mk('2026-12-01', ['PL01','PL02','PL03','PL04']), mk('2026-12-01', ['PL01','PL02','PL03','PL04']), mk('2026-12-01', ['PL01','PL02','PL03','PL04'])];
r = calculateDailyMVP('X', '2026-12-01', players, m2, sessions, [], [], 3);
t('semua sama: seri diputus deterministik (nama), tidak error', r.mvp && r.mvp.player_id === 'PL01' && r.ranking.length === 4, r.ranking.map(x => x.player_id));
const m3 = [mk('2026-12-02', ['PL01','PL02','PL03','PL04'])];
r = calculateDailyMVP('X', '2026-12-02', players, m3, sessions, [{ match_id: m3[0].match_id, player_id: 'PL01', loss_count: 1 }], [], 3);
t('1 game: ambang menyesuaikan jadi 1, kalah 1 tidak jadi MVP', r.threshold === 1 && r.mvp.player_id !== 'PL01', r.ranking.map(x => [x.player_id, x.performance_index]));

// tanggal
t('matchDay dari played_at', matchDay({ played_at: '2026-11-20 19:30' }, []) === '2026-11-20');
t('matchDay jatuh ke tanggal sesi', matchDay({ session_id: 'S2' }, sessions) === '2026-11-21');
t('matchDay tak diketahui -> kosong', matchDay({ session_id: 'ZZ' }, sessions) === '');
t('pickMvpDate: hari ini bila ada game', pickMvpDate(['2026-11-19','2026-11-21'], '2026-11-21') === '2026-11-21');
t('pickMvpDate: kalau tidak, hari terbaru sebelum hari ini', pickMvpDate(['2026-11-10','2026-11-19','2026-11-25'], '2026-11-21') === '2026-11-19');
t('pickMvpDate: semua di masa depan -> yang terbaru', pickMvpDate(['2026-12-01','2026-12-05'], '2026-11-21') === '2026-12-05');
t('pickMvpDate: tanpa game -> null', pickMvpDate([], '2026-11-21') === null && pickMvpDate(['', undefined], '2026-11-21') === null);

// ---- Komponen PI yang bisa dihidupkan/dimatikan + Dom (menang) ----
t('bawaan: Ratus, Ribu, Kalah aktif; Dom mati', JSON.stringify(piFlags(DEFAULT_SETTINGS)) === JSON.stringify({ s100: true, s1000: true, loss: true, dom: false }));
t('rumus bawaan dalam kalimat', piFormulaText(DEFAULT_SETTINGS) === 'PI = (Persentil Ratus + Persentil Ribu + (100 − Persentil Kalah)) ÷ 3', piFormulaText(DEFAULT_SETTINGS));
t('rumus menyesuaikan: dengan Dom', piFormulaText({ ...DEFAULT_SETTINGS, pi_use_dom: true }) === 'PI = (Persentil Ratus + Persentil Ribu + (100 − Persentil Kalah) + Persentil Dom) ÷ 4');
t('rumus menyesuaikan: Ratus dimatikan', piFormulaText({ ...DEFAULT_SETTINGS, pi_use_s100: false }) === 'PI = (Persentil Ribu + (100 − Persentil Kalah)) ÷ 2');
t('rumus satu komponen tanpa pembagi', piFormulaText({ pi_use_s100: false, pi_use_s1000: false, pi_use_loss: false, pi_use_dom: true }) === 'PI = Persentil Dom');
t('semua mati: kembali ke bawaan (tidak pernah kosong)', JSON.stringify(piFlags({ pi_use_s100: false, pi_use_s1000: false, pi_use_loss: false, pi_use_dom: false })) === JSON.stringify({ s100: true, s1000: true, loss: true, dom: false }));
t('computePI: kalah dibalik', computePI({ s100: 100, s1000: 33.33, loss: 33.33, dom: 0 }, DEFAULT_SETTINGS).toFixed(2) === '66.67');

{
  const ps = ['A', 'B', 'C', 'D'].map(P2 => ({ player_id: P2, display_name: P2, is_active: true }));
  const ms = Array.from({ length: 10 }, (_, i) => ({ match_id: 'G' + i, session_id: 'S' + (i % 3), season_id: 'SX', players: ['A', 'B', 'C', 'D'], played_at: `2026-11-0${(i % 3) + 1} 20:00` }));
  const loss = [], sp = []; let k = 0;
  const give = (pid, type, total) => { for (let i = 0; i < total; i++) sp.push({ event_id: 'E' + (++k), match_id: 'G' + (i % 10), player_id: pid, event_type: type, quantity: 1 }); };
  const lose = (pid, total) => { for (let i = 0; i < total; i++) loss.push({ loss_id: 'L' + (++k), match_id: 'G' + (i % 10), player_id: pid, loss_count: 1 }); };
  // Ratus A5 B2 C2 D0 | Ribu A1 B4 C0 D3 | Kalah A2 B1 C3 D4 | Dom A0 B3 C1 D6
  [['A', 5], ['B', 2], ['C', 2], ['D', 0]].forEach(([p, n]) => give(p, 'S100', n));
  [['A', 1], ['B', 4], ['C', 0], ['D', 3]].forEach(([p, n]) => give(p, 'S1000', n));
  [['A', 2], ['B', 1], ['C', 3], ['D', 4]].forEach(([p, n]) => lose(p, n));
  [['A', 0], ['B', 3], ['C', 1], ['D', 6]].forEach(([p, n]) => give(p, 'DOM', n));
  const pi = st => Object.fromEntries(calculateSeasonStats('SX', ps, ms, loss, sp, st).playerStats.map(x => [x.player_id, x.performance_index]));
  const base = pi(DEFAULT_SETTINGS);
  t('PI bawaan tidak berubah oleh adanya data Dom', base.A === 66.67 && base.B === 83.33, base);
  const full = calculateSeasonStats('SX', ps, ms, loss, sp, DEFAULT_SETTINGS).playerStats.find(x => x.player_id === 'D');
  t('statistik mencatat total dan rasio Dom', full.total_dom === 6 && full.dom_rate === 60, full);
  const withDom = pi({ ...DEFAULT_SETTINGS, pi_use_dom: true });
  t('Dom dinyalakan: PI = rata-rata empat komponen', withDom.A === 50 && withDom.B === 79.17, withDom);
  const noRatus = pi({ ...DEFAULT_SETTINGS, pi_use_s100: false });
  t('Ratus dimatikan: PI = rata-rata Ribu dan Kalah', noRatus.A === 50 && noRatus.B === 100, noRatus);
  const domOnly = pi({ pi_use_s100: false, pi_use_s1000: false, pi_use_loss: false, pi_use_dom: true });
  t('hanya Dom: PI = persentil Dom', domOnly.D === 100 && domOnly.A === 0 && domOnly.B === 66.67, domOnly);
  const mv = calculateDailyMVP('SX', '2026-11-01', ps, ms, [], loss, sp, 3, { ...DEFAULT_SETTINGS, pi_use_s100: false, pi_use_s1000: false, pi_use_loss: false, pi_use_dom: true });
  t('MVP harian mengikuti komponen aktif (hanya Dom)', mv.comparable && mv.ranking.length === 4 && mv.ranking.every(r => typeof r.dom === 'number'), mv.ranking.map(r => [r.player_id, r.dom, r.performance_index]));
  const sdef = calculateSeasonStats('SX', ps, ms, loss, sp, DEFAULT_SETTINGS).playerStats;
  const c0 = calculateConsistency(sdef, ms, loss, sp, DEFAULT_SETTINGS), c1 = calculateConsistency(sdef, ms, loss, sp, { ...DEFAULT_SETTINGS, pi_use_dom: true });
  t('Most Consistent mengikuti komponen aktif (Dom menggeser indeks sesi)', c0.length > 0 && JSON.stringify(c0) !== JSON.stringify(c1), [c0[0], c1[0]]);
}

// ---- game dengan lebih dari 4 pemain (main bergantian) ----
{
  const ps = ['A', 'B', 'C', 'D', 'E', 'F'].map(P2 => ({ player_id: P2, display_name: P2, is_active: true }));
  const ms = Array.from({ length: 10 }, (_, i) => ({ match_id: 'G' + i, session_id: 'S1', season_id: 'SX', players: i < 6 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E', 'F'], played_at: '2026-11-01 20:00' }));
  const st = calculateSeasonStats('SX', ps, ms, [], [], DEFAULT_SETTINGS).playerStats;
  const g = id => st.find(x => x.player_id === id);
  t('game 6 pemain: semua pemain di meja dihitung main', g('A').total_matches === 10 && g('E').total_matches === 4 && g('F').total_matches === 4, st.map(x => [x.player_id, x.total_matches]));
  t('partisipasi pemain bergantian dihitung dari total game', g('E').participation_rate === 40 && g('A').participation_rate === 100, [g('E').participation_rate, g('A').participation_rate]);
}

// ---- Model poin setara Dom: Dom 1, Ratus 6, Ribu 9, Kalah dikurangi ----
t('bawaan: model persentil, bobot 1/6/9/1', piMode(DEFAULT_SETTINGS) === 'persentil' && JSON.stringify(piWeights(DEFAULT_SETTINGS)) === JSON.stringify({ dom: 1, s100: 6, s1000: 9, loss: 1 }));
t('bobot tak valid kembali ke bawaan', JSON.stringify(piWeights({ pt_dom: -3, pt_s100: 'abc', pt_s1000: null, pt_loss: NaN })) === JSON.stringify({ dom: 1, s100: 6, s1000: 9, loss: 1 }));
const POIN = { ...DEFAULT_SETTINGS, pi_mode: 'poin', pi_use_dom: true };
t('rumus model poin dalam kalimat', piFormulaText(POIN) === 'Skor = (Dom×1 + Ratus×6 + Ribu×9 − Kalah×1) ÷ jumlah game; PI = skor diskalakan 0 sampai 100 antar pemain (tertinggi 100)', piFormulaText(POIN));
t('rumus model poin menyesuaikan komponen dan bobot', piFormulaText({ ...POIN, pi_use_loss: false, pt_s100: 5 }) === 'Skor = (Dom×1 + Ratus×5 + Ribu×9) ÷ jumlah game; PI = skor diskalakan 0 sampai 100 antar pemain (tertinggi 100)');
t('pointScore: 1 Ratus = 6 Dom dan 1 Ribu = 9 Dom', pointScore({ dom: 6 }, POIN) === pointScore({ s100: 1 }, POIN) && pointScore({ dom: 9 }, POIN) === pointScore({ s1000: 1 }, POIN) && pointScore({ dom: 2, s100: 1, s1000: 1, loss: 3 }, POIN) === 2 + 6 + 9 - 3);
t('pointScore: komponen yang dimatikan tidak dihitung', pointScore({ dom: 5, s100: 1, s1000: 1, loss: 2 }, { ...POIN, pi_use_dom: false, pi_use_loss: false }) === 15);
t('scaleScores: 0 sampai 100, seri semua 50', JSON.stringify(scaleScores([1, 3, 5])) === JSON.stringify([0, 50, 100]) && JSON.stringify(scaleScores([2, 2])) === JSON.stringify([50, 50]) && scaleScores([]).length === 0);
{
  const ps = ['A', 'B', 'C', 'D'].map(P2 => ({ player_id: P2, display_name: P2, is_active: true }));
  const ms = Array.from({ length: 10 }, (_, i) => ({ match_id: 'G' + i, session_id: 'S' + (i % 3), season_id: 'SX', players: ['A', 'B', 'C', 'D'], played_at: `2026-11-0${(i % 3) + 1} 20:00` }));
  const loss = [], sp = []; let k = 0;
  const give = (pid, type, total) => { for (let i = 0; i < total; i++) sp.push({ event_id: 'E' + (++k), match_id: 'G' + (i % 10), player_id: pid, event_type: type, quantity: 1 }); };
  const lose = (pid, total) => { for (let i = 0; i < total; i++) loss.push({ loss_id: 'L' + (++k), match_id: 'G' + (i % 10), player_id: pid, loss_count: 1 }); };
  [['A', 5], ['B', 2], ['C', 2], ['D', 0]].forEach(([p, n]) => give(p, 'S100', n));
  [['A', 1], ['B', 4], ['C', 0], ['D', 3]].forEach(([p, n]) => give(p, 'S1000', n));
  [['A', 2], ['B', 1], ['C', 3], ['D', 4]].forEach(([p, n]) => lose(p, n));
  [['A', 0], ['B', 3], ['C', 1], ['D', 6]].forEach(([p, n]) => give(p, 'DOM', n));
  const run = st => calculateSeasonStats('SX', ps, ms, loss, sp, st).playerStats;
  const pi = st => Object.fromEntries(run(st).map(x => [x.player_id, x.performance_index]));
  const sc = Object.fromEntries(run(POIN).map(x => [x.player_id, x.score_points]));
  t('poin: A 37, B 50, C 10, D 29 (Dom 1, Ratus 6, Ribu 9, Kalah -1)', sc.A === 37 && sc.B === 50 && sc.C === 10 && sc.D === 29, sc);
  const m = pi(POIN);
  t('PI model poin: skor per game diskalakan (B 100, A 67.5, D 47.5, C 0)', m.B === 100 && m.A === 67.5 && m.D === 47.5 && m.C === 0, m);
  t('urutan klasemen model poin: B, A, D, C', JSON.stringify(run(POIN).map(x => x.player_id)) === JSON.stringify(['B', 'A', 'D', 'C']));
  const m0 = pi({ ...POIN, pt_loss: 0 });
  t('bobot Kalah 0: kalah tidak mengurangi poin', m0.A === 68.42 && m0.D === 52.63 && m0.C === 0 && m0.B === 100, m0);
  const m1 = pi({ ...POIN, pi_use_dom: false });
  t('Dom dimatikan di model poin: Dom tidak dihitung', m1.A === 73.68 && m1.D === 36.84 && m1.B === 100 && m1.C === 0, m1);
  t('model persentil tetap seperti semula (A 66.67, B 83.33)', pi(DEFAULT_SETTINGS).A === 66.67 && pi(DEFAULT_SETTINGS).B === 83.33);
  t('skor per game tercatat (B 5 poin per game)', run(POIN).find(x => x.player_id === 'B').score_per_game === 5);
  const mv = calculateDailyMVP('SX', '2026-11-01', ps, ms, [], loss, sp, 3, POIN);
  t('MVP harian model poin memakai skor per game', mv.comparable && mv.ranking.every(r => typeof r.score_per_game === 'number') && mv.ranking[0].performance_index === 100 && mv.ranking.at(-1).performance_index === 0, mv.ranking.map(r => [r.player_id, r.score_per_game, r.performance_index]));
  const sdef = run(DEFAULT_SETTINGS);
  const cA = calculateConsistency(sdef, ms, loss, sp, DEFAULT_SETTINGS), cB = calculateConsistency(sdef, ms, loss, sp, POIN);
  t('Most Consistent model poin memakai indeks sesi dari poin (berbeda dari model persentil)', cA.length > 0 && JSON.stringify(cA) !== JSON.stringify(cB));
}
console.log(`\n${ok} lulus, ${bad} gagal`); process.exit(bad ? 1 : 0);
