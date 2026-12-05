'use strict';
/* 家計キャッシュフロー・プランナー
 * すべての計算はブラウザ内で行い、入力内容は localStorage に保存します。 */

const STORAGE_KEY = 'kakeibo-cashflow-v1';
const SVGNS = 'http://www.w3.org/2000/svg';

// ---------- ユーティリティ ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 10);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

function ymParse(s) {
  if (!s || !/^\d{4}-\d{1,2}$/.test(s)) return null;
  const [y, m] = s.split('-').map(Number);
  if (m < 1 || m > 12) return null;
  return y * 12 + (m - 1);
}
function ymFmt(t) { const y = Math.floor(t / 12); return `${y}-${String((t % 12) + 1).padStart(2, '0')}`; }
function ymLabel(t) { return `${Math.floor(t / 12)}年${(t % 12) + 1}月`; }
function ymShort(t) { return `${String(Math.floor(t / 12)).slice(2)}/${(t % 12) + 1}`; }
function currentYM() { const d = new Date(); return ymFmt(d.getFullYear() * 12 + d.getMonth()); }

function fmtYen(v) { return `${Math.round(v).toLocaleString('ja-JP')}円`; }
function fmtMan(v, digits = 1) {
  const man = v / 10000;
  const d = Math.abs(man) >= 1000 ? 0 : digits;
  return `${man.toLocaleString('ja-JP', { minimumFractionDigits: d, maximumFractionDigits: d })}万円`;
}
function fmtAxis(v) {
  const man = v / 10000;
  return `${man.toLocaleString('ja-JP', { maximumFractionDigits: Math.abs(man) < 10 && man !== 0 ? 1 : 0 })}万`;
}
function monthsFrom(m) {
  if (m === 0) return '今月';
  const y = Math.floor(m / 12), r = m % 12;
  return `${y ? `${y}年` : ''}${r ? `${r}ヶ月` : ''}後`;
}
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
function svg(tag, attrs = {}, text) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- 初期データ ----------
function sampleState() {
  const start = currentYM();
  const st = ymParse(start);
  return {
    settings: { startYM: start, years: 10, cash: 1200000, floor: 1000000, salaryGrowth: 1.0, inflation: 1.0, floorIncludesInvest: false },
    salary: 260000,
    bonus: { amount: 350000, months: [6, 12] },
    incomes: [
      { id: uid(), name: '副業', amount: 20000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
    ],
    fixed: [
      { id: uid(), name: '家賃', amount: 90000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: '通信費', amount: 8000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: '保険', amount: 12000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: 'サブスク', amount: 3000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: '自動車税・保険（年払い）', amount: 80000, freq: 'yearly', month: 5, date: '', start: '', end: '' },
    ],
    variable: [
      { id: uid(), name: '食費', amount: 45000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: '日用品', amount: 8000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: '水道光熱費', amount: 12000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: '交際費', amount: 15000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: '趣味・娯楽', amount: 10000, freq: 'monthly', month: 1, date: '', start: '', end: '' },
      { id: uid(), name: '帰省', amount: 60000, freq: 'yearly', month: 8, date: '', start: '', end: '' },
    ],
    invest: { balance: 800000, monthly: 40000, rate: 4.0, bonusExtra: 0 },
    wishes: [
      { id: uid(), name: 'ノートPC', amount: 250000, enabled: true, earliest: '', deadline: ymFmt(st + 6), fixedYM: '' },
      { id: uid(), name: 'ハワイ旅行', amount: 600000, enabled: true, earliest: '', deadline: ymFmt(st + 9), fixedYM: '' },
      { id: uid(), name: 'ソファ', amount: 150000, enabled: true, earliest: '', deadline: '', fixedYM: '' },
      { id: uid(), name: '車の買い替え（頭金）', amount: 1500000, enabled: true, earliest: ymFmt(st + 12), deadline: ymFmt(st + 24), fixedYM: '' },
    ],
  };
}
function blankItem() { return { id: uid(), name: '', amount: 0, freq: 'monthly', month: 1, date: '', start: '', end: '' }; }
function blankWish() { return { id: uid(), name: '', amount: 100000, enabled: true, earliest: '', deadline: '', fixedYM: '' }; }

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (_) { /* ignore */ }
  return sampleState();
}
function normalize(s) {
  const base = sampleState();
  const out = { ...base, ...s };
  out.settings = { ...base.settings, ...(s.settings || {}) };
  out.bonus = { ...base.bonus, ...(s.bonus || {}) };
  out.invest = { ...base.invest, ...(s.invest || {}) };
  for (const k of ['incomes', 'fixed', 'variable']) out[k] = Array.isArray(s[k]) ? s[k].map((x) => ({ ...blankItem(), ...x })) : base[k];
  out.wishes = Array.isArray(s.wishes) ? s.wishes.map((x) => ({ ...blankWish(), ...x })) : base.wishes;
  if (ymParse(out.settings.startYM) == null) out.settings.startYM = currentYM();
  return out;
}

let state = loadState();
const view = { unit: 'month', range: 10, strategy: 'priority', tunit: 'year' };
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state, (k, v) => (k.startsWith('_') ? undefined : v))); } catch (_) { /* ignore */ } }, 300);
}

// ---------- シミュレーション ----------
function isActive(item, t) {
  const s = ymParse(item.start), e = ymParse(item.end);
  if (s != null && t < s) return false;
  if (e != null && t > e) return false;
  if (item.freq === 'monthly') return true;
  if (item.freq === 'yearly') return (t % 12) + 1 === num(item.month);
  if (item.freq === 'once') return ymParse(item.date) === t;
  return false;
}

