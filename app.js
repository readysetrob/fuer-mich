/* Für mich – App-Logik. Alle Daten bleiben in IndexedDB auf dem Gerät. */
(() => {
'use strict';
const APP_VERSION = '1.1.1';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = (n) => String(n).padStart(2, '0');
const dkey = (d = new Date()) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const dparse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = dparse(k); d.setDate(d.getDate() + n); return dkey(d); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const DAY = 86400000;

// Wert 1–5 bleibt gespeichert; Namen und Farben kommen von hier (Robs Skala vom 11.12.2026).
const MOODS = [['Unwohl', '#9C97C4'], ['Bedrückt', '#F2A0B4'], ['Okay', '#93B4D8'], ['Gut', '#F5C79A'], ['Prima', '#B4D3A8']];
const FEELINGS = ['ruhig', 'dankbar', 'fröhlich', 'verbunden', 'zufrieden', 'müde', 'gestresst', 'ängstlich', 'traurig', 'gereizt', 'reizüberflutet'];
const FACTORS = ['Schlaf', 'Arbeit', 'Familie', 'Bewegung', 'Körper', 'Wetter'];
const GOALS = [['calm', 'Beruhigen', 'Ein 4 · Aus 6'], ['sleep', 'Einschlafen', '4 · 7 · 8'], ['energy', 'Energie', '4 · 2 · 2']];
const DURS = [1, 3, 5, 10];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const PAL = {
  morgen: { bg: '#FBF3EA', ink: '#3F3A4D', sub: '#6B6377', card: 'rgba(255,255,255,0.62)', line: 'rgba(63,58,77,0.13)', nav: 'rgba(251,243,234,0.85)', a: '#F6C7AE', b: '#F3B9C6', c: '#F5DFA0', acc: '#B04F6B', accInk: '#FFFFFF', accText: '#A3465F', wash: 0.8, x1: '#EC93AB', x2: '#F2A57E', x3: '#E8BE57' },
  tag: { bg: '#F2F6F3', ink: '#33404A', sub: '#56646D', card: 'rgba(255,255,255,0.62)', line: 'rgba(51,64,74,0.13)', nav: 'rgba(242,246,243,0.85)', a: '#BFDCCB', b: '#BCD5EE', c: '#DCCDEB', acc: '#3F6E84', accInk: '#FFFFFF', accText: '#3F6E84', wash: 0.85, x1: '#79AEDC', x2: '#7DC2A0', x3: '#A68BD3' },
  abend: { bg: '#26233A', ink: '#F2EDF5', sub: '#BDB5CC', card: 'rgba(255,255,255,0.07)', line: 'rgba(255,255,255,0.14)', nav: 'rgba(38,35,58,0.85)', a: '#4A4A86', b: '#7A5292', c: '#A86F8E', acc: '#E7B4C6', accInk: '#26233A', accText: '#E7B4C6', wash: 0.7, x1: '#8A78E3', x2: '#C47CC6', x3: '#E59DB4' }
};

// ---------- Zustand ----------
const S = {
  screen: 'home', tod: 'morgen',
  moods: [], journal: {}, breaths: [], kv: {},
  ui: { forDate: null, mood: 0, feel: [], fac: [], note: '', draft: '', j: null, b: { run: false, t: 0, done: false }, calY: 0, calM: 0, sel: null, year: null }
};
const kv = (k, d) => (S.kv[k] !== undefined ? S.kv[k] : d);
async function setKV(k, v) { S.kv[k] = v; await DB.setKV(k, v); }

async function load() {
  const [moods, journal, breaths, kvs] = await Promise.all([DB.all('moods'), DB.all('journal'), DB.all('breaths'), DB.all('kv')]);
  S.moods = moods.sort((a, b) => a.ts - b.ts);
  S.journal = {}; journal.forEach((j) => { S.journal[j.date] = j; });
  S.breaths = breaths.sort((a, b) => a.ts - b.ts);
  S.kv = {}; kvs.forEach((r) => { S.kv[r.k] = r.v; });
  if (!S.kv.firstUse) await setKV('firstUse', dkey());
}

// ---------- Auswertungshilfen ----------
const name = () => (kv('name', '') || '').trim();
const cn = () => (name() ? ', ' + esc(name()) : ''); // „, Name“ oder nichts
const kindName = () => (kv('kind', '') || '').trim();
const moodsOn = (k) => S.moods.filter((m) => m.date === k);
function dayMood(k) { const ms = moodsOn(k); if (!ms.length) return 0; return Math.round(ms.reduce((s, m) => s + m.mood, 0) / ms.length); }
const journalHas = (j) => !!(j && ((j.text && j.text.trim()) || (j.three || []).some((x) => x && x.trim()) || j.hasPhoto));
function activeSet() {
  const a = new Set();
  S.moods.forEach((m) => a.add(m.date));
  S.breaths.forEach((b) => a.add(b.date));
  Object.values(S.journal).forEach((j) => { if (journalHas(j)) a.add(j.date); });
  return a;
}
function streak() {
  const a = activeSet(); let k = dkey();
  if (!a.has(k)) k = addDays(k, -1);
  let n = 0; while (a.has(k)) { n++; k = addDays(k, -1); }
  return n;
}
const totalEntries = () => S.moods.length + Object.values(S.journal).filter(journalHas).length + S.breaths.length;
function thingsOf(k) { const j = S.journal[k]; return j ? (j.three || []).filter((x) => x && x.trim()) : []; }
function wordsOf(k) { const w = []; moodsOn(k).forEach((m) => (m.feel || []).forEach((f) => { if (!w.includes(f)) w.push(f); })); return w; }

function todOf(d = new Date()) { const h = d.getHours(); return h < 11 ? 'morgen' : h < 17 ? 'tag' : 'abend'; }
function applyTheme() {
  S.tod = todOf();
  const t = PAL[S.tod], st = document.documentElement.style;
  Object.keys(t).forEach((k) => st.setProperty('--' + k, t[k]));
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t.bg;
}

function blob(size, r, color, op = 0.85, extra = '') {
  const c = size / 2;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true" ${extra}><g filter="url(#wcs)"><circle cx="${c}" cy="${c}" r="${r}" fill="${color}" opacity="${op}"/><circle cx="${c - r * 0.25}" cy="${c - r * 0.25}" r="${r * 0.5}" fill="${color}" opacity="0.55"/><circle cx="${c + r * 0.25}" cy="${c + r * 0.25}" r="${r * 0.35}" fill="#fff" opacity="0.18"/></g></svg>`;
}
const ICON = {
  back: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  set: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  mail: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:26px;height:26px;stroke-width:1.6"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-7"/></svg>',
  down: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:24px;height:24px;stroke-width:1.7"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/></svg>',
  cam: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:24px;height:24px;stroke-width:1.7"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  prev: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  finger: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:30px;height:30px"><path d="M12 11v3a8 8 0 0 1-1.5 4.6M8.5 7.6A5 5 0 0 1 17 11v2a12 12 0 0 1-.8 4.3M7 11a5 5 0 0 1 .2-1.5M7 14a10 10 0 0 1-.9 3.6M14 13a14 14 0 0 1-1.3 6M5.3 5.7A8 8 0 0 1 20 11v1"/></svg>'
};

// ---------- Toast ----------
let toastT;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }

// ---------- Botschaften von Robbi und Nachrichten von Mausi ----------
// msgs = { random:[], special:[], milestones:[], mausi:[] }  (Robbi: random/special/milestones)
// Modus „wechselnd“: ein Umschlag pro Tag, mal Robbi, mal Mausi. Besondere Tage und Meilensteine kommen von Robbi.
const SENDERS = { robbi: 'Robbi', mausi: 'Mausi' };
function standLabel(st) { const m = /^(\d{4})-(\d{2})/.exec(st || ''); return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : ''; }
function quoteText(m) { const t = String(m.text || '').trim(); return m.art === 'wort' || m.art === 'erlebnis' || /^[„"“»]/.test(t) ? t : '„' + t + '“'; }
function msgBody(m, big = true) {
  const who = SENDERS[m.from] || 'Robbi', st = standLabel(m.stand);
  const kick = m.art === 'wort' ? (kindName() ? kindName() + 's Wort' : 'Ein Wort von Mausi') : m.kontext || '';
  return `${kick ? `<div class="kicker" style="margin-bottom:6px;text-transform:none;letter-spacing:0;font-style:italic;font-weight:600">${esc(kick)}</div>` : ''}<div class="fm" style="font-size:${big ? 18 : 16}px;font-style:italic;line-height:1.45;white-space:pre-line">${esc(quoteText(m))}</div>`
    + `<div class="small" style="margin-top:8px;font-size:13px">– ${who}${st ? ' · ' + st : ''}</div>`;
}
function parseMessages(txt) {
  const out = {}; let sec = null;
  const ensure = (k) => { if (!out[k]) out[k] = []; return out[k]; };
  txt.split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const h = line.match(/^\[(zufällig|zufaellig|robbi|mausi|besondere tage|meilensteine)\]$/i);
    if (h) { const n = h[1].toLowerCase(); sec = n.startsWith('besonder') ? 'special' : n.startsWith('meilen') ? 'milestones' : n.startsWith('mausi') ? 'mausi' : 'random'; ensure(sec); return; }
    if (!sec) { sec = 'random'; ensure(sec); }
    const text = (x) => x.replace(/\\n/g, '\n').trim();
    if (sec === 'random' || sec === 'mausi') { ensure(sec).push(text(line)); return; }
    const p = line.indexOf('|'); if (p < 0) return;
    const key = line.slice(0, p).trim(), msg = text(line.slice(p + 1));
    if (!msg) return;
    if (sec === 'special') {
      const m = key.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})?$/);
      if (m) ensure('special').push({ d: +m[1], m: +m[2], y: m[3] ? +m[3] : null, text: msg });
    } else {
      const m = key.match(/^(\d+)\s*(tag|tage|eintrag|einträge|jahr|jahre)$/i);
      if (m) { const u = m[2].toLowerCase(); ensure('milestones').push({ n: +m[1], kind: u.startsWith('tag') ? 'streak' : u.startsWith('ein') ? 'entries' : 'years', text: msg }); }
    }
  });
  return out;
}
const msgsAll = () => Object.assign({ random: [], special: [], milestones: [], mausi: [] }, kv('msgs') || {});
const hasMessages = () => { const m = msgsAll(); return !!(m.random.length || m.special.length || m.milestones.length || m.mausi.length); };
function shuffle(n) { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function msgStateGet() {
  const ms = Object.assign({ order: {}, ptr: {}, history: [], done: [], last: null }, kv('msgState', {}));
  if (Array.isArray(ms.order)) { ms.order = {}; ms.ptr = {}; } // altes Format
  if (ms.today && !Array.isArray(ms.today)) ms.today = ms.today.none ? [] : [Object.assign({ from: 'robbi' }, ms.today)];
  ms.todayDate = ms.todayDate || (ms.today && ms.today[0] && ms.today[0].date) || null;
  return ms;
}
function nextFrom(ms, pool, from) {
  if (!pool.length) return null;
  if (!ms.order[from] || ms.order[from].length !== pool.length || ms.ptr[from] >= pool.length) {
    const prev = ms.order[from] && ms.order[from][ms.order[from].length - 1];
    const o = shuffle(pool.length); if (o.length > 1 && o[0] === prev) o.push(o.shift());
    ms.order[from] = o; ms.ptr[from] = 0;
  }
  const t = pool[ms.order[from][ms.ptr[from]]]; ms.ptr[from]++; return t;
}
// Zufällige Nachrichten nur an 3 zufälligen Tagen pro Woche (Mo–So). Besondere Tage und Meilensteine immer.
function randomDayThisWeek(ms, d) {
  const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const wk = dkey(mon), wd = (d.getDay() + 6) % 7;
  if (!ms.week || ms.week.key !== wk) ms.week = { key: wk, days: shuffle(7).slice(0, 3) };
  return ms.week.days.includes(wd);
}
async function ensureDailyMessage() {
  if (!hasMessages()) return;
  const msgs = msgsAll(), today = dkey(), ms = msgStateGet();
  if (ms.todayDate === today) return;
  const d = new Date(); let pick = null;
  const sp = msgs.special.find((x) => x.d === d.getDate() && x.m === d.getMonth() + 1 && (!x.y || x.y === d.getFullYear()));
  if (sp) pick = { from: 'robbi', text: sp.text, kind: 'special' };
  if (!pick) {
    const fu = dparse(kv('firstUse', today)), yrs = d.getFullYear() - fu.getFullYear();
    if (yrs > 0 && fu.getMonth() === d.getMonth() && fu.getDate() === d.getDate()) {
      const ml = msgs.milestones.find((x) => x.kind === 'years' && x.n === yrs);
      if (ml) pick = { from: 'robbi', text: ml.text, kind: 'milestone' };
    }
  }
  if (!pick && randomDayThisWeek(ms, d)) {
    const avail = ['robbi', 'mausi'].filter((f) => (f === 'robbi' ? msgs.random : msgs.mausi).length);
    if (avail.length) {
      // durcheinander: zufällig, aber nie dreimal hintereinander dieselbe Person
      let from = avail[Math.floor(Math.random() * avail.length)];
      if (avail.length === 2 && ms.last === from && ms.last2 === from) from = avail.find((f) => f !== from);
      const it = nextFrom(ms, from === 'robbi' ? msgs.random : msgs.mausi, from);
      pick = typeof it === 'string' ? { from, text: it, kind: 'random' } : Object.assign({ from, kind: 'random' }, it);
    }
  }
  ms.todayDate = today;
  ms.today = pick ? [Object.assign(pick, { date: today, opened: false })] : [];
  if (pick && pick.kind === 'random') { ms.last2 = ms.last; ms.last = pick.from; }
  await setKV('msgState', ms);
}
async function checkMilestones() {
  if (!hasMessages()) return;
  const msgs = msgsAll(), ms = msgStateGet();
  const st = streak(), te = totalEntries();
  const hit = msgs.milestones.filter((x) => (x.kind === 'streak' && st >= x.n) || (x.kind === 'entries' && te >= x.n)).filter((x) => !ms.done.includes(x.kind + x.n));
  if (!hit.length) return;
  hit.forEach((x) => ms.done.push(x.kind + x.n));
  const best = hit[hit.length - 1];
  ms.todayDate = dkey();
  ms.today = (ms.today || []).filter((x) => x.opened && x.date === dkey()).concat({ from: 'robbi', date: dkey(), text: best.text, kind: 'milestone', opened: false });
  await setKV('msgState', ms);
  setTimeout(() => toast('Robbi denkt an dich'), 2800);
}

// ---------- Impulsfragen ----------
// Eine Frage pro Tag, keine Wiederholung, bis alle dran waren. Jahreszeit-Fragen nur in ihrer Saison,
// Tageszeit als weicher Filter. Die Wahl des Tages bleibt gespeichert.
let FRAGEN = [{ id: 0, text: 'Was hat dir heute gutgetan?', tageszeit: 'jederzeit', jahreszeit: null }];
async function loadPrompts() {
  try { const r = await fetch('data/impulsfragen.json'); const d = await r.json(); const f = (d.fragen || []).filter((x) => x && x.text); if (f.length) FRAGEN = f; } catch (e) {}
}
function season(d = new Date()) { const m = d.getMonth(); return m >= 2 && m <= 4 ? 'fruehling' : m >= 5 && m <= 7 ? 'sommer' : m >= 8 && m <= 10 ? 'herbst' : 'winter'; }
function pickPrompt(exclude) {
  const st = kv('prompts', { used: [], byDate: {} }), used = new Set(st.used), sz = season(), tod = S.tod;
  const inSeason = FRAGEN.filter((f) => !f.jahreszeit || f.jahreszeit === sz);
  let pool = inSeason.filter((f) => !used.has(f.id) && f.id !== exclude);
  if (!pool.length) { st.used = []; pool = inSeason.filter((f) => f.id !== exclude); }
  const want = tod === 'morgen' ? ['morgens', 'jederzeit'] : tod === 'abend' ? ['abends', 'jederzeit'] : ['jederzeit'];
  const pref = pool.filter((f) => want.includes(f.tageszeit || 'jederzeit'));
  const from = pref.length ? pref : pool;
  return { st, f: from[Math.floor(Math.random() * from.length)] };
}
function promptFor(k) {
  const st = kv('prompts', { used: [], byDate: {} }), id = st.byDate[k];
  const f = id !== undefined && FRAGEN.find((x) => x.id === id);
  if (f) return f.text;
  if (k !== dkey()) return FRAGEN[0].text;
  const p = pickPrompt();
  p.st.byDate = { [k]: p.f.id }; p.st.used = p.st.used.concat(p.f.id);
  setKV('prompts', p.st);
  return p.f.text;
}
function nextPrompt(k) {
  const cur = kv('prompts', { used: [], byDate: {} }).byDate[k];
  const p = pickPrompt(cur);
  p.st.byDate = { [k]: p.f.id }; if (!p.st.used.includes(p.f.id)) p.st.used = p.st.used.concat(p.f.id);
  setKV('prompts', p.st);
}

// ---------- Navigation ----------
// date: vergangener Tag zum Nachtragen (nur für Stimmung und Tagebuch), sonst heute.
function go(screen, push = true, date = null) {
  if (S.screen === 'breath' && screen !== 'breath') stopBreath(false);
  if (screen === 'mood' || screen === 'journal') S.ui.forDate = date && date < dkey() ? date : null;
  if (screen === 'mood' && S.screen !== 'mood') { S.ui.feel = []; S.ui.fac = []; S.ui.note = ''; S.ui.draft = ''; }
  if (screen === 'journal') openJournal();
  if (screen === 'cal' && !S.ui.sel) { const d = new Date(); S.ui.calY = d.getFullYear(); S.ui.calM = d.getMonth(); S.ui.sel = dkey(); }
  S.screen = screen;
  if (push) history.pushState({ screen }, '', location.pathname);
  render();
  $('#main').scrollTop = 0;
}
window.addEventListener('popstate', (e) => { const sc = (e.state && e.state.screen) || 'home'; if (sc !== 'mood') S.ui.mood = 0; go(sc, false); });

// ---------- Render ----------
function render() {
  applyTheme();
  const v = { home, mood, breath, journal, cal, year, set: settings }[S.screen] || home;
  $('#main').innerHTML = `<div class="scr">${v()}</div>`;
  document.querySelectorAll('#nav button').forEach((b) => {
    const cur = b.dataset.go === S.screen || (b.dataset.go === 'cal' && S.screen === 'year') || (b.dataset.go === 'home' && S.screen === 'set');
    if (cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  after();
}
function after() {
  if (S.screen === 'journal' && S.ui.j && S.ui.j.photoUrl) { const i = $('#jphoto'); if (i) i.src = S.ui.j.photoUrl; }
  if (S.screen === 'cal') loadDayPhoto();
}

function home() {
  const t = new Date(), today = dkey(t), tod = S.tod, n = name();
  const greeting = tod === 'morgen' ? `Guten Morgen${cn()}` : tod === 'tag' ? (n ? `Hallo ${esc(n)}, schön dass du da bist` : 'Hallo, schön dass du da bist') : `Guten Abend${cn()}`;
  const dateStr = t.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  let h = `<div class="row" style="justify-content:space-between"><span style="font-size:14px;font-weight:600" class="sub">${dateStr}</span>
    <button class="iconbtn" data-go="set" aria-label="Einstellungen und Backup">${ICON.set}</button></div>
    <h1 class="fm greet">${greeting}</h1>`;
  // Robbi & Mausi
  const ms = msgStateGet();
  if (hasMessages() && ms.todayDate === today) {
    const open = (ms.today || []).filter((x) => !x.opened), opened = (ms.today || []).filter((x) => x.opened);
    const showMsg = open.length ? open[0] : opened[opened.length - 1];
    if (showMsg) {
      const who = SENDERS[showMsg.from] || 'Robbi', idx = ms.today.indexOf(showMsg);
      h += `<div class="card msg" style="border-radius:22px">` + (showMsg.opened
        ? `<div>${msgBody(showMsg)}${(ms.history || []).length > 1 ? '<button class="link" data-act="msgHistory" style="margin-top:4px">Frühere Nachrichten</button>' : ''}</div>`
        : `<div class="row">${ICON.mail}<div style="flex:1;font-size:14px">${showMsg.from === 'mausi' ? '<b>Zitat von Mausi</b>' : '<b>Robbi</b> denkt an dich:'}</div><button class="primary sm" data-act="openMsg" data-v="${idx}">Öffnen</button></div>`) + `</div>`;
    }
  }
  // Jahresrückblick fertig?
  const yr = yearReadyNow();
  if (yr) h += `<button class="card tile" data-act="openYear" data-y="${yr}" style="min-height:0;color:inherit">${yearBlob()}<div class="fm t">Dein Jahr ${yr} in Farben ist da</div><div class="s" style="max-width:220px">Jeder Tag ein Farbtupfer.</div><div class="go">Ansehen</div></button>`;
  // Heute vor einem Jahr
  const mem = memoryToday();
  if (mem) {
    h += `<button class="card row" data-act="openMemory" style="text-align:left;border-radius:22px;padding:14px 16px;color:inherit">
      <svg width="54" height="54" viewBox="0 0 54 54" aria-hidden="true" style="flex:none"><g filter="url(#wcs)"><circle cx="27" cy="27" r="21" fill="${MOODS[mem.mood - 1][1]}" opacity="0.85"/><circle cx="22" cy="22" r="10" fill="#F5C79A" opacity="0.7"/></g></svg>
      <div style="flex:1"><div class="kicker">${mem.years === 1 ? 'Heute vor einem Jahr' : 'Heute vor ' + mem.years + ' Jahren'}</div>
      <div class="fm" style="font-size:16px;line-height:1.35;margin-top:2px">Da hast du dich ${MOODS[mem.mood - 1][0].toLowerCase()} gefühlt.${mem.thing ? ' „' + esc(mem.thing) + '“' : ''}</div></div></button>`;
  }
  // Serie
  const st = streak(), a = activeSet();
  const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  const week = ['M', 'D', 'M', 'D', 'F', 'S', 'S'].map((d, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return `<div><span class="${a.has(dkey(x)) ? 'on' : ''}"></span>${d}</div>`; }).join('');
  const stLine = st === 0 ? 'Heute ist ein schöner Tag zum Anfangen.' : st === 1 ? `Schön, dass du da bist${cn()}.` : `Du bist so dran geblieben${cn()}.`;
  h += `<div class="card row" style="border-radius:20px;padding:12px 14px">
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><g filter="url(#wcs)"><circle cx="17" cy="17" r="13" fill="var(--acc)" opacity="0.75"/><circle cx="14" cy="14" r="6" fill="var(--c)" opacity="0.7"/></g></svg>
    <div style="flex:1"><div style="font-weight:700;font-size:15px">${st === 0 ? 'Noch keine Serie' : st === 1 ? '1 Tag' : st + ' Tage in Folge'}</div><div style="font-size:12px" class="sub">${stLine}</div></div>
    <div class="weekdots" aria-label="Diese Woche">${week}</div></div>`;
  // Stimmung
  const tm = moodsOn(today); const last = tm[tm.length - 1];
  const lastLine = last ? `Zuletzt erfasst: ${MOODS[last.mood - 1][0]} · ${ago(last.ts)}` : 'Ein Tipp genügt. Details sind optional.';
  h += `<div class="card" style="border-radius:24px;padding:18px 16px 14px"><h2 class="fm h2" style="margin-bottom:4px">Wie fühlst du dich gerade?</h2>
    <div style="font-size:13px;margin-bottom:12px" class="sub">${lastLine}</div>
    <div class="moodrow">${MOODS.map((m, i) => `<button class="moodbtn" data-act="quickMood" data-v="${i + 1}">${blob(52, 20, m[1])}<span>${m[0]}</span></button>`).join('')}</div></div>`;
  // Kacheln
  const j = S.journal[today]; const hasThree = thingsOf(today).length > 0;
  const jHint = journalHas(j) ? 'Heute schon geschrieben' : tod === 'abend' && !hasThree ? 'Noch Zeit für drei schöne Dinge' : promptFor(today);
  const bToday = S.breaths.some((b) => b.date === today);
  const bHint = (tod === 'abend' ? '5 Min · Einschlafen' : '3 Min · Beruhigen') + (bToday ? ' · heute schon geatmet' : '');
  h += `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
    <button class="card tile" data-act="quickBreath" style="color:inherit"><svg class="blob" width="90" height="90" viewBox="0 0 90 90" aria-hidden="true"><g filter="url(#wcs)"><circle cx="45" cy="45" r="32" fill="var(--b)" opacity="0.8"/></g></svg><div class="fm t">Atmen</div><div class="s">${bHint}</div><div class="go">Starten</div></button>
    <button class="card tile" data-go="journal" style="color:inherit"><svg class="blob" width="90" height="90" viewBox="0 0 90 90" aria-hidden="true"><g filter="url(#wcs)"><circle cx="45" cy="45" r="32" fill="var(--c)" opacity="0.8"/></g></svg><div class="fm t">Tagebuch</div><div class="s">${esc(jHint)}</div><div class="go">Schreiben</div></button></div>`;
  // Backup
  const bd = backupDue();
  if (bd) h += `<div class="card row" style="border-radius:20px;padding:12px 14px">${ICON.down}<div style="flex:1;font-size:13px;line-height:1.35"><b>Zeit für ein Backup?</b><br><span class="sub">${bd === 1 ? 'Ein neuer Eintrag' : bd + ' neue Einträge'} seit dem letzten.</span></div>
    <button class="link sub" data-act="backupLater" style="min-height:40px;padding:0 6px;color:var(--sub)">Später</button><button class="primary sm" data-act="exportBackup" style="min-height:40px;font-size:13px;padding:0 14px">Sichern</button></div>`;
  return h;
}
function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 2) return 'gerade eben'; if (m < 60) return `vor ${m} Min.`;
  const hh = Math.round(m / 60); return hh === 1 ? 'vor 1 Std.' : `vor ${hh} Std.`;
}
function memoryToday() {
  const d = new Date(), today = dkey(d);
  // gelegentlich: an etwa jedem zweiten Tag, fest pro Datum
  let hsh = 0; for (const c of today) hsh = (hsh * 31 + c.charCodeAt(0)) % 997;
  if (hsh % 2) return null;
  for (let y = 1; y <= 20; y++) {
    const k = (d.getFullYear() - y) + today.slice(4);
    const mm = dayMood(k);
    if (mm >= 4) { const th = thingsOf(k); const note = (moodsOn(k).find((m) => m.note) || {}).note; return { years: y, mood: mm, thing: th[0] || (note && note.length < 60 ? note : '') }; }
  }
  return null;
}
function changedSinceBackup() {
  const lb = kv('lastBackup', 0);
  return S.moods.filter((m) => (m.updated || m.ts) > lb).length + Object.values(S.journal).filter((j) => journalHas(j) && j.updated > lb).length + S.breaths.filter((b) => b.ts > lb).length;
}
function backupDue() {
  const n = changedSinceBackup(); if (!n) return 0;
  const lb = kv('lastBackup', 0) || dparse(kv('firstUse', dkey())).getTime();
  if (Date.now() - lb < 14 * DAY) return 0;
  if (Date.now() < kv('backupLater', 0)) return 0;
  return n;
}

// ---------- Stimmung ----------
function mood() {
  const u = S.ui, custom = kv('custom', []);
  const words = FEELINGS.concat(custom.filter((c) => !FEELINGS.includes(c)));
  return `<div class="row" style="gap:8px"><button class="back" data-act="back" aria-label="Zurück">${ICON.back}</button>${u.forDate ? `<div><div class="kicker">Nachtrag · ${esc(dayLong(u.forDate))}</div><h1 class="fm" style="font-size:26px;font-weight:400">Wie hast du dich gefühlt?</h1></div>` : '<h1 class="fm" style="font-size:26px;font-weight:400">Wie fühlst du dich?</h1>'}</div>
  <div class="moodrow">${MOODS.map((m, i) => { const sel = u.mood === i + 1; const sc = u.mood === 0 ? 1 : sel ? 1.18 : 0.82; return `<button class="moodbtn" style="width:64px;gap:6px" data-act="pickMood" data-v="${i + 1}" aria-pressed="${sel}">${blob(60, 24, m[1], 0.88, `style="transform:scale(${sc})"`)}<span>${m[0]}</span></button>`; }).join('')}</div>
  <div><h2 class="lbl">Genauer beschrieben <span>(optional)</span></h2>
    <div class="chips">${words.map((f) => `<button class="chip" data-act="feel" data-v="${esc(f)}" aria-pressed="${u.feel.includes(f)}">${esc(f)}</button>`).join('')}</div>
    <div class="row" style="gap:8px;margin-top:10px"><label class="sr" for="ownword">Eigenes Gefühlswort</label>
      <input id="ownword" class="inp" style="border-radius:999px;border-style:dashed;padding:0 16px" data-bind="draft" value="${esc(u.draft)}" placeholder="eigenes Wort …" enterkeyhint="done" autocomplete="off">
      <button class="pill" data-act="addWord" style="min-height:44px;font-weight:700;font-size:14px">Hinzufügen</button></div></div>
  <div><h2 class="lbl">Was hat Einfluss? <span>(optional)</span></h2>
    <div class="chips">${FACTORS.map((f) => `<button class="chip sq" data-act="fac" data-v="${f}" aria-pressed="${u.fac.includes(f)}">${f}</button>`).join('')}</div></div>
  <div><label for="mnote" class="lbl">Was möchtest du noch festhalten? <span>(optional)</span></label>
    <textarea id="mnote" class="field" rows="3" data-bind="note" placeholder="Ein paar Worte, ganz frei …">${esc(u.note)}</textarea></div>
  <button class="primary" data-act="saveMood" style="margin-top:4px">Speichern</button>`;
}
async function saveMood() {
  const u = S.ui; if (!u.mood) { toast('Tipp erst auf eine Stimmung'); return; }
  const before = streak(); const now = Date.now(), late = u.forDate && u.forDate < dkey() ? u.forDate : null;
  // Nachtrag: keine echte Uhrzeit, ts = Mittag des Tages (hält die Sortierung), late markiert es.
  const rec = { id: uid(), ts: late ? dparse(late).getTime() + 12 * 3600000 : now, updated: now, date: late || dkey(), mood: u.mood, feel: u.feel.slice(), fac: u.fac.slice(), note: u.note.trim() };
  if (late) rec.late = true;
  await DB.put('moods', rec); S.moods.push(rec); S.moods.sort((a, b) => a.ts - b.ts);
  u.mood = 0; u.feel = []; u.fac = []; u.note = ''; u.forDate = null;
  askPersist();
  const after = streak();
  toast(after > before ? `Gespeichert · Tag ${after} deiner Serie` : 'Gespeichert');
  await checkMilestones();
  backTo(late);
}
// Nach dem Speichern: Nachtrag zurück in den Verlauf zu diesem Tag, sonst zur Startseite.
function backTo(late) {
  if (late) { const d = dparse(late); S.ui.calY = d.getFullYear(); S.ui.calM = d.getMonth(); S.ui.sel = late; }
  const sc = late ? 'cal' : 'home';
  history.replaceState({ screen: sc }, '', location.pathname); S.screen = sc; render(); $('#main').scrollTop = 0;
}

// ---------- Atmen ----------
function pattern(goal) {
  if (goal === 'sleep') return [['Einatmen', 4, 1], ['Halten', 7, 1], ['Ausatmen', 8, 0.62]];
  if (goal === 'energy') return [['Einatmen', 4, 1], ['Halten', 2, 1], ['Ausatmen', 2, 0.62]];
  return [['Einatmen', 4, 1], ['Ausatmen', 6, 0.62]];
}
function phase(goal, t) {
  const p = pattern(goal), tot = p.reduce((s, x) => s + x[1], 0); let pos = t % tot;
  for (const x of p) { if (pos < x[1]) return { name: x[0], len: x[1], scale: x[2], left: x[1] - pos }; pos -= x[1]; }
  return { name: p[0][0], len: p[0][1], scale: 1, left: p[0][1] };
}
const bset = () => Object.assign({ goal: 'calm', dur: 3, gd: { Bild: true, Ton: true, Vibration: true } }, kv('breath', {}));
function breath() {
  const b = S.ui.b, cfg = bset();
  let lab, sub, sc = 0.8, du = 1.5;
  if (b.run) { const ph = phase(cfg.goal, b.t), rem = cfg.dur * 60 - b.t; lab = ph.name; sub = ph.left + ' · noch ' + Math.floor(rem / 60) + ':' + pad2(rem % 60); sc = cfg.gd.Bild ? ph.scale : 0.8; du = ph.len; }
  else if (b.done) { lab = 'Schön gemacht'; sub = 'Wie fühlst du dich jetzt?'; sc = 0.85; }
  else { lab = 'Bereit?'; sub = cfg.dur + (cfg.dur === 1 ? ' Minute' : ' Minuten') + ' · tippe auf Start'; }
  const dis = b.run ? 'disabled' : '';
  return `<h1 class="fm h1">Atmen</h1>
  <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${GOALS.map((g) => `<button class="goal" data-act="goal" data-v="${g[0]}" aria-pressed="${cfg.goal === g[0]}" ${dis}><b>${g[1]}</b><small>${g[2]}</small></button>`).join('')}</div>
  <div class="stage"><svg id="bblob" width="260" height="260" viewBox="0 0 260 260" aria-hidden="true" style="transform:scale(${sc});transition-duration:${du}s"><g filter="url(#wc)"><circle cx="130" cy="130" r="92" fill="var(--x1)" opacity="0.92"/><circle cx="112" cy="115" r="58" fill="var(--x2)" opacity="0.75"/><circle cx="150" cy="150" r="40" fill="var(--x3)" opacity="0.7"/></g></svg>
    <div style="position:relative;text-align:center" aria-live="polite"><div class="fm" style="font-size:26px" id="blabel">${lab}</div><div style="font-size:14px;margin-top:2px" class="sub" id="bsub">${sub}</div></div></div>
  ${b.done ? '<button class="pill" data-act="afterBreath" style="align-self:center">Stimmung festhalten</button>' : ''}
  <div><div style="font-size:13px;font-weight:700;margin-bottom:8px">Dauer</div><div class="seg">${DURS.map((d) => `<button class="chip" data-act="dur" data-v="${d}" aria-pressed="${cfg.dur === d}" ${dis}>${d} Min</button>`).join('')}</div></div>
  <div><div style="font-size:13px;font-weight:700;margin-bottom:8px">Anleitung</div><div class="seg">${['Bild', 'Ton', 'Vibration'].map((g) => `<button class="chip" data-act="guide" data-v="${g}" aria-pressed="${!!cfg.gd[g]}">${g}</button>`).join('')}</div></div>
  <button class="primary" data-act="toggleRun">${b.run ? 'Beenden' : b.done ? 'Nochmal' : 'Start'}</button>`;
}
let biv = null, wv = null, actx = null, wlock = null;
function waveStart() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    actx = actx || new AC(); actx.resume && actx.resume();
    const len = actx.sampleRate * 4, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = last * 3.2; }
    const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 280; f.Q.value = 0.6;
    const g = actx.createGain(); g.gain.value = 0.0001;
    src.connect(f); f.connect(g); g.connect(actx.destination); src.start();
    wv = { src, f, g };
  } catch (e) { wv = null; }
}
function wave(nm, len) {
  if (!wv) return; const n = actx.currentTime, up = nm === 'Einatmen', down = nm === 'Ausatmen'; if (!up && !down) return;
  wv.g.gain.cancelScheduledValues(n); wv.f.frequency.cancelScheduledValues(n);
  wv.g.gain.setValueAtTime(wv.g.gain.value, n); wv.f.frequency.setValueAtTime(wv.f.frequency.value, n);
  wv.g.gain.linearRampToValueAtTime(up ? 0.5 : 0.04, n + len); wv.f.frequency.exponentialRampToValueAtTime(up ? 1400 : 260, n + len);
}
function waveStop() { if (!wv) return; try { const n = actx.currentTime; wv.g.gain.cancelScheduledValues(n); wv.g.gain.setValueAtTime(wv.g.gain.value, n); wv.g.gain.linearRampToValueAtTime(0.0001, n + 1.2); wv.src.stop(n + 1.3); } catch (e) {} wv = null; }
function paintBreath() {
  const b = S.ui.b, cfg = bset(), el = $('#bblob'); if (!el) return;
  const ph = phase(cfg.goal, b.t), rem = cfg.dur * 60 - b.t;
  el.style.transitionDuration = ph.len + 's'; el.style.transform = `scale(${cfg.gd.Bild ? ph.scale : 0.8})`;
  $('#blabel').textContent = ph.name; $('#bsub').textContent = ph.left + ' · noch ' + Math.floor(rem / 60) + ':' + pad2(rem % 60);
}
async function startBreath() {
  const b = S.ui.b, cfg = bset();
  b.run = true; b.t = 0; b.done = false; b.start = Date.now();
  render();
  try { if (navigator.wakeLock) wlock = await navigator.wakeLock.request('screen'); } catch (e) {}
  if (cfg.gd.Ton) { waveStart(); const p0 = phase(cfg.goal, 0); wave(p0.name, p0.len); }
  requestAnimationFrame(() => paintBreath());
  clearInterval(biv);
  biv = setInterval(async () => {
    const c = bset(), nt = Math.floor((Date.now() - b.start) / 1000);
    if (nt === b.t) return;
    if (nt >= c.dur * 60) { await finishBreath(); return; }
    if (phase(c.goal, b.t).name !== phase(c.goal, nt).name) {
      if (c.gd.Vibration && navigator.vibrate) navigator.vibrate(35);
      const pn = phase(c.goal, nt); wave(pn.name, pn.left);
    }
    b.t = nt; paintBreath();
  }, 250);
}
function stopBreath(rerender = true) {
  clearInterval(biv); biv = null; waveStop();
  if (wlock) { wlock.release().catch(() => {}); wlock = null; }
  S.ui.b.run = false; S.ui.b.t = 0;
  if (rerender) render();
}
async function finishBreath() {
  const cfg = bset(); stopBreath(false);
  const before = streak();
  const rec = { id: uid(), ts: Date.now(), date: dkey(), goal: cfg.goal, dur: cfg.dur };
  await DB.put('breaths', rec); S.breaths.push(rec);
  S.ui.b.done = true; askPersist();
  const after = streak();
  toast(after > before ? `Tag ${after} deiner Serie` : 'Schön gemacht');
  await checkMilestones();
  if (S.screen === 'breath') render();
}

