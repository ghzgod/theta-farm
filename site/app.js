import {
  chanceItm, daysTo, fmtPct, fmtStrike, fmtUsd, niceStep, pickDefaultStrike, snapPrice, priceStep, trade, xRange,
} from './lib/options.js';

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (v, o = {}) => fmtUsd(v, { cents: true, ...o });
const num = (v) => +(+v).toFixed(2);

const ICONS = {
  chev: '<path d="m6 9 6 6 6-6"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4m0 4h.01"/>',
  trash: '<path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  sort: '<path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
};
const icon = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

const dfmt = (o) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o });
const fDay = dfmt({ weekday: 'short', month: 'short', day: 'numeric' });
const fDayYear = dfmt({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const fShort = dfmt({ month: 'short', day: 'numeric' });
const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const expDay = (s) => fDay.format(at(s));
const expShort = (s) => fShort.format(at(s));
const fAsOf = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } },
};

/* ---------- state ---------- */
const DEFAULT_SORT = { key: 'strike', dir: 'asc' };
let state = { ticker: 'AAPL', side: 'call', own: true, basis: null, exp: null, strike: null, price: null, sort: { ...DEFAULT_SORT } };
let index = null;       // index.json
let data = null;        // current ticker JSON
let status = 'loading'; // loading | ready | error
let loadToken = 0;
const cache = {};

function parseHash() {
  const h = location.hash.replace(/^#/, '');
  if (!h) return null;
  const q = new URLSearchParams(h);
  if (!q.get('t')) return null;
  const o = { ticker: q.get('t').toUpperCase() };
  if (q.get('s') === 'put' || q.get('s') === 'call') o.side = q.get('s');
  if (q.get('e')) o.exp = q.get('e');
  if (q.get('k')) o.strike = +q.get('k');
  if (q.has('own')) o.own = q.get('own') === '1';
  if (q.get('b')) o.basis = +q.get('b');
  if (q.get('p')) o.price = +q.get('p');
  return o;
}

function initState() {
  const ls = store.get('tf-state', null) || {};
  const hash = parseHash();
  const sort = ls.sort && ls.sort.key ? ls.sort : { ...DEFAULT_SORT };
  state = hash ? { ...state, sort, ...hash } : { ...state, ...ls, sort };
}

let persistTimer = 0;
let lastHash = location.hash;
function persist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(doPersist, 120);
}
function doPersist() {
  {
    store.set('tf-state', state);
    const q = new URLSearchParams({ t: state.ticker, s: state.side });
    if (state.exp) q.set('e', state.exp);
    if (state.strike != null) q.set('k', String(num(state.strike)));
    if (state.side === 'call') { q.set('own', state.own ? '1' : '0'); if (state.basis) q.set('b', String(num(state.basis))); }
    if (state.price != null) q.set('p', String(num(state.price)));
    try { history.replaceState(null, '', '#' + q.toString().replace(/%2C/g, ',')); } catch { /* ignore */ }
    lastHash = location.hash;
  }
}

/* ---------- data derivation ---------- */
const spot = () => data.spot;
const exps = () => data.expirations.map((e) => ({ ...e, days: daysTo(e.date) })).filter((e) => e.days >= 1);
const curExp = () => exps().find((e) => e.date === state.exp) || null;

function rowsFor(exp, side) {
  const S = spot();
  const raw = side === 'put' ? exp.puts : exp.calls;
  return raw.filter((r) => r[0] > S * 0.75 && r[0] < S * 1.25);
}
const hasBid = (r) => r[1] != null && r[1] > 0;
function chanceFor(r, exp, side) {
  return chanceItm({ spot: spot(), strike: r[0], iv: r[4], days: exp.days, rate: data.rate, divYield: data.divYield, side });
}
function defaultExp() {
  const list = exps();
  if (!list.length) return null;
  return (list.find((e) => e.days >= 25 && e.days <= 50) || list.find((e) => e.days >= 7) || list[list.length - 1]).date;
}
const defaultPrice = (K, side) => snapPrice(side === 'put' ? K * 0.96 : K * 1.04, spot());

/** Make state consistent with the loaded data. */
function normalize() {
  const S = spot();
  if (!(state.basis > 0)) state.basis = S;
  if (!curExp()) state.exp = defaultExp();
  const exp = curExp();
  let strikeChanged = false;
  if (exp) {
    const rows = rowsFor(exp, state.side).filter(hasBid);
    if (!rows.some((r) => r[0] === state.strike)) {
      state.strike = pickDefaultStrike(rows, state.side, S, (r) => chanceFor(r, exp, state.side));
      if (state.strike == null && rows.length) state.strike = rows[0][0];
      strikeChanged = true;
    }
  } else state.strike = null;
  if (state.strike != null && (strikeChanged || !(state.price >= 0) || state.price == null)) state.price = defaultPrice(state.strike, state.side);
  if (state.strike == null) state.price = null;
  if (!['call', 'put'].includes(state.side)) state.side = 'call';
  state.own = !!state.own;
}

function current() {
  const exp = curExp();
  if (!exp || state.strike == null) return null;
  const row = (state.side === 'put' ? exp.puts : exp.calls).find((r) => r[0] === state.strike);
  if (!row || !hasBid(row)) return null;
  const t = trade({
    side: state.side, own: state.own, basis: state.basis, spot: spot(), strike: row[0], bid: row[1], days: exp.days,
    ticker: data.ticker, expShort: expShort(exp.date),
  });
  return { exp, row, t, chance: chanceFor(row, exp, state.side) };
}