/** 購入を含まない基準キャッシュフローを月単位で計算 */
function simulate(s) {
  const start = ymParse(s.settings.startYM);
  const N = Math.max(1, Math.min(600, Math.round(num(s.settings.years) * 12)));
  const g = num(s.settings.salaryGrowth) / 100, infl = num(s.settings.inflation) / 100;
  const rm = Math.pow(1 + num(s.invest.rate) / 100, 1 / 12) - 1;
  const bonusMonths = new Set(s.bonus.months || []);
  let cash = num(s.settings.cash), inv = num(s.invest.balance);
  const rows = [];
  const sumItems = (list, t, factor) => list.reduce((a, it) => a + (isActive(it, t) ? num(it.amount) * (it.freq === 'once' ? 1 : factor) : 0), 0);
  for (let i = 0; i < N; i++) {
    const t = start + i, month = (t % 12) + 1, yi = Math.floor(i / 12);
    const gf = Math.pow(1 + g, yi), pf = Math.pow(1 + infl, yi);
    const isBonus = bonusMonths.has(month);
    const salary = num(s.salary) * gf;
    const bonus = isBonus ? num(s.bonus.amount) * gf : 0;
    const other = sumItems(s.incomes, t, 1);
    const fixed = sumItems(s.fixed, t, pf);
    const variable = sumItems(s.variable, t, pf);
    const contrib = num(s.invest.monthly) + (isBonus ? num(s.invest.bonusExtra) : 0);
    const gain = inv * rm;
    inv = inv + gain + contrib;
    const income = salary + bonus + other;
    const net = income - fixed - variable - contrib;
    cash += net;
    rows.push({ i, t, salary, bonus, other, income, fixed, variable, living: fixed + variable, contrib, gain, net, cash, inv });
  }
  return { start, N, rows };
}

const STRATEGIES = [
  { id: 'priority', name: '優先順位順', desc: 'リストの上から順に購入月を確保。上位の購入は下位の影響で遅れません。' },
  { id: 'cheap', name: '安い順', desc: '金額の小さいものから先に購入。買える数が最大になりやすい。' },
  { id: 'deadline', name: '希望期限順', desc: '希望期限が近いものから確保（期限なしは最後、同順は優先順位）。' },
];

/** 欲しいものの購入月を決める。
 *  ある月 m に金額 A を払うと、m 以降の残高がすべて A 減るため、
 *  「m 以降の最小残高 − A ≥ 下限」となる最も早い m が購入可能月。 */
function schedule(base, wishes, s, strategyId) {
  const { N, start, rows } = base;
  const floor = num(s.settings.floor);
  const incl = !!s.settings.floorIncludesInvest;
  const M = rows.map((r) => r.cash + (incl ? r.inv : 0));
  const res = {};
  const sufmin = () => {
    const sm = new Array(N);
    let m = Infinity;
    for (let i = N - 1; i >= 0; i--) { m = Math.min(m, M[i]); sm[i] = m; }
    return sm;
  };
  const apply = (m, amt) => { for (let i = m; i < N; i++) M[i] -= amt; };
  const active = wishes.filter((w) => w.enabled && num(w.amount) > 0);

  // 1) 購入月を指定したもの（固定）
  for (const w of active.filter((w) => ymParse(w.fixedYM) != null)) {
    const m = ymParse(w.fixedYM) - start;
    if (m < 0 || m >= N) { res[w.id] = { m: null, fixed: true, ok: false, reason: '期間外' }; continue; }
    const sm = sufmin();
    const ok = sm[m] - num(w.amount) >= floor;
    apply(m, num(w.amount));
    res[w.id] = { m, fixed: true, ok, reason: ok ? '' : '下限割れ' };
  }
  // 2) 残りを戦略の順番で
  let rest = active.filter((w) => ymParse(w.fixedYM) == null);
  const prio = new Map(wishes.map((w, i) => [w.id, i]));
  if (strategyId === 'cheap') rest = rest.slice().sort((a, b) => num(a.amount) - num(b.amount) || prio.get(a.id) - prio.get(b.id));
  if (strategyId === 'deadline') {
    const dl = (w) => { const d = ymParse(w.deadline); return d == null ? Infinity : d; };
    rest = rest.slice().sort((a, b) => dl(a) - dl(b) || prio.get(a.id) - prio.get(b.id));
  }
  for (const w of rest) {
    const e = ymParse(w.earliest);
    const from = e == null ? 0 : Math.max(0, e - start);
    const sm = sufmin();
    let found = null;
    for (let m = from; m < N; m++) if (sm[m] - num(w.amount) >= floor) { found = m; break; }
    if (found != null) apply(found, num(w.amount));
    res[w.id] = { m: found, fixed: false, ok: found != null, reason: found == null ? '期間内に購入不可' : '' };
  }
  // 期限チェック
  for (const w of active) {
    const r = res[w.id];
    const d = ymParse(w.deadline);
    r.late = r.m != null && d != null && start + r.m > d;
  }
  const purchases = new Array(N).fill(0);
  const purchaseItems = Array.from({ length: N }, () => []);
  for (const w of active) {
    const r = res[w.id];
    if (r.m != null) { purchases[r.m] += num(w.amount); purchaseItems[r.m].push(w); }
  }
  return { res, purchases, purchaseItems };
}

/** 選択した計画で購入を反映した結果 */
function buildPlan(base, sched) {
  let cum = 0;
  return base.rows.map((r, i) => {
    cum += sched.purchases[i];
    return { ...r, purchase: sched.purchases[i], items: sched.purchaseItems[i], cash: r.cash - cum, total: r.cash - cum + r.inv };
  });
}

/** 暦年ごとに集計 */
function aggregateYears(plan) {
  const map = new Map();
  for (const r of plan) {
    const y = Math.floor(r.t / 12);
    if (!map.has(y)) map.set(y, { y, months: 0, salary: 0, bonus: 0, other: 0, income: 0, fixed: 0, variable: 0, living: 0, contrib: 0, gain: 0, purchase: 0, items: [], net: 0 });
    const a = map.get(y);
    a.months++;
    for (const k of ['salary', 'bonus', 'other', 'income', 'fixed', 'variable', 'living', 'contrib', 'gain', 'purchase', 'net']) a[k] += r[k];
    a.items.push(...r.items);
    a.cash = r.cash; a.inv = r.inv; a.total = r.total; a.lastT = r.t; a.lastI = r.i;
  }
  return Array.from(map.values());
}