// ---------- Tagebuch ----------
function openJournal() {
  const k = S.ui.forDate || dkey(), j = S.journal[k];
  if (S.ui.j && S.ui.j.date === k) return;
  if (S.ui.j && S.ui.j.photoUrl) URL.revokeObjectURL(S.ui.j.photoUrl);
  S.ui.j = { date: k, off: 0, free: j ? !!j.free : false, prompt: j ? j.prompt : null, text: j ? j.text || '' : '', three: j ? (j.three || ['', '', '']).slice() : ['', '', ''], hasPhoto: j ? !!j.hasPhoto : false, photoBlob: null, photoUrl: '', photoChanged: false };
  if (j && j.hasPhoto) DB.get('photos', k).then((p) => { if (p && p.blob && S.ui.j && S.ui.j.date === k) { S.ui.j.photoBlob = p.blob; S.ui.j.photoUrl = URL.createObjectURL(p.blob); if (S.screen === 'journal') render(); } });
}
function journal() {
  const j = S.ui.j || (openJournal(), S.ui.j);
  const late = j.date < dkey();
  if (late && !j.free && !j.prompt) j.prompt = pickPrompt().f.text; // Frage für den Nachtrag, ohne die Tagesfrage zu ändern
  const prompt = j.free ? 'Was liegt dir gerade auf dem Herzen?' : (j.prompt || promptFor(j.date));
  const ph = ['Der erste Kaffee in Ruhe', 'Eine liebe Nachricht', 'Sonnenlicht am Nachmittag'];
  return `${late ? `<div class="row" style="gap:8px"><button class="back" data-act="back" aria-label="Zurück">${ICON.back}</button><div><div class="kicker">Nachtrag · ${esc(dayLong(j.date))}</div><h1 class="fm h1">Tagebuch</h1></div></div>` : '<h1 class="fm h1">Tagebuch</h1>'}
  <div class="card"><div class="kicker" style="letter-spacing:.06em">${j.free ? 'Frei schreiben' : 'Impuls des Tages'}</div>
    <div class="fm" style="font-size:21px;line-height:1.3;margin:6px 0 12px">${esc(prompt)}</div>
    <div class="row" style="gap:8px"><button class="pill" data-act="nextPrompt">Andere Frage</button>${j.free ? '' : '<button class="pill" data-act="freeWrite">Frei schreiben</button>'}</div></div>
  <label class="sr" for="jtext">Dein Eintrag</label>
  <textarea id="jtext" class="field" style="border-radius:18px;padding:14px" rows="5" data-bind="j.text" placeholder="Schreib einfach los …">${esc(j.text)}</textarea>
  <div><h2 class="fm h2" style="margin-bottom:10px">Drei schöne Dinge</h2><div style="display:flex;flex-direction:column;gap:8px">
    ${[0, 1, 2].map((i) => `<div class="row" style="gap:10px"><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><g filter="url(#wcs)"><circle cx="14" cy="14" r="11" fill="${MOODS[i + 2][1]}" opacity="0.85"/></g><text x="14" y="18.5" text-anchor="middle" font-size="12" font-weight="700" fill="#3F3A4D">${i + 1}</text></svg>
      <label class="sr" for="three${i}">Schönes Ding ${i + 1}</label><input id="three${i}" class="inp" data-bind="j.three.${i}" value="${esc(j.three[i])}" placeholder="${ph[i]}" enterkeyhint="next"></div>`).join('')}</div></div>
  <div><h2 class="fm h2" style="margin-bottom:10px">Foto des Tages <span style="font-family:Nunito,sans-serif;font-size:13px" class="sub">(optional)</span></h2>
    ${j.photoUrl ? `<div class="photo"><img id="jphoto" alt="Dein Foto des Tages"><button data-act="removePhoto" aria-label="Foto entfernen">×</button></div>` : `<button class="drop" style="width:100%" data-act="pickPhoto">${ICON.cam} Foto machen oder auswählen</button>`}</div>
  <button class="primary" data-act="saveJournal">Speichern</button>`;
}
async function resizePhoto(file) {
  try {
    const bmp = await createImageBitmap(file);
    const max = 1600, s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  } catch (e) { return file; }
}
async function saveJournal() {
  const j = S.ui.j; const before = streak(); const now = Date.now();
  const prompt = j.free ? null : (j.prompt || promptFor(j.date));
  const rec = { date: j.date, prompt, free: j.free, text: j.text.trim(), three: j.three.map((x) => x.trim()), hasPhoto: !!j.photoBlob, updated: now, created: (S.journal[j.date] && S.journal[j.date].created) || now };
  if (!journalHas(rec)) { toast('Schreib erst ein paar Worte'); return; }
  if (j.photoChanged) { if (j.photoBlob) await DB.put('photos', { date: j.date, blob: j.photoBlob }); else await DB.del('photos', j.date); }
  await DB.put('journal', rec); S.journal[j.date] = rec; j.prompt = prompt; j.photoChanged = false;
  askPersist();
  const after = streak();
  toast(after > before ? `Gespeichert · Tag ${after} deiner Serie` : 'Eintrag gespeichert');
  await checkMilestones();
  const late = j.date < dkey() ? j.date : null;
  if (late) S.ui.j = null;
  backTo(late);
}