/* ---------- loading ---------- */
async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}

async function loadTicker(opts = {}) {
  const token = ++loadToken;
  status = 'loading';
  data = null;
  renderAll();
  try {
    if (!index) index = await getJSON('data/index.json');
    if (!index.tickers.some((t) => t.ticker === state.ticker)) {
      state.ticker = index.tickers.some((t) => t.ticker === 'AAPL') ? 'AAPL' : index.tickers[0].ticker;
      state.exp = state.strike = state.price = state.basis = null;
    }
    const t = state.ticker;
    const d = cache[t] || (cache[t] = await getJSON(`data/${t}.json`));
    if (token !== loadToken) return;
    data = d;
    status = 'ready';
    normalize();
    if (opts.price != null && state.strike === opts.strike) state.price = opts.price;
    persist();
    renderAll({ scrollSel: true });
  } catch (err) {
    if (token !== loadToken) return;
    delete cache[state.ticker];
    status = 'error';
    renderAll();
  }
}

/* ---------- mutations ---------- */
function changeTicker(t) {
  if (t === state.ticker && status !== 'error') return;
  Object.assign(state, { ticker: t, basis: null, exp: null, strike: null, price: null });
  persist();
  loadTicker();
}
function setSide(side) {
  if (side === state.side || status !== 'ready') return;
  Object.assign(state, { side, strike: null, price: null });
  normalize(); persist(); renderAll({ scrollSel: true });
}
function setOwn(own) {
  state.own = own;
  if (own && !(state.basis > 0)) state.basis = spot();
  persist(); renderOwn(); renderTrade(); renderStrikes();
}
function setBasis(v) {
  state.basis = v; persist(); renderTrade();
}
function setExp(date) {
  state.exp = date;
  normalize();
  persist(); renderAll({ scrollSel: true });
}
function selectStrike(k) {
  if (k === state.strike) return;
  state.strike = k; persist();
  document.querySelectorAll('#strikes tbody tr').forEach((tr) => {
    const on = +tr.dataset.k === k;
    tr.classList.toggle('sel', on);
    if (on) tr.setAttribute('aria-current', 'true'); else tr.removeAttribute('aria-current');
  });
  renderCash(); renderTrade();
}
function setPrice(p, { snap = false } = {}) {
  if (!(p >= 0)) return;
  state.price = snap ? snapPrice(p, spot()) : Math.round(p * 100) / 100;
  persist();
  updateScenario();
}

/* ---------- header, setup ---------- */
function renderHeader() {
  $('#asof').innerHTML = data ? `Prices as of ${esc(fAsOf.format(new Date(data.asOf)))} ET` : '&nbsp;';
}

function renderCombo() {
  const t = index && index.tickers.find((x) => x.ticker === state.ticker);
  const name = t ? esc(t.name) : '';
  const px = data ? usd(data.spot) : t ? usd(t.spot) : '<span class="skel skw"></span>';
  $('#combo').innerHTML = `${icon('search', 16)}<span class="tk">${esc(state.ticker)}</span><span class="nm">${name}</span><span class="px num">${px}</span>${icon('chev', 16)}`;
}