// ---------- 入力UI ----------
function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj); }
function setPath(obj, path, v) {
  const ks = path.split('.');
  const last = ks.pop();
  ks.reduce((o, k) => o[k], obj)[last] = v;
}

function bindInputs() {
  for (const inp of $$('[data-bind]')) {
    const path = inp.dataset.bind;
    const v = getPath(state, path);
    if (inp.type === 'checkbox') inp.checked = !!v; else inp.value = v ?? '';
    inp.oninput = inp.onchange = () => {
      let val = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? num(inp.value) : inp.value;
      if (path === 'settings.startYM' && ymParse(val) == null) return;
      setPath(state, path, val);
      update();
    };
  }
}

function renderBonusMonths() {
  const box = $('#bonus-months');
  box.innerHTML = '';
  box.append(el('span', { class: 'lbl' }, '支給月:'));
  for (let m = 1; m <= 12; m++) {
    const on = state.bonus.months.includes(m);
    box.append(el('button', {
      type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on),
      onclick: () => {
        const set = new Set(state.bonus.months);
        set.has(m) ? set.delete(m) : set.add(m);
        state.bonus.months = Array.from(set).sort((a, b) => a - b);
        renderBonusMonths(); update();
      },
    }, `${m}月`));
  }
}

const FREQ_LABEL = { monthly: '毎月', yearly: '毎年', once: '1回のみ' };
function renderItemList(key, containerId) {
  const box = $(`#${containerId}`);
  box.innerHTML = '';
  state[key].forEach((it, idx) => {
    const monthSel = el('select', { 'aria-label': '月', onchange: (e) => { it.month = num(e.target.value); update(); } },
      ...Array.from({ length: 12 }, (_, i) => el('option', { value: i + 1, selected: num(it.month) === i + 1 }, `${i + 1}月`)));
    const dateInp = el('input', { type: 'month', value: it.date, 'aria-label': '発生月', oninput: (e) => { it.date = e.target.value; update(); } });
    const freqSel = el('select', { 'aria-label': '頻度', onchange: (e) => { it.freq = e.target.value; renderItemList(key, containerId); update(); } },
      ...Object.entries(FREQ_LABEL).map(([v, l]) => el('option', { value: v, selected: it.freq === v }, l)));
    const opts = el('div', { class: 'opts' }, freqSel);
    if (it.freq === 'yearly') opts.append(monthSel);
    if (it.freq === 'once') opts.append(dateInp);
    if (it.freq !== 'once' && !it.start && !it.end && !it._showPeriod) {
      opts.append(el('button', { type: 'button', class: 'linkish', title: '開始月・終了月を設定', onclick: () => { it._showPeriod = true; renderItemList(key, containerId); } }, '＋期間を指定'));
    } else if (it.freq !== 'once') {
      opts.append('期間',
        el('input', { type: 'month', value: it.start, 'aria-label': '開始月', title: '開始月（空欄なら最初から）', oninput: (e) => { it.start = e.target.value; update(); } }),
        '〜',
        el('input', { type: 'month', value: it.end, 'aria-label': '終了月', title: '終了月（空欄なら最後まで）', oninput: (e) => { it.end = e.target.value; update(); } }));
    }
    box.append(el('div', { class: 'row' },
      el('input', { type: 'text', value: it.name, placeholder: '項目名', 'aria-label': '項目名', oninput: (e) => { it.name = e.target.value; update(); } }),
      el('input', { type: 'number', value: it.amount, step: 1000, 'aria-label': '金額（円）', title: '金額（円）', oninput: (e) => { it.amount = num(e.target.value); update(); } }),
      el('button', { type: 'button', class: 'del', title: '削除', 'aria-label': '削除', onclick: () => { state[key].splice(idx, 1); renderItemList(key, containerId); update(); } }, '×'),
      opts));
  });
}

function renderWishes() {
  const box = $('#list-wishes');
  box.innerHTML = '';
  state.wishes.forEach((w, idx) => {
    const move = (d) => {
      const j = idx + d;
      if (j < 0 || j >= state.wishes.length) return;
      [state.wishes[idx], state.wishes[j]] = [state.wishes[j], state.wishes[idx]];
      renderWishes(); update();
    };
    const monthField = (label, key, title) => el('label', { title },
      label, el('input', { type: 'month', value: w[key], oninput: (e) => { w[key] = e.target.value; update(); } }));
    box.append(el('div', { class: `wish${w.enabled ? '' : ' off'}`, 'data-id': w.id },
      el('div', { class: 'order' },
        el('button', { type: 'button', title: '優先度を上げる', 'aria-label': '優先度を上げる', disabled: idx === 0, onclick: () => move(-1) }, '▲'),
        el('span', { class: 'n' }, String(idx + 1)),
        el('button', { type: 'button', title: '優先度を下げる', 'aria-label': '優先度を下げる', disabled: idx === state.wishes.length - 1, onclick: () => move(1) }, '▼')),
      el('input', { type: 'text', value: w.name, placeholder: '欲しいもの・旅行など', 'aria-label': '名前', oninput: (e) => { w.name = e.target.value; update(); } }),
      el('input', { type: 'number', value: w.amount, step: 10000, 'aria-label': '金額（円）', title: '金額（円）', oninput: (e) => { w.amount = num(e.target.value); update(); } }),
      el('div', { style: 'display:flex;gap:4px;align-items:center' },
        el('label', { class: 'check', style: 'margin:0', title: '計画に含める' },
          el('input', { type: 'checkbox', checked: w.enabled, onchange: (e) => { w.enabled = e.target.checked; renderWishes(); update(); } }), '含める'),
        el('button', { type: 'button', class: 'del', title: '削除', 'aria-label': '削除', onclick: () => { state.wishes.splice(idx, 1); renderWishes(); update(); } }, '×')),
      el('div', { class: 'opts' },
        monthField('この月以降', 'earliest', 'この月より前には買わない（空欄なら制限なし）'),
        monthField('希望期限', 'deadline', 'この月までに欲しい（遅れると警告）'),
        monthField('購入月を指定', 'fixedYM', '購入月を固定します（下限割れでも購入扱い）')),
      el('div', { class: 'result', id: `wres-${w.id}` })));
  });
}