// ---------- Verlauf ----------
function cal() {
  const u = S.ui, y = u.calY, m = u.calM, today = dkey();
  const first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  let cells = ''; for (let i = 0; i < lead; i++) cells += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const k = y + '-' + pad2(m + 1) + '-' + pad2(d), v = dayMood(k), act = v || journalHas(S.journal[k]) || S.breaths.some((b) => b.date === k);
    const col = v ? MOODS[v - 1][1] : act ? '#E9DCCB' : null;
    cells += `<button class="day ${col ? 'has' : ''} ${k === today ? 'today' : ''}" data-act="sel" data-v="${k}" aria-pressed="${u.sel === k}" aria-label="${d}. ${MONTHS[m]}${v ? ', ' + MOODS[v - 1][0] : ''}">
      ${col ? `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><g filter="url(#wcs)"><circle cx="20" cy="20" r="${13 + ((d * 7) % 4)}" fill="${col}" opacity="0.85"/></g></svg>` : ''}${k === today ? '<span class="ring"></span>' : ''}<span class="n">${d}</span></button>`;
  }
  const isFuture = (yy, mm) => yy > new Date().getFullYear() || (yy === new Date().getFullYear() && mm > new Date().getMonth());
  const nm = m === 11 ? [y + 1, 0] : [y, m + 1];
  let h = `<h1 class="fm h1">Verlauf</h1>
  <div class="card" style="border-radius:24px;padding:16px 12px">
    <div class="row" style="justify-content:space-between;margin:0 0 6px"><button class="back" style="margin:0" data-act="month" data-v="-1" aria-label="Voriger Monat">${ICON.prev}</button>
      <div style="font-weight:700;font-size:15px">${MONTHS[m]} ${y}</div>
      <button class="back" style="margin:0" data-act="month" data-v="1" aria-label="Nächster Monat" ${isFuture(nm[0], nm[1]) ? 'disabled style="margin:0;opacity:.3"' : ''}>${ICON.next}</button></div>
    <div class="calgrid">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => `<div class="wd">${w}</div>`).join('')}${cells}</div>
    <div class="legend">${MOODS.map((x) => `<span><i style="background:${x[1]}"></i>${x[0]}</span>`).join('')}</div></div>`;
  h += dayDetail(u.sel) + onThisDay(u.sel) + weekCard() + yearCard();
  return h;
}
function dayLabel(k) { const d = dparse(k); return d.getDate() + '. ' + MONTHS[d.getMonth()]; }
function dayLong(k) { return dparse(k).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }); }
function lateButtons(k) {
  if (!k || k >= dkey()) return '';
  return `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="pill" data-act="lateMood" data-v="${k}">Stimmung nachtragen</button><button class="pill" data-act="lateJournal" data-v="${k}">${journalHas(S.journal[k]) ? 'Tagebuch ergänzen' : 'Tagebuch nachtragen'}</button></div>`;
}
function dayDetail(k) {
  if (!k) return '';
  const ms = moodsOn(k), j = S.journal[k], bs = S.breaths.filter((b) => b.date === k);
  if (!ms.length && !journalHas(j) && !bs.length) return k > dkey() ? '' : `<div class="card"><h2 class="fm h2">${k === dkey() ? 'Heute' : dayLabel(k)}</h2><p class="sub" style="font-size:14px;margin:6px 0 12px">Für diesen Tag gibt es keinen Eintrag.</p>${lateButtons(k)}</div>`;
  let h = `<div class="card" style="display:flex;flex-direction:column;gap:12px"><h2 class="fm h2">${k === dkey() ? 'Heute' : dayLabel(k)}</h2>`;
  ms.forEach((m) => {
    const t = m.late ? 'nachgetragen' : new Date(m.ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    h += `<div class="row" style="align-items:flex-start">${blob(34, 13, MOODS[m.mood - 1][1])}<div style="flex:1;font-size:14px;line-height:1.45"><b>${MOODS[m.mood - 1][0]}</b> <span class="sub">· ${t}</span>
      ${(m.feel || []).length ? `<div class="sub">${m.feel.map(esc).join(' · ')}</div>` : ''}${(m.fac || []).length ? `<div class="sub">Einfluss: ${m.fac.map(esc).join(', ')}</div>` : ''}${m.note ? `<div style="margin-top:2px">${esc(m.note)}</div>` : ''}</div></div>`;
  });
  if (journalHas(j)) {
    h += `<div style="font-size:14px;line-height:1.5">${j.prompt ? `<div class="kicker" style="margin-bottom:2px">${esc(j.prompt)}</div>` : ''}${j.text ? `<div style="white-space:pre-line">${esc(j.text)}</div>` : ''}
      ${thingsOf(k).length ? `<div style="margin-top:6px"><b>Schöne Dinge:</b> ${thingsOf(k).map(esc).join(' · ')}</div>` : ''}</div>${j.hasPhoto ? '<img class="thumb" id="dayphoto" alt="Foto des Tages">' : ''}`;
  }
  if (bs.length) h += `<div class="sub" style="font-size:13px">${bs.length === 1 ? 'Einmal' : bs.length + '-mal'} geatmet (${bs.map((b) => GOALS.find((g) => g[0] === b.goal)[1] + ', ' + b.dur + ' Min').join(' · ')})</div>`;
  return h + lateButtons(k) + '</div>';
}
let dayPhotoUrl = '';
function loadDayPhoto() {
  const el = $('#dayphoto'); if (!el) return; const k = S.ui.sel;
  DB.get('photos', k).then((p) => { if (!p || S.ui.sel !== k) return; if (dayPhotoUrl) URL.revokeObjectURL(dayPhotoUrl); dayPhotoUrl = URL.createObjectURL(p.blob); const e2 = $('#dayphoto'); if (e2) e2.src = dayPhotoUrl; });
}
function onThisDay(k) {
  if (!k) return '';
  const y0 = +k.slice(0, 4), md = k.slice(4), cards = [];
  for (let y = y0 - 1; y >= y0 - 20; y--) {
    const kk = y + md, v = dayMood(kk), th = thingsOf(kk), w = wordsOf(kk);
    if (!v && !th.length) continue;
    const yrs = y0 - y, col = v ? MOODS[v - 1][1] : '#E9DCCB';
    cards.push(`<div class="card past" style="border-radius:22px"><svg width="110" height="110" viewBox="0 0 110 110" aria-hidden="true"><g filter="url(#wc)"><circle cx="55" cy="55" r="38" fill="${col}" opacity="0.9"/><circle cx="45" cy="45" r="20" fill="${col}" opacity="0.6"/></g></svg>
      <div style="font-size:12px;font-weight:700" class="sub">${y} · vor ${yrs === 1 ? 'einem Jahr' : yrs + ' Jahren'}</div>
      <div class="fm" style="font-size:18px;margin:2px 0 4px">${v ? MOODS[v - 1][0] : 'Ein Eintrag'}</div>
      ${w.length ? `<div style="font-size:13px;margin-bottom:6px" class="sub">${w.slice(0, 3).map(esc).join(' · ')}</div>` : ''}
      ${th.length ? `<div style="font-size:14px;line-height:1.45">${th.map(esc).join(' · ')}</div>` : ''}</div>`);
  }
  if (!cards.length) return `<div class="card"><h2 class="fm h2">An diesem Tag</h2><p class="sub" style="font-size:14px;line-height:1.5;margin-top:6px">Hier erscheinen ab nächstem Jahr deine Einträge vom ${dayLabel(k)} aus den Vorjahren.</p></div>`;
  return `<div><h2 class="fm h2" style="margin:0 2px 10px">An diesem Tag · ${dayLabel(k)}</h2><div style="display:flex;flex-direction:column;gap:10px">${cards.join('')}</div></div>`;
}
function weekCard() {
  const today = dkey(), from = addDays(today, -6), n = name();
  const inW = (k) => k >= from && k <= today;
  const ms = S.moods.filter((m) => inW(m.date)), bs = S.breaths.filter((b) => inW(b.date));
  let things = 0; Object.values(S.journal).forEach((j) => { if (inW(j.date)) things += (j.three || []).filter((x) => x && x.trim()).length; });
  let p;
  if (!ms.length && !bs.length && !things) p = `Diese Woche ist noch leer${cn()}. Ein Tipp auf eine Farbe genügt für den Anfang.`;
  else {
    const parts = [];
    if (ms.length) {
      const days = [...new Set(ms.map((m) => m.date))], cnt = [0, 0, 0, 0, 0, 0];
      days.forEach((k) => cnt[dayMood(k)]++);
      const top = cnt.indexOf(Math.max(...cnt.slice(1)), 1);
      parts.push(`Diese Woche hast du dich meistens <b>${MOODS[top - 1][0].toLowerCase()}</b> gefühlt${cn()}.`);
      let best = null;
      FACTORS.forEach((f) => {
        const w = ms.filter((m) => (m.fac || []).includes(f)), wo = ms.filter((m) => !(m.fac || []).includes(f));
        if (w.length >= 2 && wo.length >= 2) { const d = w.reduce((s, m) => s + m.mood, 0) / w.length - wo.reduce((s, m) => s + m.mood, 0) / wo.length; if (d >= 0.5 && (!best || d > best.d)) best = { f, d }; }
      });
      if (best) parts.push(`An Tagen mit <b>${best.f}</b> war deine Stimmung spürbar höher.`);
      const fc = FACTORS.map((f) => [f, ms.filter((m) => (m.fac || []).includes(f)).length]).sort((a, b) => b[1] - a[1])[0];
      if (fc[1] >= 2 && (!best || best.f !== fc[0])) parts.push(`<b>${fc[0]}</b> hast du ${fc[1] === 2 ? 'zweimal' : fc[1] + '-mal'} als Einfluss markiert.`);
    }
    const bt = bs.length === 0 ? '' : bs.length === 1 ? 'einmal geatmet' : bs.length + '-mal geatmet';
    const tt = things === 0 ? '' : things === 1 ? 'ein schönes Ding festgehalten' : things + ' schöne Dinge festgehalten';
    if (bt || tt) parts.push('Du hast ' + [bt, tt].filter(Boolean).join(' und ') + '.');
    p = parts.join(' ');
  }
  return `<div class="card"><h2 class="fm h2" style="margin-bottom:6px">Deine Woche</h2><p style="font-size:15px;line-height:1.55">${p}</p></div>`;
}
function yearReadyAt(y) { return new Date(y, 11, 31, 12, 0, 0).getTime(); }
function yearReadyNow() {
  const d = new Date(), y = d.getMonth() === 11 ? d.getFullYear() : d.getFullYear() - 1;
  const t = Date.now(); if (t >= yearReadyAt(y) && t < yearReadyAt(y) + 15 * DAY && activeDaysIn(y).length) return y;
  return 0;
}
function yearBlob() { return `<svg class="blob" width="120" height="120" viewBox="0 0 120 120" aria-hidden="true" style="right:-24px;top:-24px"><g filter="url(#wc)"><circle cx="50" cy="60" r="28" fill="#F5C79A" opacity="0.8"/><circle cx="75" cy="50" r="24" fill="#B4D3A8" opacity="0.75"/><circle cx="68" cy="78" r="20" fill="#F2A0B4" opacity="0.75"/></g></svg>`; }
function yearCard() {
  const y = S.ui.calY, ready = Date.now() >= yearReadyAt(y);
  return `<button class="card tile" data-act="openYear" data-y="${y}" style="min-height:0;color:inherit">${yearBlob()}<div class="fm t">Jahresrückblick ${y}</div>
    <div class="s" style="max-width:220px">${ready ? 'Dein Jahr in Farben.' : 'Kommt am 31. Dezember um 12 Uhr.'}</div><div class="go">${ready ? 'Ansehen' : 'Bisher ansehen'}</div></button>`;
}

// ---------- Jahresrückblick ----------
function activeDaysIn(y) { return [...activeSet()].filter((k) => k.startsWith(y + '-')).sort(); }
function yearDots(y, cx = 165, cy = 157, R = 150) {
  const days = activeDaysIn(y), n = days.length; if (!n) return [];
  let seed = 7 + y; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const k = R / Math.sqrt(Math.max(n, 60)), rs = Math.min(1.6, Math.sqrt(365 / Math.max(n, 60)));
  return days.map((d, i) => { const v = dayMood(d), a = i * 2.39996, rr = k * Math.sqrt(i + 0.5); return { x: (cx + rr * Math.cos(a)).toFixed(1), y: (cy + rr * Math.sin(a)).toFixed(1), r: ((6 + rnd() * 3.5) * rs).toFixed(1), c: v ? MOODS[v - 1][1] : '#E9DCCB' }; });
}
function yearStats(y) {
  const days = activeDaysIn(y); let longest = 0, cur = 0, prev = null;
  days.forEach((k) => { cur = prev && addDays(prev, 1) === k ? cur + 1 : 1; longest = Math.max(longest, cur); prev = k; });
  let things = 0; Object.values(S.journal).forEach((j) => { if (j.date.startsWith(y + '-')) things += (j.three || []).filter((x) => x && x.trim()).length; });
  const ms = S.moods.filter((m) => m.date.startsWith(y + '-')), parts = [];
  if (ms.length) {
    const cnt = [0, 0, 0, 0, 0, 0]; [...new Set(ms.map((m) => m.date))].forEach((k) => cnt[dayMood(k)]++);
    const top = cnt.indexOf(Math.max(...cnt.slice(1)), 1);
    parts.push(`Am häufigsten hast du dich <b>${MOODS[top - 1][0].toLowerCase()}</b> gefühlt.`);
    let best = null;
    FACTORS.forEach((f) => { const w = ms.filter((m) => (m.fac || []).includes(f)); if (w.length >= 5) { const a = w.reduce((s, m) => s + m.mood, 0) / w.length; if (!best || a > best.a) best = { f, a }; } });
    if (best) parts.push(`<b>${best.f}</b> hat dir am meisten gutgetan.`);
    let bm = null;
    for (let m = 0; m < 12; m++) { const ks = [...new Set(ms.filter((x) => +x.date.slice(5, 7) === m + 1).map((x) => x.date))]; if (ks.length >= 3) { const a = ks.reduce((s, k) => s + dayMood(k), 0) / ks.length; if (!bm || a > bm.a) bm = { m, a }; } }
    if (bm) parts.push(`Dein hellster Monat war der <b>${MONTHS[bm.m]}</b>.`);
  }
  return { days: days.length, longest, things, text: parts.join(' ') };
}
function year() {
  const y = S.ui.year || new Date().getFullYear(), ready = Date.now() >= yearReadyAt(y), st = yearStats(y), dots = yearDots(y);
  return `<div class="row" style="gap:8px"><button class="back" data-act="back" aria-label="Zurück">${ICON.back}</button><h1 class="fm" style="font-size:26px;font-weight:400">Dein Jahr in Farben</h1></div>
  <div style="font-size:14px;margin-top:-8px" class="sub">${y} · ${st.days === 1 ? 'ein Tag' : st.days + ' Tage'}, jeder ein Farbtupfer.${ready ? '' : ' Vorschau bis heute.'}</div>
  <div style="background:#FBF6EE;border-radius:26px;border:1px solid var(--line);padding:8px;box-shadow:0 10px 30px rgba(0,0,0,.08)">
    <svg role="img" aria-label="Aquarellbild aus allen Stimmungen des Jahres" viewBox="0 0 330 330" style="display:block;width:100%;height:auto"><g filter="url(#wcs)">${dots.map((d) => `<circle cx="${d.x}" cy="${d.y}" r="${d.r}" fill="${d.c}" opacity="0.78"/>`).join('')}</g>
    <text x="165" y="325" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-style="italic" font-size="13" fill="#6B6377">${name() ? 'Für ' + esc(name()) + ', ' : ''}${y}</text></svg></div>
  <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${[[st.days, 'Tage erfasst'], [st.longest, 'längste Serie'], [st.things, 'schöne Dinge']].map((x) => `<div class="card" style="border-radius:18px;padding:12px 8px;text-align:center"><div class="fm" style="font-size:22px">${x[0]}</div><div style="font-size:12px" class="sub">${x[1]}</div></div>`).join('')}</div>
  ${st.text ? `<p style="font-size:15px;line-height:1.55">${st.text}</p>` : ''}
  <button class="primary" data-act="saveYear" ${dots.length ? '' : 'disabled style="opacity:.5"'}>Bild speichern</button>`;
}
async function saveYearImage() {
  const y = S.ui.year, dots = yearDots(y, 540, 520, 470); const W = 1080, H = 1160;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><filter id="f" x="-40%" y="-40%" width="180%" height="180%"><feTurbulence type="fractalNoise" baseFrequency="0.025" numOctaves="3" seed="3"/><feDisplacementMap in="SourceGraphic" scale="24" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1.4"/></filter></defs><rect width="${W}" height="${H}" fill="#FBF6EE"/><g filter="url(#f)">${dots.map((d) => `<circle cx="${d.x}" cy="${d.y}" r="${(d.r * 3.2).toFixed(1)}" fill="${d.c}" opacity="0.78"/>`).join('')}</g></svg>`;
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  try { await document.fonts.load('italic 40px Fraunces'); } catch (e) {}
  ctx.fillStyle = '#6B6377'; ctx.font = 'italic 40px Fraunces, Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText(name() ? `Für ${name()}, ${y}` : String(y), W / 2, H - 50);
  const b = await new Promise((r) => c.toBlob(r, 'image/png'));
  await shareOrDownload(b, `fuer-mich-jahr-${y}.png`, 'Mein Jahr in Farben');
}

// ---------- Einstellungen ----------
function settings() {
  const pin = kv('pin'), bio = kv('bio');
  const lb = kv('lastBackup', 0);
  const lbText = lb ? new Date(lb).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : 'noch keins';
  return `<div class="row" style="gap:8px"><button class="back" data-act="back" aria-label="Zurück">${ICON.back}</button><h1 class="fm" style="font-size:26px;font-weight:400">Für dich eingestellt</h1></div>
  <div class="card"><label for="nm" class="fm h2" style="display:block;margin-bottom:8px">So spricht dich die App an</label>
    <input id="nm" class="inp" style="width:100%" value="${esc(name())}" placeholder="Dein Name oder Kosename" data-act-change="name" autocomplete="off"></div>
  <div class="card"><h2 class="fm h2" style="margin-bottom:6px">Deine Daten</h2>
    <p class="sub" style="margin:0 0 14px;font-size:14px;line-height:1.5">Alles bleibt nur auf diesem Handy. Sichere ab und zu ein Backup, zum Beispiel bei einem neuen Handy.</p>
    <div style="display:flex;flex-direction:column;gap:8px">
      <button class="primary" style="min-height:50px;font-size:15px" data-act="exportBackup">Backup exportieren</button>
      <button class="secondary" data-act="exportClaude">Zum Auswerten exportieren</button>
      <button class="ghost" data-act="pickImport">Backup wiederherstellen</button></div>
    <div class="small" style="margin-top:10px">Letztes Backup: ${lbText}<br>Erinnerung alle 2 Wochen, nur wenn es Neues gibt.<br>„Zum Auswerten“ erstellt eine lesbare Textdatei ohne Fotos, die du z. B. Claude geben kannst. Erst dann verlassen die Daten das Handy.</div></div>
  <div class="card" style="display:flex;flex-direction:column;gap:12px">
    <div class="row"><div style="flex:1"><div style="font-weight:700;font-size:15px">PIN-Sperre</div><div style="font-size:13px" class="sub">Fragt beim Öffnen nach einer PIN.</div></div>
      <button class="switch" role="switch" aria-checked="${!!pin}" aria-label="PIN-Sperre" data-act="togglePin"><span></span></button></div>
    ${pin ? `<div class="row" id="biorow" ${S.bioAvail ? '' : 'hidden'}><div style="flex:1"><div style="font-weight:700;font-size:15px">Mit Fingerabdruck entsperren</div><div style="font-size:13px" class="sub">Die PIN bleibt als Ersatz.</div></div>
      <button class="switch" role="switch" aria-checked="${!!bio}" aria-label="Fingerabdruck" data-act="toggleBio"><span></span></button></div>
      <button class="link" style="align-self:flex-start" data-act="changePin">PIN ändern</button>` : ''}</div>
  ${kv('msgKey') ? '' : `<div class="card row"><div style="flex:1"><div style="font-weight:700;font-size:15px">Einrichten</div><div style="font-size:13px" class="sub">Einmalig mit Passwort. Verschwindet danach.</div></div><button class="pill" data-act="openSetup" style="min-height:44px;font-weight:700">Öffnen</button></div>`}
  <div class="small" style="text-align:center;padding:4px 0 8px">Für mich · Version ${APP_VERSION} · mit Liebe von Robbi</div>`;
}

// ---------- Export / Import ----------
async function shareOrDownload(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
const blobToDataUrl = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
async function exportBackup() {
  toast('Backup wird erstellt …');
  const photos = await DB.all('photos');
  const ph = []; for (const p of photos) ph.push({ date: p.date, data: await blobToDataUrl(p.blob) });
  const keep = ['name', 'custom', 'breath', 'msgs', 'msgState', 'firstUse'];
  const kvOut = {}; keep.forEach((k) => { if (S.kv[k] !== undefined) kvOut[k] = S.kv[k]; });
  const payload = { app: 'Für mich', format: 1, exportiert: new Date().toISOString(), moods: S.moods, journal: Object.values(S.journal), breaths: S.breaths, photos: ph, kv: kvOut };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const ok = await shareOrDownload(blob, `fuer-mich-backup-${dkey()}.json`, 'Für mich – Backup');
  if (ok) { await setKV('lastBackup', Date.now()); await setKV('backupLater', 0); toast('Backup erstellt'); render(); }
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Ergebnis bleibt stehen, bis es weggetippt wird. Ein Toast wäre nach der Rückkehr aus der Dateiauswahl leicht zu übersehen.
function importResult(title, text) {
  sheet(`<h2 class="fm h2">${title}</h2><p style="font-size:15px;line-height:1.5">${text}</p><button class="primary" data-act="closeSheet">Okay</button>`);
}
const NOTHING_CHANGED = 'Auf diesem Handy wurde nichts verändert.';
async function importBackup(file) {
  S.pendingImport = null;
  let txt, data;
  try { txt = await file.text(); } catch (e) { importResult('Datei nicht lesbar', `Das Handy konnte die Datei nicht öffnen. Speichere sie zuerst unter „Downloads“ und wähle sie dort aus. ${NOTHING_CHANGED}`); return; }
  try { data = JSON.parse(txt); } catch (e) { data = null; }
  if (!data || data.app !== 'Für mich' || !Array.isArray(data.moods)) { importResult('Das ist kein Backup', `Wähle die Datei, die mit „fuer-mich-backup“ beginnt. Die Datei „Zum Auswerten“ lässt sich nicht wiederherstellen. ${NOTHING_CHANGED}`); return; }
  const d = new Date(data.exportiert);
  const when = isNaN(d) ? '' : ` vom <b>${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}</b>`;
  const n = data.moods.length + (data.journal || []).length + (data.breaths || []).length;
  if (!n) { importResult('Das Backup ist leer', `Das Backup${when} enthält keine Einträge. ${NOTHING_CHANGED}`); return; }
  const here = totalEntries();
  sheet(`<h2 class="fm h2">Backup wiederherstellen?</h2>
    <p style="font-size:15px;line-height:1.5">Das Backup${when} hat ${plural(n, 'Eintrag', 'Einträge')}. ${here ? `Was schon auf diesem Handy ist (${plural(here, 'Eintrag', 'Einträge')}), bleibt erhalten und wird mit dem Backup zusammengeführt.` : 'Auf diesem Handy sind noch keine Einträge.'}</p>
    <button class="primary" data-act="doImport">Ja, wiederherstellen</button><button class="ghost" data-act="closeSheet">Abbrechen</button>`);
  S.pendingImport = data;
}
// Führt das Backup mit den Einträgen auf dem Handy zusammen. Liefert nur, was neu gespeichert werden muss; gelöscht wird nichts.
function mergeBackup(d) {
  const stamp = (x) => x.updated || x.ts || 0;
  const fresh = (mine, theirs) => { const by = new Map(mine.map((x) => [x.id, x])); return theirs.filter((x) => !by.has(x.id) || stamp(x) > stamp(by.get(x.id))); };
  const journal = [], photoDays = new Set(); // photoDays: Tage, an denen das Foto aus dem Backup gilt
  (d.journal || []).forEach((b) => {
    const a = S.journal[b.date];
    if (!journalHas(a)) { journal.push(b); photoDays.add(b.date); return; }
    if (!journalHas(b)) return;
    if (a.created === b.created) { if (b.updated > a.updated) { journal.push(b); photoDays.add(b.date); } return; } // derselbe Eintrag: neuere Fassung
    // Am selben Tag auf zwei Geräten geschrieben: beides behalten.
    const at = (a.text || '').trim(), bt = (b.text || '').trim();
    const three = [...new Set([...(a.three || []), ...(b.three || [])].filter((x) => x && x.trim()))];
    while (three.length < 3) three.push('');
    if (!a.hasPhoto) photoDays.add(b.date);
    journal.push(Object.assign({}, a, { prompt: at ? a.prompt : b.prompt, free: at ? a.free : b.free, text: !bt || at.includes(bt) ? at : [at, bt].filter(Boolean).join('\n\n'), three, hasPhoto: !!(a.hasPhoto || b.hasPhoto), updated: Math.max(a.updated || 0, b.updated || 0) }));
  });
  const k = Object.assign({}, d.kv);
  if (kv('msgKey')) delete k.msgs; // schon eingerichtet: Nachrichten auf dem Handy sind aktueller
  if (k.firstUse && kv('firstUse') < k.firstUse) delete k.firstUse;
  if (k.custom) k.custom = [...new Set([...kv('custom', []), ...k.custom])];
  const here = kv('msgState');
  if (k.msgState && here) {
    const seen = new Set();
    const history = [...(k.msgState.history || []), ...(here.history || [])].filter((x) => { const id = x.date + '|' + x.text; if (seen.has(id)) return false; seen.add(id); return true; }).sort((x, y) => String(x.date).localeCompare(String(y.date)));
    k.msgState = Object.assign({}, k.msgState, { history, done: [...new Set([...(k.msgState.done || []), ...(here.done || [])])], today: here.today, todayDate: here.todayDate });
  }
  k.lastBackup = kv('lastBackup', 0) || (totalEntries() ? 0 : Date.now()); // eigene Einträge gelten weiter als ungesichert
  return { moods: fresh(S.moods, d.moods), breaths: fresh(S.breaths, d.breaths || []), journal, photoDays, kv: Object.keys(k).map((n) => ({ k: n, v: k[n] })) };
}
async function doImport() {
  const d = S.pendingImport; S.pendingImport = null; if (!d) return;
  sheet('<h2 class="fm h2">Wird wiederhergestellt …</h2>');
  let lost = 0;
  try {
    // Fotos zuerst umwandeln, dann alles in einem Schritt speichern: Geht etwas schief, bleibt alles wie vorher.
    const m = mergeBackup(d), photos = [], own = new Set((await DB.all('photos')).map((p) => p.date));
    for (const p of d.photos || []) {
      if (own.has(p.date) && !m.photoDays.has(p.date)) continue;
      try { photos.push({ date: p.date, blob: await (await fetch(p.data)).blob() }); } catch (e) { lost++; }
    }
    await DB.putAll({ moods: m.moods, journal: m.journal, breaths: m.breaths, photos, kv: m.kv });
  } catch (e) {
    console.warn('Wiederherstellen fehlgeschlagen', e);
    importResult('Das hat nicht geklappt', `Das Backup konnte nicht übernommen werden. ${NOTHING_CHANGED}`); return;
  }
  await load(); S.ui.j = null; go('home');
  importResult('Backup wiederhergestellt', `Auf diesem Handy sind jetzt: ${plural(S.moods.length, 'Stimmung', 'Stimmungen')}, ${plural(Object.keys(S.journal).length, 'Tagebucheintrag', 'Tagebucheinträge')} und ${plural(S.breaths.length, 'Atemübung', 'Atemübungen')}. Du findest alles im Verlauf.${lost ? ` ${plural(lost, 'Foto', 'Fotos')} ${lost === 1 ? 'ließ' : 'ließen'} sich nicht übernehmen.` : ''}`);
}
async function exportClaude() {
  const L = ['# Für mich – meine Einträge', '', 'Hinweis an Claude: Das sind meine persönlichen Stimmungs- und Tagebucheinträge. Bitte hilf mir, sie liebevoll und ohne Diagnosen auszuwerten.', '', 'Vorschläge, was ich fragen könnte:', '- Was tut mir erkennbar gut?', '- Wie hat sich meine Stimmung über die Monate entwickelt?', '- Welche schönen Dinge tauchen immer wieder auf?', '', 'Stimmungsskala: 1 Unwohl, 2 Bedrückt, 3 Okay, 4 Gut, 5 Prima.', '', '## Einträge', ''];
  const dates = [...activeSet()].sort();
  dates.forEach((k) => {
    const d = dparse(k);
    L.push('### ' + d.toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }));
    moodsOn(k).forEach((m) => {
      const t = m.late ? 'nachgetragen' : new Date(m.ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      let s = `- ${t} Stimmung: ${MOODS[m.mood - 1][0]} (${m.mood}/5)`;
      if ((m.feel || []).length) s += ` · Gefühle: ${m.feel.join(', ')}`;
      if ((m.fac || []).length) s += ` · Einfluss: ${m.fac.join(', ')}`;
      L.push(s); if (m.note) L.push(`  Notiz: ${m.note.replace(/\n+/g, ' ')}`);
    });
    const j = S.journal[k];
    if (journalHas(j)) {
      if (j.text) L.push(`- Tagebuch${j.prompt ? ' (Frage: „' + j.prompt + '“)' : ''}: ${j.text.replace(/\n+/g, ' ')}`);
      const th = thingsOf(k); if (th.length) L.push(`- Drei schöne Dinge: ${th.join(' · ')}`);
    }
    S.breaths.filter((b) => b.date === k).forEach((b) => L.push(`- Atemübung: ${GOALS.find((g) => g[0] === b.goal)[1]}, ${b.dur} Min`));
    L.push('');
  });
  await shareOrDownload(new Blob([L.join('\n')], { type: 'text/markdown' }), `fuer-mich-auswertung-${dkey()}.md`, 'Für mich – zum Auswerten');
  toast('Textdatei erstellt');
}

// ---------- Sheet ----------
function sheet(html) { const s = $('#sheet'); s.innerHTML = `<div class="panel" role="dialog" aria-modal="true">${html}</div>`; s.hidden = false; }
function closeSheet() { const s = $('#sheet'); s.hidden = true; s.innerHTML = ''; }
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

// Nachrichten liegen verschlüsselt in data/nachrichten.enc.json (AES-GCM, Schlüssel per PBKDF2 aus dem Passwort).
// Das Passwort wird einmalig beim Einrichten (#einrichten) eingegeben; danach liegt nur der abgeleitete Schlüssel lokal.
async function fetchEnc() { try { const r = await fetch('data/nachrichten.enc.json', { cache: 'no-cache' }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; } }
async function deriveKey(pass, enc) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(enc.salt), iterations: enc.iter }, base, 256);
  return b64(bits);
}
async function decryptEnc(enc, rawKey) {
  const key = await crypto.subtle.importKey('raw', unb64(rawKey), 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, key, unb64(enc.data));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function applyPayload(pl) {
  const msgs = Object.assign(parseMessages(pl.robbi || ''), pl.mausi ? parseAny(JSON.stringify(pl.mausi)) : {});
  await setKV('msgs', Object.assign({ random: [], special: [], milestones: [], mausi: [] }, msgs));
  if (pl.kind && pl.kind !== kv('kind')) { await setKV('kind', pl.kind); await loadPrompts(); }
  if (pl.name && !kv('name')) await setKV('name', pl.name);
}
async function syncMessages() {
  const k = kv('msgKey'); if (!k) return;
  const enc = await fetchEnc(); if (!enc || enc.data === kv('msgEncSeen')) return;
  try { await applyPayload(await decryptEnc(enc, k)); await setKV('msgEncSeen', enc.data); } catch (e) { console.warn('Nachrichten-Update fehlgeschlagen', e); if (e && e.name === 'OperationError') await setKV('msgKey', null); /* neues Passwort/Salz: Einrichten wieder möglich */ }
}
function robbiSheet() {
  if (kv('msgKey')) return;
  sheet(`<h2 class="fm h2">Einrichten</h2>
    <p style="font-size:14px;line-height:1.5" class="sub">Einmalig. Danach ist diese Seite nicht mehr erreichbar.</p>
    <label for="msgpass" class="lbl">Passwort</label>
    <input id="msgpass" class="inp" type="password" autocomplete="off" style="width:100%">
    <button class="primary" data-act="unlockMsgs">Einrichten</button>
    <button class="ghost" data-act="closeSheet">Später</button>`);
}
async function unlockMsgs() {
  const pass = ($('#msgpass') || {}).value || ''; if (!pass) return;
  const enc = await fetchEnc(); if (!enc) { toast('Keine Nachrichten gefunden'); return; }
  try {
    const k = await deriveKey(pass, enc), pl = await decryptEnc(enc, k);
    await setKV('msgKey', k); await applyPayload(pl); await setKV('msgEncSeen', enc.data);
    const ms = msgStateGet(); if (ms.todayDate === dkey() && !(ms.today || []).some((x) => x.opened)) { ms.todayDate = null; await setKV('msgState', ms); }
    await ensureDailyMessage();
    closeSheet(); toast('Alles eingerichtet'); go('home');
  } catch (e) { toast('Das Passwort stimmt nicht'); }
}
function parseAny(txt) {
  const t = (txt || '').trim();
  if (t.startsWith('{')) {
    try { const d = JSON.parse(t); if (Array.isArray(d.nachrichten)) return { mausi: d.nachrichten.filter((x) => x && x.text).map((x) => ({ id: x.id, text: x.text, art: x.art || 'spruch', kontext: x.kontext || null, stand: x.stand || null })) }; } catch (e) {}
    return {};
  }
  return parseMessages(t);
}
function msgHistorySheet() {
  const hs = (kv('msgState', {}).history || []).slice().reverse();
  sheet(`<h2 class="fm h2">Für dich dagelassen</h2>${hs.map((x) => `<div class="card">${msgBody(x, false)}<div class="small">${dayLabel(x.date)} ${x.date.slice(0, 4)}</div></div>`).join('')}<button class="ghost" data-act="closeSheet">Schließen</button>`);
}

// ---------- PIN & Fingerabdruck ----------
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function hashPin(pin, salt) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin)); return b64(d); }
let lockInput = '', lockMode = null, lockFirst = '', hiddenAt = 0;
function lockScreen(mode) {
  lockMode = mode; lockInput = ''; lockFirst = '';
  const el = $('#lock'); el.hidden = false; paintLock();
  if (mode === 'unlock' && kv('bio')) setTimeout(bioUnlock, 300);
}
function paintLock(msg) {
  const el = $('#lock'), title = lockMode === 'unlock' ? 'Für mich' : lockMode === 'set2' ? 'PIN wiederholen' : 'Neue PIN (4 Ziffern)';
  el.innerHTML = `<div class="fm" style="font-size:30px">${title}</div><div class="sub" style="font-size:14px;min-height:20px" aria-live="polite">${msg || (lockMode === 'unlock' ? `Schön, dass du da bist${cn()}.` : lockMode === 'set1' ? 'Merk sie dir gut. Ohne PIN kommt niemand an deine Einträge.' : '')}</div>
    <div class="dots" id="ldots">${[0, 1, 2, 3].map((i) => `<i class="${i < lockInput.length ? 'on' : ''}"></i>`).join('')}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-pin="${n}">${n}</button>`).join('')}
      ${lockMode === 'unlock' && kv('bio') ? `<button class="bare" data-pin="bio" aria-label="Mit Fingerabdruck entsperren">${ICON.finger}</button>` : lockMode !== 'unlock' ? '<button class="bare" data-pin="cancel">Abbrechen</button>' : '<span></span>'}
      <button data-pin="0">0</button><button class="bare" data-pin="del" aria-label="Löschen">⌫</button></div>`;
}
async function pinKey(k) {
  if (k === 'bio') return bioUnlock();
  if (k === 'cancel') { $('#lock').hidden = true; render(); return; }
  if (k === 'del') { lockInput = lockInput.slice(0, -1); paintLock(); return; }
  if (lockInput.length >= 4) return;
  lockInput += k; paintLock();
  if (lockInput.length < 4) return;
  if (lockMode === 'unlock') {
    const p = kv('pin');
    if (p && (await hashPin(lockInput, p.salt)) === p.hash) { $('#lock').hidden = true; lockInput = ''; }
    else { lockInput = ''; paintLock('Das war nicht die richtige PIN.'); $('#ldots').classList.add('shake'); }
  } else if (lockMode === 'set1') { lockFirst = lockInput; lockInput = ''; lockMode = 'set2'; paintLock(); }
  else if (lockMode === 'set2') {
    if (lockInput !== lockFirst) { lockInput = ''; lockMode = 'set1'; paintLock('Die PINs waren verschieden. Noch einmal.'); return; }
    const salt = b64(crypto.getRandomValues(new Uint8Array(12)));
    await setKV('pin', { salt, hash: await hashPin(lockInput, salt) });
    $('#lock').hidden = true; toast('PIN-Sperre ist an'); render();
  }
}
async function bioEnable() {
  try {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Für mich' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: name() || 'ich', displayName: name() || 'ich' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000, attestation: 'none' } });
    await setKV('bio', { id: b64(cred.rawId) }); toast('Fingerabdruck ist an');
  } catch (e) { toast('Fingerabdruck hat nicht geklappt'); }
  render();
}
async function bioUnlock() {
  const bio = kv('bio'); if (!bio || $('#lock').hidden) return;
  try {
    await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64(bio.id) }], userVerification: 'required', timeout: 60000 } });
    $('#lock').hidden = true; lockInput = '';
  } catch (e) { /* PIN bleibt */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); if (S.ui.b.run) { /* läuft weiter */ } return; }
  if (kv('pin') && hiddenAt && Date.now() - hiddenAt > 60000 && $('#lock').hidden) lockScreen('unlock');
  if (dkey() !== S.lastDay) { S.lastDay = dkey(); S.ui.j = null; ensureDailyMessage().then(() => { if (S.screen === 'home') render(); }); }
  else if (S.screen === 'home' || S.screen !== 'breath') render();
});

// ---------- Ereignisse ----------
document.addEventListener('click', async (e) => {
  const pinb = e.target.closest('[data-pin]'); if (pinb) { pinKey(pinb.dataset.pin); return; }
  const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act, v = a.dataset.v, u = S.ui;
  const toggleIn = (arr, x) => { const i = arr.indexOf(x); if (i >= 0) arr.splice(i, 1); else arr.push(x); };
  switch (act) {
    case 'back': history.length > 1 ? history.back() : go('home'); break;
    case 'quickMood': u.mood = +v; go('mood'); break;
    case 'pickMood': u.mood = +v; render(); break;
    case 'feel': toggleIn(u.feel, v); a.setAttribute('aria-pressed', u.feel.includes(v)); break;
    case 'fac': toggleIn(u.fac, v); a.setAttribute('aria-pressed', u.fac.includes(v)); break;
    case 'addWord': addWord(); break;
    case 'saveMood': saveMood(); break;
    case 'quickBreath': { const c = bset(); c.goal = S.tod === 'abend' ? 'sleep' : 'calm'; c.dur = S.tod === 'abend' ? 5 : 3; await setKV('breath', c); u.b.done = false; go('breath'); break; }
    case 'goal': { const c = bset(); c.goal = v; await setKV('breath', c); u.b.done = false; render(); break; }
    case 'dur': { const c = bset(); c.dur = +v; await setKV('breath', c); u.b.done = false; render(); break; }
    case 'guide': { const c = bset(); c.gd = Object.assign({}, c.gd, { [v]: !c.gd[v] }); await setKV('breath', c); if (v === 'Ton' && u.b.run) { if (c.gd.Ton) { waveStart(); const p = phase(c.goal, u.b.t); wave(p.name, p.left); } else waveStop(); } a.setAttribute('aria-pressed', !!c.gd[v]); if (u.b.run) paintBreath(); break; }
    case 'toggleRun': if (u.b.run) stopBreath(); else startBreath(); break;
    case 'afterBreath': u.mood = 0; go('mood'); break;
    case 'nextPrompt': if (u.j.date < dkey()) { u.j.free = false; u.j.prompt = pickPrompt().f.text; render(); break; } u.j.free = false; u.j.prompt = null; nextPrompt(u.j.date); render(); break;
    case 'freeWrite': u.j.free = true; render(); break;
    case 'removePhoto': if (u.j.photoUrl) URL.revokeObjectURL(u.j.photoUrl); u.j.photoUrl = ''; u.j.photoBlob = null; u.j.photoChanged = true; render(); break;
    case 'saveJournal': saveJournal(); break;
    case 'sel': u.sel = v; render(); break;
    case 'lateMood': if (v < dkey()) { u.mood = 0; go('mood', true, v); } break;
    case 'lateJournal': if (v < dkey()) go('journal', true, v); break;
    case 'month': { let m = u.calM + +v, y = u.calY; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } u.calM = m; u.calY = y; const k = y + '-' + pad2(m + 1) + '-01'; u.sel = dkey().slice(0, 7) === k.slice(0, 7) ? dkey() : k; render(); break; }
    case 'openYear': u.year = +a.dataset.y; go('year'); break;
    case 'saveYear': saveYearImage(); break;
    case 'openMemory': { const d = new Date(); u.calY = d.getFullYear(); u.calM = d.getMonth(); u.sel = dkey(); go('cal'); break; }
    case 'openMsg': { const ms = msgStateGet(), m = ms.today[+v]; if (!m) break; m.opened = true; ms.history = (ms.history || []).concat({ date: m.date, text: m.text, from: m.from, art: m.art, kontext: m.kontext, stand: m.stand }); await setKV('msgState', ms); render(); break; }
    case 'msgHistory': msgHistorySheet(); break;
    case 'backupLater': await setKV('backupLater', Date.now() + 3 * DAY); toast('Ich erinnere dich in 3 Tagen'); render(); break;
    case 'exportBackup': exportBackup(); break;
    case 'exportClaude': exportClaude(); break;
    case 'pickImport': $('#importfile').click(); break;
    case 'pickPhoto': $('#tagesfoto').click(); break;
    case 'doImport': doImport(); break;
    case 'closeSheet': closeSheet(); break;
    case 'togglePin': if (kv('pin')) { await setKV('pin', null); await setKV('bio', null); toast('PIN-Sperre ist aus'); render(); } else lockScreen('set1'); break;
    case 'changePin': lockScreen('set1'); break;
    case 'toggleBio': if (kv('bio')) { await setKV('bio', null); render(); } else bioEnable(); break;
    case 'unlockMsgs': unlockMsgs(); break;
    case 'openSetup': robbiSheet(); break;
      }
});
function addWord() {
  const u = S.ui, w = (u.draft || '').trim().toLowerCase(); if (!w) return;
  const c = kv('custom', []); if (!c.includes(w) && !FEELINGS.includes(w)) setKV('custom', c.concat(w));
  if (!u.feel.includes(w)) u.feel.push(w); u.draft = ''; render();
}
document.addEventListener('input', (e) => {
  const b = e.target.dataset && e.target.dataset.bind; if (!b) return;
  if (b === 'draft') S.ui.draft = e.target.value;
  else if (b === 'note') S.ui.note = e.target.value;
  else if (b === 'j.text') S.ui.j.text = e.target.value;
  else if (b.startsWith('j.three.')) S.ui.j.three[+b.slice(8)] = e.target.value;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'ownword') { e.preventDefault(); addWord(); setTimeout(() => { const i = $('#ownword'); if (i) i.focus(); }, 0); } });
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.actChange === 'kind') { await setKV('kind', t.value.trim()); await loadPrompts(); toast('Gespeichert'); return; }
  if (t.dataset.actChange === 'name') { await setKV('name', t.value.trim()); toast('Gespeichert'); return; }
  const f = t.dataset.file; if (!f || !t.files || !t.files[0]) return;
  const file = t.files[0]; t.value = '';
  if (f === 'photo') { const b = await resizePhoto(file); const j = S.ui.j; if (j.photoUrl) URL.revokeObjectURL(j.photoUrl); j.photoBlob = b; j.photoUrl = URL.createObjectURL(b); j.photoChanged = true; render(); }
  if (f === 'import') importBackup(file);
});

let persistAsked = false;
function askPersist() { if (persistAsked || !navigator.storage || !navigator.storage.persist) return; persistAsked = true; navigator.storage.persist().catch(() => {}); }

// ---------- Start ----------
async function start() {
  applyTheme();
  await load();
  await loadPrompts();
  S.lastDay = dkey();
  await syncMessages();
  await ensureDailyMessage();
  try { S.bioAvail = !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { S.bioAvail = false; }
  const p = new URLSearchParams(location.search), target = p.get('go'), wantRobbi = /einrichten/i.test(location.hash + location.search);
  history.replaceState({ screen: 'home' }, '', location.pathname);
  if (['mood', 'breath', 'journal', 'cal'].includes(target)) { go(target); } else render();
  if (kv('pin')) lockScreen('unlock');
  if (wantRobbi) robbiSheet();
  window.addEventListener('hashchange', () => { if (/einrichten/i.test(location.hash)) { history.replaceState(history.state, '', location.pathname); robbiSheet(); } });
  setInterval(() => { const t = todOf(); if (t !== S.tod && S.screen !== 'breath') render(); }, 60000);
  if ('serviceWorker' in navigator) {
    // Neue Version übernehmen: Sobald ein neuer Service Worker die Kontrolle hat, einmal neu laden.
    const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !S.ui.b.run) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
}
start();
})();