function renderSide() {
  document.querySelectorAll('[data-side]').forEach((b) => {
    const on = b.dataset.side === state.side;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function renderOwn() {
  const put = state.side === 'put';
  $('#own-field').hidden = put;
  $('#cash-field').hidden = !put;
  if (put) return renderCash();
  const T = esc(state.ticker);
  const keepFocus = document.activeElement && document.activeElement.id === 'own-sw';
  $('#own-field').innerHTML = `<button class="switch" id="own-sw" type="button" role="switch" aria-checked="${state.own}"><span class="knob"></span><span>I own 100 ${T} shares</span></button>`
    + (state.own ? `<label class="inline">Price I paid per share<input class="num" id="basis" inputmode="decimal" autocomplete="off" value="${state.basis > 0 ? usd(state.basis) : ''}"></label>` : '');
  if (keepFocus) $('#own-sw').focus();
}

function renderCash() {
  if (state.side !== 'put') return;
  const v = state.strike != null ? fmtUsd(state.strike * 100) : '';
  $('#cash-field').innerHTML = `<span class="lbl">Cash you must hold</span><span class="reading num">${v || '&nbsp;'}</span>`;
}

function renderExps() {
  const box = $('#exps');
  if (status !== 'ready') {
    box.innerHTML = Array.from({ length: 6 }, () => '<div class="exp"><span class="skel sk-line" style="flex:1;height:16px"></span></div>').join('');
    box.setAttribute('aria-busy', 'true');
    return;
  }
  box.removeAttribute('aria-busy');
  box.innerHTML = exps().map((e) => {
    const on = e.date === state.exp;
    return `<label class="exp${on ? ' on' : ''}"><input type="radio" name="exp" value="${e.date}"${on ? ' checked' : ''}><span>${expDay(e.date)}</span><span class="days">${e.days} ${e.days === 1 ? 'day' : 'days'}</span></label>`;
  }).join('');
}

/* ---------- saved scenarios ---------- */
const loadSaved = () => store.get('tf-saved', []);
let confirmIdx = -1;
function renderSaved(focusSel) {
  const list = loadSaved();
  const ul = $('#saved');
  if (!list.length) { ul.innerHTML = '<li class="none">Saved scenarios land here</li>'; return; }
  ul.innerHTML = list.map((s, i) => {
    if (i === confirmIdx) {
      return `<li><span class="ask">Remove?</span><button class="btn-sm danger" type="button" data-yes="${i}">Yes</button><button class="btn-sm" type="button" data-no="${i}">No</button></li>`;
    }
    return `<li><button class="saved-open" type="button" data-open="${i}"><span class="l"><b>${esc(s.label)}</b><span class="muted">${esc(expShort(s.exp))}</span></span><span class="num pos" title="Premium collected">${fmtUsd(s.premium, { sign: true })}</span></button><button class="icon-btn" type="button" data-rm="${i}" aria-label="Remove ${esc(s.label)}" title="Remove">${icon('trash', 16)}</button></li>`;
  }).join('');
  if (focusSel) { const el = $(focusSel, ul); if (el) el.focus(); }
}

function saveScenario() {
  const c = current();
  if (!c) return;
  const tag = state.side === 'put' ? 'put' : state.own ? 'call' : 'naked call';
  const item = {
    ticker: data.ticker, side: state.side, own: state.side === 'call' ? state.own : false, basis: state.basis,
    exp: state.exp, strike: state.strike, price: state.price, premium: c.t.premium,
    label: `${data.ticker} ${fmtStrike(state.strike)} ${tag}`,
  };
  const key = (s) => [s.ticker, s.side, s.own, s.side === 'call' ? s.basis : 0, s.exp, s.strike, s.price].join('|');
  const list = loadSaved().filter((s) => key(s) !== key(item));
  list.unshift(item);
  store.set('tf-saved', list.slice(0, 20));
  renderSaved();
}

async function openSaved(i) {
  const s = loadSaved()[i];
  if (!s) return;
  const sameTicker = s.ticker === state.ticker && data;
  Object.assign(state, { ticker: s.ticker, side: s.side, own: s.own, basis: s.basis, exp: s.exp, strike: s.strike, price: s.price });
  if (sameTicker) {
    const kept = { strike: s.strike, price: s.price };
    normalize();
    if (state.strike === kept.strike) state.price = kept.price;
    persist(); renderAll({ scrollSel: true });
  } else {
    const kept = { strike: s.strike, price: s.price };
    await loadTicker(kept);
  }
}

/* ---------- trade area ---------- */
function skeletonTrade() {
  return '<div class="sk-trade" aria-busy="true" aria-label="Loading prices"><div class="skel sk-head"></div><div class="skel sk-facts"></div><div class="skel panel sk-chart"></div></div>';
}

function errorPanel() {
  return `<section class="panel notice err" role="alert">${icon('alert', 20)}<div><h2>${esc(state.ticker)} prices did not load</h2><p>The price file could not be reached. Check your connection, then try again.</p><button class="btn" type="button" id="retry">${icon('refresh', 16)}Try again</button></div></section>`;
}

function emptyPanel(exp) {
  const kind = state.side === 'put' ? 'puts' : 'calls';
  return `<section class="panel notice">${icon('search', 20)}<div><h2>No bids on ${esc(data.ticker)} ${esc(expShort(exp.date))} ${kind}</h2><p>Nobody is paying for strikes within 25% of ${usd(spot())} on this date. Pick another expiration.</p></div></section>`;
}

function factsHtml(c) {
  const { t } = c;
  const chance = c.chance == null ? 'n/a' : `${Math.round(c.chance * 100)}%`;
  const items = [];
  const premiumNote = t.kind === 'cc' ? `${fmtPct(t.returnPct, { digits: 2 })} of ${fmtUsd(t.capital)}`
    : t.kind === 'put' ? `${fmtPct(t.returnPct, { digits: 2 })} of ${fmtUsd(t.capital)} held` : '';
  items.push(['You collect now', fmtUsd(t.premium), premiumNote, 'pos']);
  items.push(['Chance of assignment', chance, '', '']);
  items.push(['Break-even', usd(t.breakEven), '', '']);
  items.push([t.best.label, fmtUsd(t.best.value, { sign: true }), t.best.pct == null ? '' : fmtPct(t.best.pct, { sign: true }), 'pos']);
  items.push(t.kind === 'nc'
    ? [t.worst.label, 'No limit', '', 'neg']
    : [t.worst.label, fmtUsd(t.worst.value), fmtPct(t.worst.pct, { sign: true }), 'neg']);
  return '<dl class="facts">' + items.map(([a, b, p, cls], i) => `<div class="fact${i === 0 ? ' lead' : ''}"><dt>${esc(a)}</dt><dd><span class="v ${cls}">${esc(b)}</span>${p ? `<span class="pct">${esc(p)}</span>` : ''}</dd></div>`).join('') + '</dl>';
}

let chartDims = '';
function renderTrade() {
  const box = $('#trade');
  if (status === 'loading') { box.innerHTML = skeletonTrade(); return; }
  if (status === 'error') { box.innerHTML = errorPanel(); return; }
  const exp = curExp();
  if (!exp) { box.innerHTML = errorPanel(); return; }
  const c = current();
  if (!c) { box.innerHTML = emptyPanel(exp); return; }
  const T = esc(data.ticker);
  const K = fmtStrike(state.strike);
  const kind = state.side === 'put' ? 'put' : 'call';
  const h1 = `Sell 1 ${T} ${K} ${kind}${c.t.kind === 'nc' ? ', no shares' : ''}`;
  const sub = `Expires ${fDayYear.format(at(exp.date))}, in ${exp.days} ${exp.days === 1 ? 'day' : 'days'}`;
  const warn = c.t.kind === 'nc' ? `<p class="warn">${icon('alert', 16)}Without the shares this is a naked call. The loss has no limit. Fidelity Tier 3 only, never in an IRA.</p>` : '';
  box.innerHTML = `<section class="trade">
<header class="trade-head"><div><h1>${h1}</h1><p class="sub">${sub}</p></div>
<div class="actions"><button class="btn" type="button" id="save">${icon('bookmark', 16)}<span>Save scenario</span></button><button class="btn" type="button" id="copy">${icon('link', 16)}<span>Copy link</span></button></div></header>
${warn}
${factsHtml(c)}
<div class="play"><div class="chart-box"><svg class="chart" id="chart" xmlns="http://www.w3.org/2000/svg"></svg>
<div class="presets" id="presets" role="group" aria-label="Price at expiration"></div></div>
<aside class="story" id="story"></aside></div>
</section>`;
  chartDims = '';
  observeChart();
  updateScenario();
}

/* ---------- scenario: chart, presets, story ---------- */
const DESK = { W: 720, H: 320, PX0: 64, PX1: 704, PY0: 20, PY1: 282, cls: 'desk' };
const PHONE = { W: 360, H: 250, PX0: 62, PX1: 338, PY0: 14, PY1: 214, cls: 'phone' };

function updateScenario() {
  const c = current();
  if (!c || !$('#chart')) return;
  renderChart(c);
  renderPresets();
  renderStory(c);
}

function fmtTick(v) {
  return '$' + (+v.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function renderChart(c) {
  const svg = $('#chart');
  const hadFocus = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('handle');
  const d = svg.clientWidth && svg.clientWidth < 560 ? PHONE : DESK;
  chartDims = d.cls;
  const { W, H, PX1, PY0, PY1 } = d;
  const phone = d.cls === 'phone';
  const S = spot();
  const T = data.ticker;
  const t = c.t;
  const K = state.strike;
  const [xlo, xhi] = xRange(S);
  const vals = [0, t.plAt(xlo), t.plAt(xhi), t.plAt(K)];
  let lo = Math.min(...vals); let hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || 1;
  lo -= pad; hi += pad;
  const sy = (v) => PY0 + ((hi - v) / (hi - lo)) * (PY1 - PY0);
  const zero = sy(0);

  // y ticks first: the left margin grows to fit the widest label.
  const ystep = niceStep(hi - lo, 5);
  const yticks = [];
  for (let i = Math.ceil(lo / ystep - 1e-9); i * ystep <= hi + 1e-9; i++) {
    const v = i * ystep;
    yticks.push([v, v === 0 ? '$0' : phone ? `${v < 0 ? '−' : '+'}$${+(Math.abs(v) / 1000).toFixed(2)}k` : fmtUsd(v, { sign: true })]);
  }
  const PX0 = Math.max(d.PX0, 16 + Math.max(...yticks.map(([, l]) => l.length)) * 7.5);
  const sx = (p) => PX0 + ((p - xlo) / (xhi - xlo)) * (PX1 - PX0);

  const xs = [xlo, ...(K > xlo && K < xhi ? [K] : []), xhi];
  const pts = xs.map((p) => [sx(p), sy(t.plAt(p))]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${pts[0][0].toFixed(1)},${zero.toFixed(1)} ${line} ${pts[pts.length - 1][0].toFixed(1)},${zero.toFixed(1)}`;

  const g = [];
  for (const [v, label] of yticks) {
    const y = sy(v);
    g.push(`<line class="${v === 0 ? 'zero' : 'grid'}" x1="${PX0}" x2="${PX1}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>`);
    g.push(`<text class="ty" x="${PX0 - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${label}</text>`);
  }
  const xstep = niceStep(xhi - xlo, phone ? 4 : 8);
  for (let i = Math.ceil(xlo / xstep - 1e-9); i * xstep <= xhi + 1e-9; i++) {
    const p = i * xstep;
    g.push(`<text class="tx" x="${sx(p).toFixed(1)}" y="${PY1 + 22}" text-anchor="middle">${fmtTick(p)}</text>`);
  }

  const m = [];
  const inX = (p) => p >= xlo && p <= xhi;
  const todayLeft = S <= K;
  const marks = [
    ['today', S, `Today ${usd(S)}`, todayLeft ? 'end' : 'start'],
    ['strike', K, `Strike ${fmtStrike(K)}`, todayLeft ? 'start' : 'end'],
  ];
  for (const [kind, p, label, anchor] of marks) {
    const x = sx(Math.min(Math.max(p, xlo), xhi));
    m.push(`<line class="${kind}" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${PY0}" y2="${PY1}"/>`);
    const dx = anchor === 'end' ? -6 : 6;
    m.push(`<text class="ml" x="${(x + dx).toFixed(1)}" y="${kind === 'today' ? PY0 + 12 : PY1 - 8}" text-anchor="${anchor}">${label}</text>`);
  }
  if (inX(t.breakEven)) {
    const x = sx(t.breakEven);
    m.push(`<circle class="be" cx="${x.toFixed(1)}" cy="${zero.toFixed(1)}" r="4"/>`);
    if (!phone) {
      const end = t.breakEven < K;
      m.push(`<text class="ml" x="${(x + (end ? -8 : 8)).toFixed(1)}" y="${(zero - 8).toFixed(1)}" text-anchor="${end ? 'end' : 'start'}">Break-even ${usd(t.breakEven)}</text>`);
    }
  }
  let arrow = '';
  if (t.kind === 'nc') {
    const [ex, ey] = pts[pts.length - 1];
    arrow = `<path class="arrow" d="M${(ex - 2).toFixed(1)} ${(ey - 8).toFixed(1)} L${(ex + 2).toFixed(1)} ${(ey + 4).toFixed(1)} L${(ex - 10).toFixed(1)} ${(ey + 1).toFixed(1)}"/>`
      + (phone ? '' : `<text class="ml warnl" x="${(ex - 22).toFixed(1)}" y="${(ey + 4).toFixed(1)}" text-anchor="end">Keeps falling as ${esc(T)} rises</text>`);
  }

  const price = state.price;
  const pl = t.plAt(price);
  const hp = Math.min(Math.max(price, xlo), xhi);
  const hx = sx(hp);
  const hy = Math.min(Math.max(sy(t.plAt(hp)), PY0), PY1);
  const tagW = 132;
  let tx = hx + 16 + tagW < PX1 ? hx + 16 : hx - 16 - tagW;
  tx = Math.max(PX0, tx);
  let ty = pl < 0 ? hy + 14 : hy - 54;
  ty = Math.max(PY0, Math.min(ty, PY1 - 44));
  const plTxt = fmtUsd(Math.round(pl), { sign: true });
  const valueText = `${T} at ${usd(price)}, ${pl < 0 ? 'loss' : 'profit'} ${fmtUsd(Math.abs(Math.round(pl)))}`;

  svg.setAttribute('viewBox', `0 0 ${W} ${H + 10}`);
  svg.setAttribute('class', `chart ${d.cls}`);
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', `Profit or loss at expiration by ${T} price`);
  svg.dataset.px0 = PX0; svg.dataset.px1 = PX1; svg.dataset.w = W; svg.dataset.py1 = PY1;
  svg.innerHTML = `<defs>
<clipPath id="cp-up"><rect x="${PX0}" y="${PY0 - 2}" width="${PX1 - PX0}" height="${(zero - PY0 + 2).toFixed(1)}"/></clipPath>
<clipPath id="cp-dn"><rect x="${PX0}" y="${zero.toFixed(1)}" width="${PX1 - PX0}" height="${(PY1 - zero + 2).toFixed(1)}"/></clipPath>
</defs>
<g>${g.join('')}</g>
<polygon points="${area}" fill="url(#hatch-gain)" clip-path="url(#cp-up)"/>
<polygon points="${area}" fill="url(#hatch-loss)" clip-path="url(#cp-dn)"/>
<polyline class="curve" points="${line}"/>
<line class="scen" x1="${hx.toFixed(1)}" x2="${hx.toFixed(1)}" y1="${PY0}" y2="${PY1}"/>
${arrow}
${m.join('')}
<g class="tag"><rect x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${tagW}" height="40" rx="2"/>
<text x="${(tx + 10).toFixed(1)}" y="${(ty + 16).toFixed(1)}" class="tag-a">${esc(T)} at ${usd(price)}</text>
<text x="${(tx + 10).toFixed(1)}" y="${(ty + 32).toFixed(1)}" class="tag-b ${pl < 0 ? 'neg' : 'pos'}">${plTxt}</text></g>
<circle class="handle" cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="8" tabindex="0" role="slider" aria-label="Price at expiration" aria-orientation="horizontal" aria-valuemin="${xlo.toFixed(2)}" aria-valuemax="${xhi.toFixed(2)}" aria-valuenow="${hp.toFixed(2)}" aria-valuetext="${esc(valueText)}"/>`;

  // hide any static label the tag or the handle would cover
  const covers = [{ x: tx, y: ty, w: tagW, h: 40 }, { x: hx - 13, y: hy - 13, w: 26, h: 26 }];
  svg.querySelectorAll('.ml').forEach((el) => {
    const b = el.getBBox();
    if (covers.some((c) => b.x < c.x + c.w && b.x + b.width > c.x && b.y < c.y + c.h && b.y + b.height > c.y)) el.style.opacity = '0';
  });
  if (hadFocus) $('.handle', svg).focus({ preventScroll: true });
}

function renderPresets() {
  const S = spot();
  const box = $('#presets');
  const exp = curExp();
  const list = [['Drops 20%', S * 0.8], [`Stays at ${usd(S)}`, S], ['Rises 20%', S * 1.2]].map(([t, p]) => [t, snapPrice(p, S)]);
  const focusInput = document.activeElement && document.activeElement.id === 'price-in';
  if (!$('#price-in')) {
    box.innerHTML = list.map(([t], i) => `<button class="seg" type="button" data-preset="${i}" aria-pressed="false">${esc(t)}</button>`).join('')
      + `<label class="price-in">Price on ${esc(expShort(exp.date))}<input id="price-in" inputmode="decimal" autocomplete="off"></label>`;
  }
  box.querySelectorAll('[data-preset]').forEach((b) => {
    const on = Math.abs(state.price - list[+b.dataset.preset][1]) < 0.005;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.dataset.price = list[+b.dataset.preset][1];
  });
  if (!focusInput) $('#price-in').value = usd(state.price);
}

function renderStory(c) {
  const o = c.t.outcomeAt(state.price);
  const T = esc(data.ticker);
  const exp = curExp();
  const ledger = o.ledger.map((l) => {
    const cls = l.amount > 0 ? 'pos' : l.amount < 0 ? 'neg' : '';
    return `<li><span>${esc(l.when)}</span><span class="num ${cls}">${fmtUsd(l.amount, { sign: true })}</span><span class="what">${esc(l.text)}</span></li>`;
  }).join('');
  const rc = o.pl < 0 ? 'neg' : 'pos';
  $('#story').innerHTML = `<h2>If ${T} ends at ${usd(state.price)} on ${esc(expShort(exp.date))}</h2>
<p>${esc(o.headline)}</p>
<ol class="ledger">${ledger}</ol>
<p class="result">${esc(o.resultLabel)} <strong class="${rc}">${fmtUsd(Math.round(o.pl), { sign: true })}</strong>${o.pctText ? ` <span class="pct">${esc(o.pctText)}</span>` : ''}</p>
${o.note ? `<p class="muted">${esc(o.note)}</p>` : ''}`;
}

/* chart interaction */
function priceFromEvent(e) {
  const svg = $('#chart');
  const r = svg.getBoundingClientRect();
  const k = +svg.dataset.w / r.width;
  const vx = (e.clientX - r.left) * k;
  const vy = (e.clientY - r.top) * k;
  const px0 = +svg.dataset.px0; const px1 = +svg.dataset.px1;
  return { vx, vy, px0, px1, inside: vx >= px0 - 10 && vx <= px1 + 10 && vy <= +svg.dataset.py1 + 6 };
}
function priceAt(vx, px0, px1) {
  const [xlo, xhi] = xRange(spot());
  const f = Math.min(Math.max((vx - px0) / (px1 - px0), 0), 1);
  return xlo + f * (xhi - xlo);
}
let dragging = false;
document.addEventListener('pointerdown', (e) => {
  const svg = e.target.closest && e.target.closest('#chart');
  if (!svg || e.button) return;
  const r = priceFromEvent(e);
  if (!r.inside) return;
  dragging = true;
  svg.setPointerCapture(e.pointerId);
  e.preventDefault();
  setPrice(priceAt(r.vx, r.px0, r.px1), { snap: true });
  const h = $('.handle', svg); if (h) h.focus({ preventScroll: true });
});
document.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const r = priceFromEvent(e);
  setPrice(priceAt(r.vx, r.px0, r.px1), { snap: true });
});
const endDrag = () => { dragging = false; };
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);

document.addEventListener('keydown', (e) => {
  if (!e.target.classList || !e.target.classList.contains('handle')) return;
  const step = priceStep(spot());
  const [xlo, xhi] = xRange(spot());
  let p = state.price;
  const k = e.key;
  if (k === 'ArrowRight' || k === 'ArrowUp') p += step;
  else if (k === 'ArrowLeft' || k === 'ArrowDown') p -= step;
  else if (k === 'PageUp') p += step * 10;
  else if (k === 'PageDown') p -= step * 10;
  else if (k === 'Home') p = xlo;
  else if (k === 'End') p = xhi;
  else return;
  e.preventDefault();
  setPrice(Math.min(Math.max(p, 0), spot() * 10), { snap: true });
});

let ro;
function observeChart() {
  if (!ro) {
    ro = new ResizeObserver(() => {
      const svg = $('#chart');
      if (!svg || status !== 'ready') return;
      const want = svg.clientWidth < 560 ? 'phone' : 'desk';
      if (want !== chartDims) updateScenario();
    });
  }
  ro.disconnect();
  const cb = $('.chart-box');
  if (cb) ro.observe(cb);
}

/* ---------- strike table ---------- */
const COLS = [
  { key: 'strike', label: 'Strike', num: true },
  { key: 'bid', label: 'You collect', num: true },
  { key: 'chance', label: 'Chance of assignment', num: false },
  { key: 'be', label: 'Break-even', num: true },
  { key: 'ret', label: 'Return', num: true },
  { key: 'ann', label: 'Per year', num: true },
  { key: 'oi', label: 'Open interest', num: true },
];

function tableRows(exp) {
  const side = state.side;
  return rowsFor(exp, side).map((r) => {
    const bid = hasBid(r) ? r[1] : null;
    const S = spot();
    const be = bid == null ? null : side === 'put' ? r[0] - bid : state.own ? state.basis - bid : r[0] + bid;
    const ret = bid == null ? null : side === 'put' ? bid / r[0] : state.own ? bid / S : null;
    return {
      k: r[0], bid, chance: chanceFor(r, exp, side), be, ret,
      ann: ret == null ? null : (ret * 365) / exp.days, oi: r[5],
    };
  });
}

function sortRows(rows) {
  const { key, dir } = state.sort;
  const m = dir === 'desc' ? -1 : 1;
  const val = (r) => (key === 'strike' ? r.k : r[key]);
  return rows.slice().sort((a, b) => {
    const x = val(a); const y = val(b);
    if (x == null && y == null) return a.k - b.k;
    if (x == null) return 1;
    if (y == null) return -1;
    return (x - y) * m || a.k - b.k;
  });
}

function renderStrikes(opts = {}) {
  const box = $('#strikes');
  if (status === 'loading') { box.innerHTML = '<div class="skel panel sk-table" aria-hidden="true"></div>'; return; }
  const exp = status === 'ready' ? curExp() : null;
  if (!exp || !current()) { box.innerHTML = ''; return; }
  const old = $('.table-wrap', box);
  const keep = old ? old.scrollTop : 0;
  const rows = sortRows(tableRows(exp));
  const T = esc(data.ticker);
  const kind = state.side === 'put' ? 'puts' : 'calls';
  // A naked call ties up no capital, so return columns have nothing to show.
  const naked = state.side === 'call' && !state.own;
  const cols = COLS.filter((c) => !(naked && (c.key === 'ret' || c.key === 'ann')));
  const head = cols.map((c) => {
    const on = state.sort.key === c.key;
    const aria = on ? ` aria-sort="${state.sort.dir === 'asc' ? 'ascending' : 'descending'}"` : '';
    return `<th class="${c.num ? 'num' : ''}${on ? ' sorted' : ''}"${aria}><button type="button" data-sort="${c.key}">${c.label}${on ? icon('sort', 14) : ''}</button></th>`;
  }).join('');
  const body = rows.map((r) => {
    const sel = r.k === state.strike;
    const pct = r.chance;
    const chance = pct == null ? '<span class="muted">n/a</span>'
      : `<span class="chance"><span class="bar"><span style="width:${(pct * 100).toFixed(0)}%"></span></span><span class="num">${Math.round(pct * 100)}%</span></span>`;
    const dash = '&ndash;';
    const nb = r.bid == null;
    const cell = {
      strike: `<td class="num strong">${fmtStrike(r.k)}</td>`,
      bid: nb ? '<td class="num nobid">No bid</td>' : `<td class="num">${fmtUsd(r.bid * 100)}</td>`,
      chance: `<td>${chance}</td>`,
      be: `<td class="num">${nb ? dash : usd(r.be)}</td>`,
      ret: `<td class="num">${r.ret == null ? dash : fmtPct(r.ret, { digits: 2 })}</td>`,
      ann: `<td class="num">${r.ann == null ? dash : fmtPct(r.ann)}</td>`,
      oi: `<td class="num">${r.oi == null ? dash : r.oi.toLocaleString('en-US')}</td>`,
    };
    const tds = cols.map((c) => cell[c.key]).join('');
    if (nb) return `<tr class="dim" aria-disabled="true" data-k="${r.k}">${tds}</tr>`;
    return `<tr data-k="${r.k}" tabindex="0"${sel ? ' class="sel" aria-current="true"' : ''}>${tds}</tr>`;
  }).join('');
  box.innerHTML = `<section class="panel strikes" aria-label="Strike prices">
<div class="panel-head"><h2>${esc(expShort(exp.date))} ${kind}</h2><span class="hint">${T} ${usd(spot())}</span></div>
<div class="table-wrap" tabindex="-1"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div></section>`;
  const wrap = $('.table-wrap', box);
  if (opts.scrollSel) {
    const tr = $('tr.sel', box);
    if (tr) {
      const hh = $('thead', box).offsetHeight;
      const wr = wrap.getBoundingClientRect(); const rr = tr.getBoundingClientRect();
      const centered = rr.top - wr.top + wrap.scrollTop - hh - (wrap.clientHeight - hh - rr.height) / 2;
      // Snap to whole rows so no half row sits under the sticky header.
      wrap.scrollTop = Math.max(0, Math.round(centered / rr.height) * rr.height);
    }
  } else wrap.scrollTop = keep;
  if (opts.focusSort) { const b = $(`[data-sort="${opts.focusSort}"]`, box); if (b) b.focus(); }
}

/* ---------- render all ---------- */
function renderAll(opts = {}) {
  document.body.dataset.status = status;
  renderHeader();
  renderCombo();
  renderSide();
  renderOwn();
  renderExps();
  renderSaved();
  renderTrade();
  renderStrikes(opts);
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const t = e.target;
  const seg = t.closest('[data-side]');
  if (seg) return setSide(seg.dataset.side);
  if (t.closest('#own-sw')) return setOwn(!state.own);
  const pre = t.closest('[data-preset]');
  if (pre) return setPrice(+pre.dataset.price);
  if (t.closest('#retry')) return loadTicker();
  if (t.closest('#save')) {
    saveScenario();
    flash($('#save'), 'Saved');
    return;
  }
  if (t.closest('#copy')) return copyLink();
  const th = t.closest('[data-sort]');
  if (th) {
    const key = th.dataset.sort;
    state.sort = state.sort.key === key ? { key, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'strike' ? 'asc' : key === 'be' || key === 'chance' ? 'asc' : 'desc' };
    persist();
    return renderStrikes({ focusSort: key });
  }
  const tr = t.closest('#strikes tbody tr');
  if (tr && !tr.classList.contains('dim')) return selectStrike(+tr.dataset.k);
  const open = t.closest('[data-open]');
  if (open) return openSaved(+open.dataset.open);
  const rm = t.closest('[data-rm]');
  if (rm) { confirmIdx = +rm.dataset.rm; return renderSaved('[data-no]'); }
  const no = t.closest('[data-no]');
  if (no) { const i = confirmIdx; confirmIdx = -1; return renderSaved(`[data-rm="${i}"]`); }
  const yes = t.closest('[data-yes]');
  if (yes) {
    const list = loadSaved(); list.splice(+yes.dataset.yes, 1); store.set('tf-saved', list);
    confirmIdx = -1; return renderSaved();
  }
});

document.addEventListener('keydown', (e) => {
  const tr = e.target.closest && e.target.closest('#strikes tbody tr');
  if (tr && (e.key === 'Enter' || e.key === ' ') && !tr.classList.contains('dim')) { e.preventDefault(); selectStrike(+tr.dataset.k); }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'exp') setExp(t.value);
  else if (t.id === 'basis') applyBasis(t);
  else if (t.id === 'price-in') applyPrice(t);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.target.id === 'price-in' || e.target.id === 'basis')) e.target.blur();
});
document.addEventListener('focusout', (e) => {
  if (e.target.id === 'price-in') applyPrice(e.target);
  if (e.target.id === 'basis') applyBasis(e.target);
});