function renderAllInputs() {
  bindInputs();
  renderBonusMonths();
  renderItemList('incomes', 'list-incomes');
  renderItemList('fixed', 'list-fixed');
  renderItemList('variable', 'list-variable');
  renderWishes();
}

// ---------- 出力UI ----------
let last = null; // 直近の計算結果

function update() {
  save();
  const base = simulate(state);
  const scheds = {};
  for (const st of STRATEGIES) scheds[st.id] = schedule(base, state.wishes, state, st.id);
  const solo = {};
  for (const w of state.wishes) {
    if (!w.enabled || num(w.amount) <= 0) continue;
    solo[w.id] = schedule(base, [{ ...w, fixedYM: '' }], state, 'priority').res[w.id];
  }
  const sched = scheds[view.strategy];
  const plan = buildPlan(base, sched);
  const years = aggregateYears(plan);
  last = { base, scheds, solo, sched, plan, years };

  renderSums();
  renderKpis();
  renderAlerts();
  renderWishResults();
  renderCompare();
  renderTimeline();
  drawCharts();
  renderTable();
}

function monthlyTotal(list) {
  return list.reduce((a, it) => a + (it.freq === 'monthly' ? num(it.amount) : it.freq === 'yearly' ? num(it.amount) / 12 : 0), 0);
}
function renderSums() {
  const inc = num(state.salary) + num(state.bonus.amount) * state.bonus.months.length / 12 + monthlyTotal(state.incomes);
  $('#sum-income').textContent = `月平均 ${fmtMan(inc)}`;
  $('#sum-fixed').textContent = `月平均 ${fmtMan(monthlyTotal(state.fixed))}`;
  $('#sum-variable').textContent = `月平均 ${fmtMan(monthlyTotal(state.variable))}`;
}

function renderKpis() {
  const { plan, base, sched } = last;
  const first12 = plan.slice(0, 12);
  const yearNet = first12.reduce((a, r) => a + r.net, 0) * (12 / first12.length);
  const monthlyNet = num(state.salary) + state.incomes.filter((i) => i.freq === 'monthly').reduce((a, i) => a + num(i.amount), 0)
    - monthlyTotal(state.fixed.filter((i) => i.freq === 'monthly')) - monthlyTotal(state.variable.filter((i) => i.freq === 'monthly')) - num(state.invest.monthly);
  const end = plan[plan.length - 1];
  let minI = 0;
  plan.forEach((r, i) => { if (r.cash < plan[minI].cash) minI = i; });
  const active = state.wishes.filter((w) => w.enabled && num(w.amount) > 0);
  const bought = active.filter((w) => sched.res[w.id] && sched.res[w.id].m != null).length;
  const tiles = [
    ['毎月の収支（ボーナス除く）', `${monthlyNet >= 0 ? '+' : ''}${fmtMan(monthlyNet)}`, '手取り＋毎月の収入 − 毎月の支出 − 積立'],
    ['1年目の年間収支', `${yearNet >= 0 ? '+' : ''}${fmtMan(yearNet)}`, 'ボーナス・年払いを含む、積立後の預金増減'],
    [`${Math.round(base.N / 12 * 10) / 10}年後の総資産`, fmtMan(end.total), `預金 ${fmtMan(end.cash)} ／ 投資 ${fmtMan(end.inv)}`],
    ['最低預金残高', fmtMan(plan[minI].cash), `${ymLabel(plan[minI].t)}（下限 ${fmtMan(num(state.settings.floor))}）`],
    ['期間内に買えるもの', `${bought} / ${active.length} 件`, STRATEGIES.find((s) => s.id === view.strategy).name],
  ];
  $('#kpis').innerHTML = tiles.map(([k, v, d]) => `<div class="kpi"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('');
}

function renderAlerts() {
  const { base, plan } = last;
  const floor = num(state.settings.floor);
  const incl = !!state.settings.floorIncludesInvest;
  const box = $('#alerts');
  const msgs = [];
  const v0 = base.rows.find((r) => r.cash + (incl ? r.inv : 0) < floor);
  if (v0) msgs.push(['bad', `⚠ 欲しいものを買わなくても、${ymLabel(v0.t)}に${incl ? '預金＋投資' : '預金'}が貯蓄下限（${fmtMan(floor)}）を下回ります。支出・積立額・下限を見直してください。この月より前の購入は計画されません。`]);
  const neg = plan.find((r) => r.cash < 0);
  if (neg) msgs.push(['bad', `⚠ ${ymLabel(neg.t)}に預金残高がマイナスになります。`]);
  const fixedNg = state.wishes.filter((w) => w.enabled && last.sched.res[w.id] && last.sched.res[w.id].fixed && !last.sched.res[w.id].ok);
  if (fixedNg.length) msgs.push(['warn', `⚠ 購入月を指定した「${fixedNg.map((w) => w.name || '(無題)').join('」「')}」は、指定月に買うと貯蓄下限を割ります（または期間外です）。`]);
  box.innerHTML = msgs.map(([c, m]) => `<div class="alert ${c}">${esc(m)}</div>`).join('');
}

function statusBadge(r) {
  if (!r) return '';
  if (r.m == null) return `<span class="badge ng">✕ ${esc(r.reason || '購入不可')}</span>`;
  if (r.fixed && !r.ok) return `<span class="badge ng">⚠ 下限割れ</span>`;
  if (r.late) return `<span class="badge late">⚠ 期限に遅れ</span>`;
  return `<span class="badge ok">✓ ${r.fixed ? '指定月で購入' : '購入可能'}</span>`;
}

function renderWishResults() {
  const { sched, solo, base } = last;
  for (const w of state.wishes) {
    const box = $(`#wres-${w.id}`);
    if (!box) continue;
    if (!w.enabled) { box.innerHTML = '<span class="badge">計画から除外中</span>'; continue; }
    if (num(w.amount) <= 0) { box.innerHTML = '<span class="badge">金額を入力してください</span>'; continue; }
    const r = sched.res[w.id], s = solo[w.id];
    const when = r.m != null ? `<b>${ymLabel(base.start + r.m)}</b>（${monthsFrom(r.m)}）` : '—';
    const soloTxt = s && s.m != null ? `${ymLabel(base.start + s.m)}` : '期間内不可';
    box.innerHTML = `${statusBadge(r)}<span>計画上の購入月: ${when}</span><span style="color:var(--text-2)">単独なら: ${soloTxt}</span>`;
  }
}

function renderCompare() {
  const { scheds, solo, base } = last;
  const active = state.wishes.filter((w) => w.enabled && num(w.amount) > 0);
  const cell = (r, selected) => {
    if (!r) return `<td${selected ? ' class="sel"' : ''}>—</td>`;
    if (r.m == null) return `<td class="${selected ? 'sel ' : ''}neg">期間内不可</td>`;
    const mark = r.fixed && !r.ok ? ' ⚠下限割れ' : r.late ? ' ⚠遅れ' : '';
    return `<td${selected ? ' class="sel"' : ''}>${ymLabel(base.start + r.m)}<br><span style="color:var(--text-2)">${monthsFrom(r.m)}${mark}</span></td>`;
  };
  let html = '<table><thead><tr><th>欲しいもの</th><th>金額</th><th>単独で買う場合</th>';
  for (const st of STRATEGIES) html += `<th class="pick${st.id === view.strategy ? ' on' : ''}" data-strategy="${st.id}" title="${esc(st.desc)}">${esc(st.name)}</th>`;
  html += '</tr></thead><tbody>';
  if (!active.length) html += `<tr><td colspan="${3 + STRATEGIES.length}" style="text-align:left">欲しいものを追加すると比較が表示されます。</td></tr>`;
  for (const w of active) {
    html += `<tr><td>${esc(w.name || '(無題)')}</td><td>${fmtMan(num(w.amount))}</td>${cell(solo[w.id], false)}`;
    for (const st of STRATEGIES) html += cell(scheds[st.id].res[w.id], st.id === view.strategy);
    html += '</tr>';
  }
  // 集計行
  const endTotal = (sc) => { const p = buildPlan(base, sc); return p[p.length - 1].total; };
  const allDone = (sc) => {
    const ms = active.map((w) => sc.res[w.id] && sc.res[w.id].m);
    if (!ms.length) return '—';
    if (ms.some((m) => m == null)) return `${ms.filter((m) => m != null).length}/${ms.length}件`;
    return ymLabel(base.start + Math.max(...ms));
  };
  const late = (sc) => active.filter((w) => sc.res[w.id] && (sc.res[w.id].late || sc.res[w.id].m == null)).length;
  html += `<tr class="total"><td>すべて揃う月</td><td></td><td></td>${STRATEGIES.map((st) => `<td${st.id === view.strategy ? ' class="sel"' : ''}>${allDone(scheds[st.id])}</td>`).join('')}</tr>`;
  html += `<tr class="total"><td>期限遅れ・購入不可</td><td></td><td></td>${STRATEGIES.map((st) => `<td${st.id === view.strategy ? ' class="sel"' : ''}>${late(scheds[st.id])}件</td>`).join('')}</tr>`;
  html += `<tr class="total"><td>期間末の総資産</td><td></td><td></td>${STRATEGIES.map((st) => `<td${st.id === view.strategy ? ' class="sel"' : ''}>${fmtMan(endTotal(scheds[st.id]))}</td>`).join('')}</tr>`;
  html += '</tbody></table>';
  const box = $('#compare');
  box.innerHTML = html;
  for (const th of $$('th[data-strategy]', box)) th.onclick = () => setStrategy(th.dataset.strategy);
}

function setStrategy(id) {
  view.strategy = id;
  $('#strategy-select').value = id;
  update();
}

function renderTimeline() {
  const { sched, base } = last;
  $('#timeline-strategy').textContent = STRATEGIES.find((s) => s.id === view.strategy).name;
  const box = $('#timeline');
  box.innerHTML = '';
  const active = state.wishes.filter((w) => w.enabled && num(w.amount) > 0);
  if (!active.length) return;
  const W = Math.max(box.clientWidth || 700, 360);
  const left = Math.min(180, W * 0.3), right = 16, rowH = 30, top = 22;
  const H = top + active.length * rowH + 8;
  const n = base.N;
  const x = (m) => left + (m / Math.max(1, n - 1)) * (W - left - right);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '購入タイムライン' });
  // 年の目盛り
  for (let i = 0; i < n; i++) {
    const t = base.start + i;
    if (t % 12 === 0 || i === 0) {
      s.append(svg('line', { x1: x(i), x2: x(i), y1: top - 4, y2: H, style: 'stroke:var(--grid)' }));
      if (i === 0 || x(i) - x(0) > 30) s.append(svg('text', { x: x(i) + 2, y: 12 }, `${Math.floor(t / 12)}`));
    }
  }
  active.forEach((w, k) => {
    const y = top + k * rowH + rowH / 2;
    const r = sched.res[w.id];
    const name = (w.name || '(無題)');
    s.append(svg('text', { x: 0, y: y + 4, class: 'name' }, name.length > 12 ? name.slice(0, 12) + '…' : name));
    const e = ymParse(w.earliest), d = ymParse(w.deadline);
    const from = e == null ? 0 : Math.max(0, e - base.start);
    const to = d == null ? n - 1 : Math.min(n - 1, d - base.start);
    if (to >= from) {
      s.append(svg('rect', { x: x(from), y: y - 5, width: Math.max(2, x(to) - x(from)), height: 10, rx: 4, style: 'fill:var(--s1);opacity:0.15' }));
    }
    if (r && r.m != null) {
      const bad = r.late || (r.fixed && !r.ok);
      s.append(svg('circle', { cx: x(r.m), cy: y, r: 6, style: `fill:${bad ? 'var(--bad-ink)' : 'var(--s1)'};stroke:var(--surface);stroke-width:2` }));
      const lbl = `${ymShort(base.start + r.m)}${bad ? ' ⚠' : ''}`;
      const tx = x(r.m) + 10;
      const anchorEnd = tx + 50 > W;
      s.append(svg('text', { x: anchorEnd ? x(r.m) - 10 : tx, y: y + 4, 'text-anchor': anchorEnd ? 'end' : 'start', class: 'label-strong', style: 'fill:var(--text)' }, lbl));
    } else {
      s.append(svg('text', { x: x(n - 1), y: y + 4, 'text-anchor': 'end', style: 'fill:var(--bad-ink)' }, '期間内に購入不可'));
    }
  });
  box.append(s);
}