const parseMoney = (s) => {
  const v = parseFloat(String(s).replace(/[$,\s]/g, ''));
  return Number.isFinite(v) && /^\s*\$?\s*[\d,]*\.?\d+\s*$/.test(String(s)) ? v : NaN;
};
function applyPrice(input) {
  const v = parseMoney(input.value);
  if (Number.isFinite(v) && v >= 0 && v <= spot() * 10) { if (Math.round(v * 100) / 100 !== state.price) setPrice(v); }
  input.value = usd(state.price);
}
function applyBasis(input) {
  const v = parseMoney(input.value);
  if (Number.isFinite(v) && v > 0) { if (v !== state.basis) { setBasis(v); renderStrikes(); } }
  input.value = usd(state.basis);
}

function flash(btn, text) {
  if (!btn) return;
  const span = btn.querySelector('span');
  const orig = btn.dataset.orig || span.textContent;
  btn.dataset.orig = orig;
  span.textContent = text;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { span.textContent = orig; }, 2000);
}
async function copyLink() {
  clearTimeout(persistTimer);
  doPersist();
  const q = location.href;
  let ok = false;
  try { await navigator.clipboard.writeText(q); ok = true; } catch {
    const ta = document.createElement('textarea');
    ta.value = q; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  flash($('#copy'), ok ? 'Copied' : 'Copy failed');
}

/* theme */
function applyThemeLabel() {
  const dark = document.documentElement.getAttribute('data-theme') !== 'light';
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
  const b = $('#theme');
  b.setAttribute('aria-label', label);
  b.title = label;
}
$('#theme').addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('tf-theme', next); } catch { /* ignore */ }
  applyThemeLabel();
});
applyThemeLabel();