// ---------- グラフ ----------
function niceTicks(min, max, count = 5) {
  if (min === max) { max = min + 1; }
  const span = max - min;
  let step = Math.pow(10, Math.floor(Math.log10(span / count)));
  const err = span / count / step;
  if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v / step) * step);
  return ticks;
}

const tooltip = $('#tooltip');
function showTip(html, ev) {
  tooltip.innerHTML = html;
  tooltip.hidden = false;
  const pad = 14, w = tooltip.offsetWidth, h = tooltip.offsetHeight;
  let x = ev.clientX + pad, y = ev.clientY + pad;
  if (x + w > window.innerWidth - 8) x = ev.clientX - w - pad;
  if (y + h > window.innerHeight - 8) y = ev.clientY - h - pad;
  tooltip.style.left = `${Math.max(8, x)}px`;
  tooltip.style.top = `${Math.max(8, y)}px`;
}
function hideTip() { tooltip.hidden = true; }

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3000);
}

function lineChart(box, cfg) {
  box.innerHTML = '';
  const W = Math.max(box.clientWidth || 800, 320), H = W < 560 ? 260 : 340;
  const m = { l: 56, r: W < 560 ? 12 : 72, t: 12, b: 26 };
  const n = cfg.n;
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const vals = cfg.series.flatMap((s) => s.values);
  if (cfg.floor != null) vals.push(cfg.floor);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(...vals) * 1.04);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const x = (i) => m.l + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw);
  const y = (v) => m.t + ph - ((v - y0) / (y1 - y0)) * ph;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': cfg.title });
  const g = svg('g', { class: 'grid' });
  for (const t of ticks) {
    g.append(svg('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }));
    s.append(svg('text', { x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end' }, fmtAxis(t)));
  }
  s.prepend(g);
  if (y0 < 0) s.append(svg('line', { class: 'axis', x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }));
  // x 目盛り
  const maxTicks = Math.max(2, Math.floor(pw / 64));
  const idxs = cfg.xTickIdx(maxTicks);
  for (const i of idxs) s.append(svg('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }, cfg.xTick(i)));
  // 下限
  if (cfg.floor != null && cfg.floor > y0) {
    s.append(svg('rect', { class: 'floor-zone', x: m.l, y: y(cfg.floor), width: pw, height: Math.max(0, y(y0) - y(cfg.floor)) }));
    s.append(svg('line', { class: 'floor', x1: m.l, x2: W - m.r, y1: y(cfg.floor), y2: y(cfg.floor) }));
  }
  // 系列
  for (const se of cfg.series) {
    const d = se.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    s.append(svg('path', { d, fill: 'none', style: `stroke:${se.color};stroke-width:2;stroke-linejoin:round;stroke-linecap:round` }));
  }
  // 直接ラベル（右端）
  if (m.r > 40) {
    const labels = cfg.series.map((se) => ({ name: se.name, yy: y(se.values[n - 1]) })).sort((a, b) => a.yy - b.yy);
    for (let k = 1; k < labels.length; k++) if (labels[k].yy - labels[k - 1].yy < 14) labels[k].yy = labels[k - 1].yy + 14;
    for (const lb of labels) s.append(svg('text', { x: W - m.r + 6, y: lb.yy + 4, class: 'label-strong' }, lb.name));
  }
  // 購入マーカー
  for (const mk of cfg.markers || []) {
    s.append(svg('circle', { cx: x(mk.i), cy: y(mk.v), r: 5, style: 'fill:var(--text);stroke:var(--surface);stroke-width:2' }));
  }
  // ホバー
  const cross = svg('line', { class: 'cross', y1: m.t, y2: m.t + ph, visibility: 'hidden' });
  const dots = cfg.series.map((se) => svg('circle', { r: 4, visibility: 'hidden', style: `fill:${se.color};stroke:var(--surface);stroke-width:2` }));
  s.append(cross, ...dots);
  const hit = svg('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'transparent' });
  const onMove = (ev) => {
    const rect = s.getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / pw) * (n - 1))));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    cfg.series.forEach((se, k) => { dots[k].setAttribute('cx', x(i)); dots[k].setAttribute('cy', y(se.values[i])); dots[k].setAttribute('visibility', 'visible'); });
    showTip(cfg.tooltip(i), ev);
  };
  hit.addEventListener('pointermove', onMove);
  hit.addEventListener('pointerdown', onMove);
  hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); hideTip(); });
  s.append(hit);
  box.append(s);
}

function barChart(box, cfg) {
  box.innerHTML = '';
  const W = Math.max(box.clientWidth || 800, 320), H = 260;
  const m = { l: 56, r: 12, t: 12, b: 26 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const n = cfg.groups.length;
  const maxV = Math.max(1, ...cfg.groups.map((gr) => Math.max(...gr.bars.map((b) => b.segs.reduce((a, sg) => a + sg.v, 0)))));
  const ticks = niceTicks(0, maxV * 1.04);
  const y1 = ticks[ticks.length - 1];
  const y = (v) => m.t + ph - (v / y1) * ph;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': cfg.title });
  for (const t of ticks) {
    s.append(svg('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), style: 'stroke:var(--grid)' }));
    s.append(svg('text', { x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end' }, fmtAxis(t)));
  }
  const gw = pw / n;
  const nb = cfg.groups[0] ? cfg.groups[0].bars.length : 1;
  const bw = Math.max(3, Math.min(28, (gw * 0.7 - (nb - 1) * 2) / nb));
  const every = Math.ceil(n / Math.max(1, Math.floor(pw / 52)));
  cfg.groups.forEach((gr, gi) => {
    const gx = m.l + gi * gw + (gw - (bw * nb + 2 * (nb - 1))) / 2;
    gr.bars.forEach((b, bi) => {
      let acc = 0;
      const bx = gx + bi * (bw + 2);
      b.segs.forEach((sg, si) => {
        if (sg.v <= 0) return;
        const yTop = y(acc + sg.v), yBot = y(acc);
        const isTop = b.segs.slice(si + 1).every((o) => o.v <= 0);
        const h = Math.max(0, yBot - yTop - (acc > 0 ? 2 : 0));
        const r = isTop ? Math.min(4, bw / 2, h) : 0;
        // 上端のみ角丸
        const path = `M${bx},${yTop + h}V${yTop + r}${r ? `Q${bx},${yTop} ${bx + r},${yTop}` : ''}H${bx + bw - r}${r ? `Q${bx + bw},${yTop} ${bx + bw},${yTop + r}` : ''}V${yTop + h}Z`;
        s.append(svg('path', { d: path, style: `fill:${sg.color}` }));
        acc += sg.v;
      });
    });
    if (gi % every === 0) s.append(svg('text', { x: m.l + gi * gw + gw / 2, y: H - 8, 'text-anchor': 'middle' }, gr.label));
    const hit = svg('rect', { x: m.l + gi * gw, y: m.t, width: gw, height: ph, fill: 'transparent' });
    hit.addEventListener('pointermove', (ev) => { hit.setAttribute('style', 'fill:var(--text);opacity:0.04'); showTip(cfg.tooltip(gi), ev); });
    hit.addEventListener('pointerleave', () => { hit.removeAttribute('style'); hideTip(); });
    s.append(hit);
  });
  s.append(svg('line', { class: 'axis', x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), style: 'stroke:var(--axis)' }));
  box.append(s);
}

function tipRow(color, label, v) {
  return `<div class="r"><span>${color ? `<i style="background:${color}"></i>` : ''}${esc(label)}</span><span>${esc(v)}</span></div>`;
}

function drawCharts() {
  if (!last) return;
  const { plan, years } = last;
  const floor = num(state.settings.floor);
  const incl = !!state.settings.floorIncludesInvest;
  const limit = view.range ? Math.min(plan.length, view.range * 12) : plan.length;
  const rows = plan.slice(0, limit);

  $('#legend-assets').innerHTML = [
    '<span><i style="background:var(--s1)"></i>預金</span>',
    '<span><i style="background:var(--s2)"></i>投資</span>',
    '<span><i style="background:var(--s3)"></i>総資産</span>',
    `<span><i class="dash"></i>貯蓄下限（${incl ? '預金＋投資で判定' : '預金で判定'}）</span>`,
    '<span><i class="dot" style="background:var(--text)"></i>購入</span>',
  ].join('');

  let pts, labelOf, purchasesOf;
  if (view.unit === 'month') {
    pts = rows;
    labelOf = (r) => ymLabel(r.t);
    purchasesOf = (r) => r.items;
  } else {
    // 各暦年の末時点（表示範囲内）
    const ys = aggregateYears(rows);
    pts = ys.map((a) => ({ ...plan[a.lastI], items: a.items, purchase: a.purchase, net: a.net, yearAgg: a }));
    labelOf = (r) => `${Math.floor(r.t / 12)}年${r.t % 12 === 11 ? '末' : `${(r.t % 12) + 1}月時点`}`;
    purchasesOf = (r) => r.items;
  }
  const n = pts.length;
  const floorSeries = incl ? 'total' : 'cash';
  lineChart($('#chart-assets'), {
    title: '資産推移',
    n,
    series: [
      { name: '預金', color: 'var(--s1)', values: pts.map((r) => r.cash) },
      { name: '投資', color: 'var(--s2)', values: pts.map((r) => r.inv) },
      { name: '総資産', color: 'var(--s3)', values: pts.map((r) => r.total) },
    ],
    floor,
    markers: pts.map((r, i) => (purchasesOf(r).length ? { i, v: r[floorSeries] } : null)).filter(Boolean),
    xTickIdx: (max) => {
      if (view.unit === 'year') { const every = Math.ceil(n / max); return pts.map((_, i) => i).filter((i) => i % every === 0); }
      const yearsN = Math.ceil(n / 12);
      const stepY = Math.max(1, Math.ceil(yearsN / max));
      const out = [];
      pts.forEach((r, i) => { if (r.t % 12 === 0 && Math.floor(r.t / 12) % stepY === 0) out.push(i); });
      if (n <= 24) { out.length = 0; const st = n <= 12 ? 1 : 3; pts.forEach((r, i) => { if (i % st === 0 && out.length < max + 1) out.push(i); }); }
      return out;
    },
    xTick: (i) => {
      const t = pts[i].t;
      if (view.unit === 'year') return `${Math.floor(t / 12)}`;
      return n <= 24 ? ymShort(t) : `${Math.floor(t / 12)}`;
    },
    tooltip: (i) => {
      const r = pts[i];
      let h = `<div class="t">${esc(labelOf(r))}</div>`;
      h += tipRow('var(--s1)', '預金', fmtMan(r.cash)) + tipRow('var(--s2)', '投資', fmtMan(r.inv)) + tipRow('var(--s3)', '総資産', fmtMan(r.total));
      const flow = view.unit === 'month' ? r.net - r.purchase : r.yearAgg.net - r.yearAgg.purchase;
      h += `<div class="p">${tipRow('', view.unit === 'month' ? 'この月の預金増減' : 'この年の預金増減', `${flow >= 0 ? '+' : ''}${fmtMan(flow)}`)}</div>`;
      const it = purchasesOf(r);
      if (it.length) h += `<div class="p"><b>購入</b>${it.map((w) => tipRow('', w.name || '(無題)', fmtMan(num(w.amount)))).join('')}</div>`;
      return h;
    },
  });

  // 年間収支
  const ys = years.filter((a) => !view.range || a.lastI < limit);
  $('#legend-annual').innerHTML = [
    '<span><i class="sq" style="background:var(--s1)"></i>収入（手取り・ボーナス・その他）</span>',
    '<span><i class="sq" style="background:var(--s2)"></i>生活費（固定＋変動）</span>',
    '<span><i class="sq" style="background:var(--s3)"></i>欲しいもの購入</span>',
  ].join('');
  barChart($('#chart-annual'), {
    title: '年間の収入と支出',
    groups: ys.map((a) => ({
      label: `${a.y}`,
      bars: [
        { segs: [{ v: a.income, color: 'var(--s1)' }] },
        { segs: [{ v: a.living, color: 'var(--s2)' }, { v: a.purchase, color: 'var(--s3)' }] },
      ],
    })),
    tooltip: (gi) => {
      const a = ys[gi];
      let h = `<div class="t">${a.y}年${a.months < 12 ? `（${a.months}ヶ月分）` : ''}</div>`;
      h += tipRow('var(--s1)', '収入', fmtMan(a.income));
      h += tipRow('', '　うち給与', fmtMan(a.salary)) + tipRow('', '　うちボーナス', fmtMan(a.bonus)) + tipRow('', '　うちその他', fmtMan(a.other));
      h += tipRow('var(--s2)', '生活費', fmtMan(a.living));
      h += tipRow('var(--s3)', '購入', fmtMan(a.purchase));
      h += `<div class="p">${tipRow('', '投資積立', fmtMan(a.contrib))}${tipRow('', '運用益', fmtMan(a.gain))}${tipRow('', '預金増減', `${a.net - a.purchase >= 0 ? '+' : ''}${fmtMan(a.net - a.purchase)}`)}</div>`;
      if (a.items.length) h += `<div class="p"><b>購入</b>${a.items.map((w) => tipRow('', w.name || '(無題)', fmtMan(num(w.amount)))).join('')}</div>`;
      return h;
    },
  });
}

function renderTable() {
  const { plan, years } = last;
  const floor = num(state.settings.floor);
  const cols = [
    ['収入', (r) => r.income], ['生活費', (r) => r.living], ['投資積立', (r) => r.contrib], ['購入', (r) => r.purchase],
    ['預金増減', (r) => r.net - r.purchase], ['運用益', (r) => r.gain], ['預金残高', (r) => r.cash], ['投資残高', (r) => r.inv], ['総資産', (r) => r.total],
  ];
  const rows = view.tunit === 'month' ? plan : years;
  let h = `<table><thead><tr><th>${view.tunit === 'month' ? '月' : '年'}</th>${cols.map(([c]) => `<th>${c}</th>`).join('')}<th>購入したもの</th></tr></thead><tbody>`;
  for (const r of rows) {
    const label = view.tunit === 'month' ? ymLabel(r.t) : `${r.y}年${r.months < 12 ? `（${r.months}ヶ月）` : ''}`;
    h += `<tr${r.purchase > 0 ? ' class="purchase"' : ''}><td>${label}</td>`;
    for (const [c, f] of cols) {
      const v = f(r);
      const neg = v < 0 || (c === '預金残高' && v < floor);
      h += `<td${neg ? ' class="neg"' : ''}>${fmtMan(v)}</td>`;
    }
    h += `<td style="text-align:left">${esc(r.items.map((w) => w.name || '(無題)').join('、'))}</td></tr>`;
  }
  h += '</tbody></table>';
  $('#cf-table').innerHTML = h;
}

// ---------- イベント ----------
function init() {
  const sel = $('#strategy-select');
  sel.innerHTML = STRATEGIES.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  sel.value = view.strategy;
  sel.onchange = () => setStrategy(sel.value);

  for (const b of $$('[data-unit]')) b.onclick = () => {
    view.unit = b.dataset.unit;
    $$('[data-unit]').forEach((x) => x.classList.toggle('on', x === b));
    drawCharts();
  };
  for (const b of $$('[data-tunit]')) b.onclick = () => {
    view.tunit = b.dataset.tunit;
    $$('[data-tunit]').forEach((x) => x.classList.toggle('on', x === b));
    renderTable();
  };
  $('#range').onchange = (e) => { view.range = num(e.target.value); drawCharts(); };

  for (const b of $$('[data-add]')) b.onclick = () => {
    const k = b.dataset.add;
    if (k === 'wishes') { state.wishes.push(blankWish()); renderWishes(); }
    else {
      state[k].push(blankItem());
      renderItemList(k, { incomes: 'list-incomes', fixed: 'list-fixed', variable: 'list-variable' }[k]);
    }
    update();
  };

  // 確認ダイアログが使えない環境もあるため、2回押しで確定
  let resetArmed = null;
  $('#btn-reset').onclick = (e) => {
    const b = e.currentTarget;
    if (!resetArmed) {
      b.textContent = 'もう一度押すとリセット';
      resetArmed = setTimeout(() => { resetArmed = null; b.textContent = 'サンプルに戻す'; }, 3000);
      return;
    }
    clearTimeout(resetArmed); resetArmed = null; b.textContent = 'サンプルに戻す';
    state = sampleState();
    renderAllInputs(); update();
    toast('サンプルデータに戻しました');
  };
  $('#btn-export').onclick = async () => {
    const json = JSON.stringify(state, (k, v) => (k.startsWith('_') ? undefined : v), 2);
    const d = new Date();
    const blob = new Blob([json], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `kakeibo-cashflow-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    try { await navigator.clipboard.writeText(json); toast('JSONを書き出しました（クリップボードにもコピー済み）'); }
    catch (_) { toast('JSONを書き出しました'); }
  };
  $('#file-import').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      state = normalize(JSON.parse(await f.text()));
      renderAllInputs(); update();
      toast('JSONを読み込みました');
    } catch (err) {
      toast('JSONを読み込めませんでした: ' + err.message);
    }
    e.target.value = '';
  };

  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { drawCharts(); renderTimeline(); }, 150); });

  renderAllInputs();
  update();
}

init();