/* combobox */
const combo = { open: false, items: [], act: 0 };
const pop = $('#pop'); const search = $('#combo-search'); const list = $('#combo-list'); const comboBtn = $('#combo');

function comboFilter() {
  const q = search.value.trim().toLowerCase();
  combo.items = (index ? index.tickers : []).filter((t) => !q || t.ticker.toLowerCase().includes(q) || t.name.toLowerCase().includes(q));
  const cur = combo.items.findIndex((t) => t.ticker === state.ticker);
  if (combo.act >= combo.items.length || combo.act < 0) combo.act = Math.max(0, cur);
  comboPaint();
}
function comboPaint() {
  list.innerHTML = combo.items.length
    ? combo.items.map((t, i) => `<li role="option" id="opt-${t.ticker}" data-t="${t.ticker}" aria-selected="${t.ticker === state.ticker}" class="${i === combo.act ? 'act' : ''}"><span class="tk">${esc(t.ticker)}</span><span class="nm">${esc(t.name)}</span><span class="px num">${usd(t.spot)}</span></li>`).join('')
    : '<li class="none" role="presentation">No match</li>';
  const a = combo.items[combo.act];
  if (a) search.setAttribute('aria-activedescendant', `opt-${a.ticker}`); else search.removeAttribute('aria-activedescendant');
  const el = a && $(`#opt-${a.ticker}`, list);
  if (el) {
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
  }
}
function comboOpen() {
  if (!index) return;
  combo.open = true; pop.hidden = false;
  comboBtn.setAttribute('aria-expanded', 'true');
  search.value = '';
  combo.act = -1;
  comboFilter();
  search.focus();
}
function comboClose(refocus) {
  if (!combo.open) return;
  combo.open = false; pop.hidden = true;
  comboBtn.setAttribute('aria-expanded', 'false');
  if (refocus) comboBtn.focus();
}
function comboChoose(t) {
  comboClose(true);
  changeTicker(t);
}
comboBtn.addEventListener('click', () => (combo.open ? comboClose(true) : comboOpen()));
comboBtn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); comboOpen(); } });
search.addEventListener('input', () => { combo.act = 0; comboFilter(); });
search.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); combo.act = Math.min(combo.act + 1, combo.items.length - 1); comboPaint(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); combo.act = Math.max(combo.act - 1, 0); comboPaint(); }
  else if (e.key === 'Enter') { e.preventDefault(); const a = combo.items[combo.act]; if (a) comboChoose(a.ticker); }
  else if (e.key === 'Escape') { e.preventDefault(); comboClose(true); }
  else if (e.key === 'Tab') comboClose(false);
});
list.addEventListener('mousedown', (e) => {
  const li = e.target.closest('[data-t]');
  if (li) { e.preventDefault(); comboChoose(li.dataset.t); }
});
list.addEventListener('mousemove', (e) => {
  const li = e.target.closest('[data-t]');
  if (!li) return;
  const i = combo.items.findIndex((t) => t.ticker === li.dataset.t);
  if (i !== combo.act) { list.querySelector('.act')?.classList.remove('act'); combo.act = i; li.classList.add('act'); search.setAttribute('aria-activedescendant', li.id); }
});
document.addEventListener('pointerdown', (e) => {
  if (combo.open && !e.target.closest('.combo-wrap')) comboClose(false);
});

/* boot */
initState();
renderAll();
loadTicker();
// Skip when the hash came from outside (a pasted share link not yet applied).
addEventListener('pagehide', () => { if (data && location.hash === lastHash) doPersist(); });
// A share link pasted into a tab that already has the simulator open only
// changes the hash, so read it here too.
addEventListener('hashchange', () => {
  const h = parseHash();
  if (!h) return;
  Object.assign(state, { exp: null, strike: null, price: null, basis: null, own: true }, h);
  loadTicker();
});
// Draw the chart handle's focus ring only after keyboard input.
addEventListener('keydown', () => document.documentElement.classList.add('kbd'), true);
addEventListener('pointerdown', () => document.documentElement.classList.remove('kbd'), true);
