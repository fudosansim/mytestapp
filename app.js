'use strict';
/* 家計キャッシュフロー・プランナー
 * すべての計算はブラウザ内で行い、入力内容は localStorage に保存します。
 * 内部の金額はすべて「円」で持ち、画面では「万円」で入力・表示します。 */

const STORAGE_KEY = 'kakeibo-cashflow-v1';
const SVGNS = 'http://www.w3.org/2000/svg';

// ---------- ユーティリティ ----------
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 10);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const MAN = 10000;
const toMan = (yen) => (yen === '' || yen == null ? '' : String(Math.round(num(yen) / 100) / 100));
const fromMan = (v) => Math.round(num(v) * MAN);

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

function fmtMan(v, digits = 1) {
  const man = v / MAN;
  const d = Math.abs(man) >= 1000 ? 0 : digits;
  return `${man.toLocaleString('ja-JP', { minimumFractionDigits: d, maximumFractionDigits: d })}万円`;
}
function fmtManSigned(v) { return `${v >= 0 ? '+' : ''}${fmtMan(v)}`; }
function fmtAxis(v) {
  const man = v / MAN;
  return `${man.toLocaleString('ja-JP', { maximumFractionDigits: Math.abs(man) < 10 && man !== 0 ? 1 : 0 })}万`;
}
function monthsFrom(m) {
  if (m === 0) return '今月';
  const y = Math.floor(m / 12), r = m % 12;
  return `${y ? `${y}年` : ''}${r ? `${r}ヶ月` : ''}後`;
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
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
/** 万円入力欄（内部は円） */
function moneyInput(yen, onYen, { step = 0.1, label = '金額（万円）' } = {}) {
  const inp = el('input', { type: 'number', step, inputmode: 'decimal', value: toMan(yen), 'aria-label': label });
  inp.addEventListener('input', () => onYen(fromMan(inp.value)));
  return el('div', { class: 'money' }, inp, el('span', { class: 'unit' }, '万円'));
}

// ---------- 初期データ・プリセット ----------
const item = (name, man, freq = 'monthly', month = 1) => ({ id: uid(), name, amount: Math.round(man * MAN), freq, month, date: '', start: '', end: '' });

function sampleState() {
  const start = currentYM();
  const st = ymParse(start);
  return {
    settings: {
      startYM: start, years: 10, age: 32, cash: 1200000,
      floorMode: 'amount', floor: 1000000, floorMonths: 6, floorIncludesInvest: false,
      goal: 10000000, salaryGrowth: 1.0, inflation: 1.0,
    },
    salary: 260000,
    bonus: { amount: 350000, months: [6, 12] },
    salaryChanges: [],
    incomes: [item('副業', 2)],
    fixed: [item('家賃', 9), item('通信費', 0.8), item('保険', 1.2), item('サブスク', 0.3), item('自動車税・保険（年払い）', 8, 'yearly', 5)],
    variable: [item('食費', 4.5), item('日用品', 0.8), item('水道光熱費', 1.2), item('交際費', 1.5), item('趣味・娯楽', 1), item('帰省', 6, 'yearly', 8)],
    invest: { balance: 800000, monthly: 40000, rate: 4.0, bonusExtra: 0, endYM: '' },
    adjust: { variablePct: 0 },
    wishes: [
      { id: uid(), name: 'ノートPC', amount: 250000, enabled: true, earliest: '', deadline: ymFmt(st + 6), fixedYM: '', installments: 1 },
      { id: uid(), name: 'ハワイ旅行', amount: 600000, enabled: true, earliest: '', deadline: ymFmt(st + 9), fixedYM: '', installments: 1 },
      { id: uid(), name: 'ソファ', amount: 150000, enabled: true, earliest: '', deadline: '', fixedYM: '', installments: 1 },
      { id: uid(), name: '車の買い替え（頭金）', amount: 1500000, enabled: true, earliest: ymFmt(st + 12), deadline: ymFmt(st + 24), fixedYM: '', installments: 1 },
    ],
  };
}
const PRESETS = {
  incomes: [['副業', 3], ['児童手当', 1], ['配当金', 5, 'yearly', 6], ['ポイント還元', 0.5], ['臨時収入', 10, 'once']],
  fixed: [['家賃・住宅ローン', 8], ['通信費', 0.8], ['保険', 1], ['サブスク', 0.3], ['車関連', 2], ['教育費', 3], ['お小遣い', 3], ['車検', 10, 'yearly', 3], ['固定資産税', 10, 'yearly', 6]],
  variable: [['食費', 4.5], ['日用品', 0.8], ['水道光熱費', 1.2], ['交際費', 1.5], ['医療費', 0.5], ['被服・美容', 1], ['趣味・娯楽', 1], ['冠婚葬祭', 5, 'yearly', 10], ['帰省', 6, 'yearly', 8], ['ふるさと納税', 5, 'yearly', 12]],
  wishes: [['国内旅行', 10], ['海外旅行', 50], ['ノートPC', 25], ['スマホ', 15], ['家電', 15], ['家具', 15], ['引越し', 30], ['車', 200], ['結婚式', 300]],
};
const FREQ_LABEL = { monthly: '毎月', yearly: '毎年', once: '1回のみ' };
const INSTALLMENTS = [1, 3, 6, 10, 12, 24, 36, 48, 60];

function blankItem() { return { id: uid(), name: '', amount: 0, freq: 'monthly', month: 1, date: '', start: '', end: '' }; }
function blankWish() { return { id: uid(), name: '', amount: 100000, enabled: true, earliest: '', deadline: '', fixedYM: '', installments: 1 }; }
function blankChange() { return { id: uid(), ym: '', amount: 0, bonus: '' }; }

function normalize(s) {
  const base = sampleState();
  const out = { ...base, ...s };
  out.settings = { ...base.settings, ...(s.settings || {}) };
  out.bonus = { ...base.bonus, ...(s.bonus || {}) };
  out.invest = { ...base.invest, ...(s.invest || {}) };
  out.adjust = { ...base.adjust, ...(s.adjust || {}) };
  for (const k of ['incomes', 'fixed', 'variable']) out[k] = Array.isArray(s[k]) ? s[k].map((x) => ({ ...blankItem(), ...x })) : base[k];
  out.salaryChanges = Array.isArray(s.salaryChanges) ? s.salaryChanges.map((x) => ({ ...blankChange(), ...x })) : [];
  out.wishes = Array.isArray(s.wishes) ? s.wishes.map((x) => ({ ...blankWish(), ...x })) : base.wishes;
  if (ymParse(out.settings.startYM) == null) out.settings.startYM = currentYM();
  return out;
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (_) { /* 保存領域が使えない環境 */ }
  return sampleState();
}

let state = loadState();
const view = { unit: 'month', range: 10, strategy: 'priority', tunit: 'year', tab: 'basic' };
const ui = new Set(); // 期間欄を開いている行
const serialize = (space) => JSON.stringify(state, null, space);
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(STORAGE_KEY, serialize()); } catch (_) { /* ignore */ } }, 300);
}

// ---------- 計算 ----------
function isActive(it, t) {
  const s = ymParse(it.start), e = ymParse(it.end);
  if (s != null && t < s) return false;
  if (e != null && t > e) return false;
  if (it.freq === 'monthly') return true;
  if (it.freq === 'yearly') return (t % 12) + 1 === num(it.month);
  if (it.freq === 'once') return ymParse(it.date) === t;
  return false;
}
function monthlyEq(list) {
  return list.reduce((a, it) => a + (it.freq === 'monthly' ? num(it.amount) : it.freq === 'yearly' ? num(it.amount) / 12 : 0), 0);
}
const varFactor = (s) => 1 + num(s.adjust.variablePct) / 100;
function livingMonthly(s) { return monthlyEq(s.fixed) + monthlyEq(s.variable) * varFactor(s); }
function floorValue(s) {
  return s.settings.floorMode === 'months' ? Math.round(livingMonthly(s) * num(s.settings.floorMonths)) : num(s.settings.floor);
}
function ageAt(s, t) {
  const a = num(s.settings.age);
  if (!(a > 0)) return null;
  return a + Math.floor((t - ymParse(s.settings.startYM)) / 12);
}
const ageTxt = (s, t) => { const a = ageAt(s, t); return a == null ? '' : `（${a}歳）`; };

/** 購入を含まない基準キャッシュフロー（月単位） */
function simulate(s) {
  const start = ymParse(s.settings.startYM);
  const N = Math.max(1, Math.min(600, Math.round(num(s.settings.years) * 12)));
  const g = num(s.settings.salaryGrowth) / 100, infl = num(s.settings.inflation) / 100;
  const rm = Math.pow(1 + num(s.invest.rate) / 100, 1 / 12) - 1;
  const bonusMonths = new Set(s.bonus.months || []);
  const investEnd = ymParse(s.invest.endYM);
  const vf = varFactor(s);
  const changes = s.salaryChanges.filter((c) => ymParse(c.ym) != null).sort((a, b) => ymParse(a.ym) - ymParse(b.ym));
  let cash = num(s.settings.cash), inv = num(s.invest.balance);
  const rows = [];
  const sumItems = (list, t, factor) => list.reduce((a, it) => a + (isActive(it, t) ? num(it.amount) * (it.freq === 'once' ? 1 : factor) : 0), 0);
  for (let i = 0; i < N; i++) {
    const t = start + i, month = (t % 12) + 1;
    const pf = Math.pow(1 + infl, Math.floor(i / 12));
    // 手取りの変更予定：変更月から改めて昇給を数える
    let baseSal = num(s.salary), baseBonus = num(s.bonus.amount), from = start;
    for (const c of changes) {
      const ct = ymParse(c.ym);
      if (ct > t) break;
      baseSal = num(c.amount);
      if (c.bonus !== '' && c.bonus != null) baseBonus = num(c.bonus);
      from = ct;
    }
    const gf = Math.pow(1 + g, Math.floor((t - from) / 12));
    const isBonus = bonusMonths.has(month);
    const salary = baseSal * gf;
    const bonus = isBonus ? baseBonus * gf : 0;
    const other = sumItems(s.incomes, t, 1);
    const fixed = sumItems(s.fixed, t, pf);
    const variable = sumItems(s.variable, t, pf) * vf;
    const investing = investEnd == null || t <= investEnd;
    const contrib = investing ? num(s.invest.monthly) + (isBonus ? num(s.invest.bonusExtra) : 0) : 0;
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
  { id: 'priority', name: '優先順位順', desc: 'リストの上から順に購入月を確保。上位の購入は、下位のもののせいで遅れません。' },
  { id: 'cheap', name: '安い順', desc: '金額の小さいものから先に購入。買える数が多くなりやすい。' },
  { id: 'deadline', name: '希望期限順', desc: '希望期限が近いものから確保（期限なしは最後、同じなら優先順位）。' },
];

/** 欲しいものの購入月を決める。
 *  月 m から n 回払いで総額 A を払うと、t ≥ m の残高は A/n × min(n, t−m+1) 減る。
 *  その状態で期間中ずっと「残高 ≥ 下限」を守れる最も早い m を購入月とする。 */
function schedule(base, wishes, s, strategyId) {
  const { N, start, rows } = base;
  const floor = floorValue(s);
  const incl = !!s.settings.floorIncludesInvest;
  const M = rows.map((r) => r.cash + (incl ? r.inv : 0));
  const res = {};
  const plan = (w) => { const n = Math.max(1, Math.round(num(w.installments) || 1)); return { n, per: num(w.amount) / n }; };
  const fits = (m, w) => {
    const { n, per } = plan(w);
    for (let t = m; t < N; t++) if (M[t] - per * Math.min(n, t - m + 1) < floor) return false;
    return true;
  };
  const apply = (m, w) => { const { n, per } = plan(w); for (let t = m; t < N; t++) M[t] -= per * Math.min(n, t - m + 1); };
  const active = wishes.filter((w) => w.enabled && num(w.amount) > 0);

  // 1) 購入月を指定したもの
  for (const w of active.filter((x) => ymParse(x.fixedYM) != null)) {
    const m = ymParse(w.fixedYM) - start;
    if (m < 0 || m >= N) { res[w.id] = { m: null, fixed: true, ok: false, reason: '指定月が期間外' }; continue; }
    const ok = fits(m, w);
    apply(m, w);
    res[w.id] = { m, fixed: true, ok, reason: ok ? '' : '下限割れ' };
  }
  // 2) 残りを考え方の順に
  let rest = active.filter((x) => ymParse(x.fixedYM) == null);
  const prio = new Map(wishes.map((w, i) => [w.id, i]));
  if (strategyId === 'cheap') rest = rest.slice().sort((a, b) => num(a.amount) - num(b.amount) || prio.get(a.id) - prio.get(b.id));
  if (strategyId === 'deadline') {
    const dl = (w) => { const d = ymParse(w.deadline); return d == null ? Infinity : d; };
    rest = rest.slice().sort((a, b) => dl(a) - dl(b) || prio.get(a.id) - prio.get(b.id));
  }
  for (const w of rest) {
    const e = ymParse(w.earliest);
    let found = null;
    for (let m = e == null ? 0 : Math.max(0, e - start); m < N; m++) if (fits(m, w)) { found = m; break; }
    if (found != null) apply(found, w);
    res[w.id] = { m: found, fixed: false, ok: found != null, reason: found == null ? '期間内には買えません' : '' };
  }
  for (const w of active) {
    const r = res[w.id], d = ymParse(w.deadline);
    r.late = r.m != null && d != null && start + r.m > d;
  }
  const purchases = new Array(N).fill(0);
  const purchaseItems = Array.from({ length: N }, () => []);
  for (const w of active) {
    const r = res[w.id];
    if (r.m == null) continue;
    const { n, per } = plan(w);
    for (let t = r.m; t < Math.min(N, r.m + n); t++) purchases[t] += per;
    purchaseItems[r.m].push(w);
  }
  return { res, purchases, purchaseItems };
}

function buildPlan(base, sched) {
  let cum = 0;
  return base.rows.map((r, i) => {
    cum += sched.purchases[i];
    return { ...r, purchase: sched.purchases[i], items: sched.purchaseItems[i], cash: r.cash - cum, total: r.cash - cum + r.inv };
  });
}
function aggregateYears(plan) {
  const map = new Map();
  const keys = ['salary', 'bonus', 'other', 'income', 'fixed', 'variable', 'living', 'contrib', 'gain', 'purchase', 'net'];
  for (const r of plan) {
    const y = Math.floor(r.t / 12);
    if (!map.has(y)) map.set(y, { y, months: 0, items: [], firstT: r.t, ...Object.fromEntries(keys.map((k) => [k, 0])) });
    const a = map.get(y);
    a.months++;
    for (const k of keys) a[k] += r[k];
    a.items.push(...r.items);
    a.cash = r.cash; a.inv = r.inv; a.total = r.total; a.lastT = r.t; a.lastI = r.i;
  }
  return Array.from(map.values());
}

// ---------- 入力UI ----------
const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
function setPath(obj, path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], obj)[last] = v; }

function bindInputs() {
  for (const inp of $$('[data-bind]')) {
    const path = inp.dataset.bind;
    const man = inp.hasAttribute('data-man');
    const handler = () => {
      let val;
      if (inp.type === 'checkbox') val = inp.checked;
      else if (inp.type === 'number' || inp.type === 'range') val = inp.value === '' ? '' : man ? fromMan(inp.value) : num(inp.value);
      else val = inp.value;
      if (path === 'settings.startYM' && ymParse(val) == null) return;
      setPath(state, path, val);
      update();
    };
    inp.oninput = handler;
    inp.onchange = handler;
  }
  refreshBound(true);
}
function refreshBound(all = false) {
  for (const inp of $$('[data-bind]')) {
    if (!all && inp === document.activeElement) continue;
    const v = getPath(state, inp.dataset.bind);
    if (inp.type === 'checkbox') inp.checked = !!v;
    else inp.value = inp.hasAttribute('data-man') ? toMan(v) : (v ?? '');
  }
}

function renderBonusMonths() {
  const box = $('#bonus-months');
  box.innerHTML = '';
  box.append(el('span', { class: 'lbl' }, 'ボーナス月'));
  for (let m = 1; m <= 12; m++) {
    const on = state.bonus.months.includes(m);
    box.append(el('button', {
      type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on),
      onclick: () => {
        const set = new Set(state.bonus.months);
        if (set.has(m)) set.delete(m); else set.add(m);
        state.bonus.months = Array.from(set).sort((a, b) => a - b);
        renderBonusMonths(); update();
      },
    }, `${m}月`));
  }
}

const LIST_IDS = { incomes: 'list-incomes', fixed: 'list-fixed', variable: 'list-variable', salaryChanges: 'list-salaryChanges' };
function renderItemList(key) {
  const box = $(`#${LIST_IDS[key]}`);
  box.innerHTML = '';
  if (!state[key].length) box.append(el('div', { class: 'empty' }, 'まだありません。上のチップか「追加」ボタンから登録できます。'));
  state[key].forEach((it, idx) => {
    const rerender = () => renderItemList(key);
    const freqSel = el('select', { 'aria-label': '頻度', onchange: (e) => { it.freq = e.target.value; rerender(); update(); } },
      ...Object.entries(FREQ_LABEL).map(([v, l]) => el('option', { value: v, selected: it.freq === v }, l)));
    const opts = el('div', { class: 'opts' }, freqSel);
    if (it.freq === 'yearly') {
      opts.append(el('select', { 'aria-label': '月', onchange: (e) => { it.month = num(e.target.value); update(); } },
        ...Array.from({ length: 12 }, (_, i) => el('option', { value: i + 1, selected: num(it.month) === i + 1 }, `${i + 1}月`))));
    }
    if (it.freq === 'once') {
      opts.append(el('input', { type: 'month', value: it.date, 'aria-label': '発生月', oninput: (e) => { it.date = e.target.value; update(); } }));
    } else if (!it.start && !it.end && !ui.has(it.id)) {
      opts.append(el('button', { type: 'button', class: 'linkish', onclick: () => { ui.add(it.id); rerender(); } }, '＋期間を指定'));
    } else {
      opts.append(
        el('input', { type: 'month', value: it.start, 'aria-label': '開始月', title: '開始月（空欄なら最初から）', oninput: (e) => { it.start = e.target.value; update(); } }),
        '〜',
        el('input', { type: 'month', value: it.end, 'aria-label': '終了月', title: '終了月（空欄なら最後まで）', oninput: (e) => { it.end = e.target.value; update(); } }));
    }
    box.append(el('div', { class: 'row' },
      el('input', { type: 'text', value: it.name, placeholder: '項目名', 'aria-label': '項目名', oninput: (e) => { it.name = e.target.value; update(); } }),
      moneyInput(it.amount, (v) => { it.amount = v; update(); }),
      el('button', { type: 'button', class: 'del', title: '削除', 'aria-label': `${it.name || '項目'}を削除`, onclick: () => { state[key].splice(idx, 1); rerender(); update(); } }, '×'),
      opts));
  });
}

function renderSalaryChanges() {
  const box = $('#list-salaryChanges');
  box.innerHTML = '';
  if (!state.salaryChanges.length) box.append(el('div', { class: 'empty' }, '予定はありません'));
  state.salaryChanges.forEach((c, idx) => {
    const bonusInp = el('input', { type: 'number', step: 1, value: toMan(c.bonus), placeholder: '変更なし', 'aria-label': '変更後のボーナス（万円）',
      oninput: (e) => { c.bonus = e.target.value === '' ? '' : fromMan(e.target.value); update(); } });
    box.append(el('div', { class: 'row' },
      el('input', { type: 'month', value: c.ym, 'aria-label': '変更する月', oninput: (e) => { c.ym = e.target.value; update(); } }),
      moneyInput(c.amount, (v) => { c.amount = v; update(); }, { step: 0.5, label: '変更後の手取り月給（万円）' }),
      el('button', { type: 'button', class: 'del', title: '削除', 'aria-label': '変更予定を削除', onclick: () => { state.salaryChanges.splice(idx, 1); renderSalaryChanges(); update(); } }, '×'),
      el('div', { class: 'opts' }, 'この月から手取り月給を左の金額に。ボーナス', el('div', { class: 'money', style: 'width:130px' }, bonusInp, el('span', { class: 'unit' }, '万円')))));
  });
}

function renderPresets() {
  for (const box of $$('[data-presets]')) {
    const key = box.dataset.presets;
    box.innerHTML = '';
    for (const [name, man, freq = 'monthly', month = 1] of PRESETS[key]) {
      const sub = key === 'wishes' ? `${man}万` : freq === 'monthly' ? `月${man}万` : freq === 'yearly' ? `年${man}万` : `${man}万`;
      box.append(el('button', {
        type: 'button', class: 'chip',
        onclick: () => {
          if (key === 'wishes') { state.wishes.push({ ...blankWish(), name, amount: Math.round(man * MAN) }); renderWishes(); }
          else {
            const it = item(name, man, freq, month);
            if (freq === 'once') it.date = ymFmt(ymParse(state.settings.startYM) + 1);
            state[key].push(it); renderItemList(key);
          }
          update();
          toast(`「${name}」を追加しました。金額は自由に変えられます`);
        },
      }, `＋${name}`, el('small', {}, sub)));
    }
  }
}

function renderWishes() {
  const box = $('#list-wishes');
  box.innerHTML = '';
  if (!state.wishes.length) box.append(el('div', { class: 'empty' }, '欲しいもの・行きたい旅行などを追加してみましょう'));
  state.wishes.forEach((w, idx) => {
    const move = (d) => {
      const j = idx + d;
      if (j < 0 || j >= state.wishes.length) return;
      [state.wishes[idx], state.wishes[j]] = [state.wishes[j], state.wishes[idx]];
      renderWishes(); update();
    };
    const monthField = (label, key, title) => el('label', { title },
      label, el('input', { type: 'month', value: w[key], oninput: (e) => { w[key] = e.target.value; update(); } }));
    box.append(el('div', { class: `wish${w.enabled ? '' : ' off'}` },
      el('div', { class: 'order' },
        el('button', { type: 'button', 'aria-label': '優先度を上げる', title: '優先度を上げる', disabled: idx === 0, onclick: () => move(-1) }, '▲'),
        el('span', { class: 'n', title: '優先順位' }, String(idx + 1)),
        el('button', { type: 'button', 'aria-label': '優先度を下げる', title: '優先度を下げる', disabled: idx === state.wishes.length - 1, onclick: () => move(1) }, '▼')),
      el('input', { type: 'text', value: w.name, placeholder: '欲しいもの・旅行など', 'aria-label': '名前', oninput: (e) => { w.name = e.target.value; update(); } }),
      moneyInput(w.amount, (v) => { w.amount = v; update(); }, { step: 1 }),
      el('div', { class: 'tools' },
        el('label', { class: 'switch', title: '計画に含める' },
          el('input', { type: 'checkbox', checked: w.enabled, 'aria-label': '計画に含める', onchange: (e) => { w.enabled = e.target.checked; renderWishes(); update(); } }),
          el('span', { class: 'knob' })),
        el('button', { type: 'button', class: 'del', 'aria-label': `${w.name || '欲しいもの'}を削除`, title: '削除', onclick: () => { state.wishes.splice(idx, 1); renderWishes(); update(); } }, '×')),
      el('div', { class: 'opts' },
        monthField('この月以降', 'earliest', 'この月より前には買わない（空欄なら制限なし）'),
        monthField('希望期限', 'deadline', 'この月までに欲しい（遅れるとお知らせ）'),
        monthField('購入月を指定', 'fixedYM', '購入月を固定（下限割れでも購入扱い）'),
        el('label', { title: '分割払いの回数' }, '支払い',
          el('select', { onchange: (e) => { w.installments = num(e.target.value); update(); } },
            ...INSTALLMENTS.map((n) => el('option', { value: n, selected: num(w.installments || 1) === n }, n === 1 ? '一括' : `${n}回払い`))))),
      el('div', { class: 'result', id: `wres-${w.id}` })));
  });
}

function setTab(id) {
  view.tab = id;
  for (const b of $$('[data-tab]')) { const on = b.dataset.tab === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== id;
}

function renderAllInputs() {
  bindInputs();
  renderBonusMonths();
  renderSalaryChanges();
  for (const k of ['incomes', 'fixed', 'variable']) renderItemList(k);
  renderWishes();
}

// ---------- 出力 ----------
let last = null;

function update() {
  save();
  refreshBound();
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
  last = { base, scheds, solo, sched, plan, years: aggregateYears(plan), floor: floorValue(state) };

  renderSideInfo();
  renderKpis();
  renderAlerts();
  renderWishResults();
  renderCompare();
  renderTimeline();
  drawCharts();
  renderBreakdown();
  renderTable();
}

function renderSideInfo() {
  const inc = num(state.salary) + num(state.bonus.amount) * state.bonus.months.length / 12 + monthlyEq(state.incomes);
  $('#sum-income').textContent = fmtMan(inc);
  $('#sum-fixed').textContent = fmtMan(monthlyEq(state.fixed));
  $('#sum-variable').textContent = fmtMan(monthlyEq(state.variable) * varFactor(state));
  $('#floor-value').textContent = fmtMan(last.floor);
  const months = state.settings.floorMode === 'months';
  $('#floor-amount').hidden = months;
  $('#floor-months').hidden = !months;
  $('#slider-floor').hidden = months;
  for (const b of $$('[data-floormode]')) b.classList.toggle('on', b.dataset.floormode === state.settings.floorMode);
  const pct = num(state.adjust.variablePct);
  $('#sv-variable').textContent = `${pct > 0 ? '+' : ''}${pct}%`;
  $('#sv-monthly').textContent = fmtMan(num(state.invest.monthly));
  $('#sv-rate').textContent = `${num(state.invest.rate)}%`;
  $('#sv-floor').textContent = fmtMan(num(state.settings.floor), 0);
}

function renderKpis() {
  const { plan, base, sched, floor } = last;
  const first12 = plan.slice(0, 12);
  const k12 = 12 / first12.length;
  const yearNet = first12.reduce((a, r) => a + r.net, 0) * k12;
  const yearIncome = first12.reduce((a, r) => a + r.income, 0) * k12;
  const yearContrib = first12.reduce((a, r) => a + r.contrib, 0) * k12;
  const saveRate = yearIncome > 0 ? ((yearNet + yearContrib) / yearIncome) * 100 : 0;
  const monthlyOnly = (l) => l.filter((i) => i.freq === 'monthly');
  const monthlyNet = num(state.salary) + monthlyEq(monthlyOnly(state.incomes)) - monthlyEq(monthlyOnly(state.fixed))
    - monthlyEq(monthlyOnly(state.variable)) * varFactor(state) - num(state.invest.monthly);
  const end = plan[plan.length - 1];
  let minI = 0;
  plan.forEach((r, i) => { if (r.cash < plan[minI].cash) minI = i; });
  const active = state.wishes.filter((w) => w.enabled && num(w.amount) > 0);
  const bought = active.filter((w) => sched.res[w.id] && sched.res[w.id].m != null).length;
  const goal = num(state.settings.goal);
  const hit = goal > 0 ? plan.find((r) => r.total >= goal) : null;
  const tiles = [
    ['c-blue', '毎月の収支', fmtManSigned(monthlyNet), monthlyNet >= 0 ? 'plus' : 'minus', 'ボーナス・年払いを除いた、積立後の残り'],
    ['c-aqua', '貯蓄率（1年目）', `${saveRate.toFixed(1)}<small>%</small>`, saveRate >= 0 ? 'plus' : 'minus', `年間 ${fmtManSigned(yearNet)} ＋ 積立 ${fmtMan(yearContrib)}`],
    ['c-green', `${Math.round(base.N / 12 * 10) / 10}年後の総資産`, fmtMan(end.total, 0), '', `預金 ${fmtMan(end.cash, 0)} ／ 投資 ${fmtMan(end.inv, 0)}`],
    ['c-orange', 'いちばん少ない預金', fmtMan(plan[minI].cash, 0), plan[minI].cash < floor ? 'minus' : '', `${ymLabel(plan[minI].t)}（下限 ${fmtMan(floor, 0)}）`],
    ['c-violet', '期間内に買えるもの', `${bought}<small>/ ${active.length}件</small>`, '', STRATEGIES.find((s) => s.id === view.strategy).name],
  ];
  if (goal > 0) tiles.splice(3, 0, ['c-yellow', `目標 ${fmtMan(goal, 0)}`, hit ? ymLabel(hit.t) : '期間内は未達', '', hit ? `${monthsFrom(hit.i)}${ageTxt(state, hit.t)}` : `期間末 ${fmtMan(end.total, 0)}`]);
  // 値の中の <small> だけは固定マークアップ、それ以外はエスケープ済み
  $('#kpis').innerHTML = tiles.map(([c, k, v, cls, d]) =>
    `<div class="kpi ${c}"><div class="k">${esc(k)}</div><div class="v ${cls}">${v.includes('<small>') ? v : esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('');
}

function renderAlerts() {
  const { base, plan, floor, sched } = last;
  const incl = !!state.settings.floorIncludesInvest;
  const msgs = [];
  const v0 = base.rows.find((r) => r.cash + (incl ? r.inv : 0) < floor);
  if (v0) msgs.push(['bad', `欲しいものを買わなくても、${ymLabel(v0.t)}に${incl ? '預金＋投資' : '預金'}が貯蓄の下限（${fmtMan(floor, 0)}）を下回ります。支出・積立額・下限を見直してみましょう。この月より前には購入を計画できません。`]);
  const neg = plan.find((r) => r.cash < 0);
  if (neg) msgs.push(['bad', `${ymLabel(neg.t)}に預金がマイナスになります。`]);
  const fixedNg = state.wishes.filter((w) => w.enabled && sched.res[w.id] && sched.res[w.id].fixed && !sched.res[w.id].ok);
  if (fixedNg.length) msgs.push(['warn', `購入月を指定した「${fixedNg.map((w) => w.name || '(無題)').join('」「')}」は、その月に買うと貯蓄の下限を割ります（または期間外です）。`]);
  $('#alerts').innerHTML = msgs.map(([c, m]) => `<div class="alert ${c}"><span class="ic" style="--c:${c === 'bad' ? 'var(--bad)' : 'var(--yellow)'}">!</span><span>${esc(m)}</span></div>`).join('');
}

function renderWishResults() {
  const { sched, solo, base } = last;
  for (const w of state.wishes) {
    const box = document.getElementById(`wres-${w.id}`);
    if (!box) continue;
    if (!w.enabled) { box.innerHTML = '<span class="when off">計画から外しています</span>'; continue; }
    if (num(w.amount) <= 0) { box.innerHTML = '<span class="when off">金額を入れてください</span>'; continue; }
    const r = sched.res[w.id], s = solo[w.id];
    let main;
    if (r.m == null) main = `<span class="when ng">${esc(r.reason)}</span>`;
    else {
      const cls = r.fixed && !r.ok ? 'ng' : r.late ? 'late' : '';
      const tail = r.fixed && !r.ok ? '（下限割れ）' : r.late ? '（期限に遅れ）' : r.fixed ? '（指定月）' : 'に買えます';
      main = `<span class="when ${cls}">${ymLabel(base.start + r.m)}${tail} <small>${monthsFrom(r.m)}${esc(ageTxt(state, base.start + r.m))}</small></span>`;
    }
    const n = Math.max(1, num(w.installments) || 1);
    const per = n > 1 ? `<span>毎月 ${fmtMan(num(w.amount) / n)} × ${n}回</span>` : '';
    const soloTxt = s && s.m != null ? ymLabel(base.start + s.m) : '期間内は不可';
    box.innerHTML = `${main}${per}<span>これだけ買うなら: ${soloTxt}</span>`;
  }
}

function renderCompare() {
  const { scheds, solo, base } = last;
  const active = state.wishes.filter((w) => w.enabled && num(w.amount) > 0);
  const cell = (r, selected) => {
    const c = selected ? ' class="sel"' : '';
    if (!r) return `<td${c}>—</td>`;
    if (r.m == null) return `<td${c}><span class="tag ng">期間内は不可</span></td>`;
    const tag = r.fixed && !r.ok ? '<span class="tag ng">下限割れ</span>' : r.late ? '<span class="tag late">遅れ</span>' : '';
    return `<td${c}>${ymLabel(base.start + r.m)}${tag}<br><span class="s">${monthsFrom(r.m)}</span></td>`;
  };
  let h = '<table><thead><tr><th>欲しいもの</th><th>金額</th><th>これだけ買うなら</th>';
  for (const st of STRATEGIES) h += `<th class="pick${st.id === view.strategy ? ' on' : ''}" data-strategy="${st.id}" title="${esc(st.desc)}"><span>${esc(st.name)}</span></th>`;
  h += '</tr></thead><tbody>';
  if (!active.length) h += `<tr><td colspan="${3 + STRATEGIES.length}">欲しいものを追加すると、ここで比較できます。</td></tr>`;
  for (const w of active) {
    h += `<tr><td>${esc(w.name || '(無題)')}</td><td>${fmtMan(num(w.amount))}</td>${cell(solo[w.id], false)}`;
    for (const st of STRATEGIES) h += cell(scheds[st.id].res[w.id], st.id === view.strategy);
    h += '</tr>';
  }
  if (active.length) {
    const sumRow = (label, f) => `<tr class="total"><td>${label}</td><td></td><td></td>${STRATEGIES.map((st) => `<td${st.id === view.strategy ? ' class="sel"' : ''}>${f(scheds[st.id])}</td>`).join('')}</tr>`;
    h += sumRow('ぜんぶ揃う月', (sc) => {
      const ms = active.map((w) => sc.res[w.id].m);
      return ms.some((m) => m == null) ? `${ms.filter((m) => m != null).length}/${ms.length}件` : ymLabel(base.start + Math.max(...ms));
    });
    h += sumRow('遅れ・買えない', (sc) => `${active.filter((w) => sc.res[w.id].late || sc.res[w.id].m == null).length}件`);
    h += sumRow('期間末の総資産', (sc) => { const p = buildPlan(base, sc); return fmtMan(p[p.length - 1].total, 0); });
  }
  h += '</tbody></table>';
  const box = $('#compare');
  box.innerHTML = h;
  for (const th of $$('th[data-strategy]', box)) th.onclick = () => { view.strategy = th.dataset.strategy; update(); };
}

function renderTimeline() {
  const { sched, base } = last;
  $('#timeline-strategy').textContent = STRATEGIES.find((s) => s.id === view.strategy).name;
  const box = $('#timeline');
  box.innerHTML = '';
  const active = state.wishes.filter((w) => w.enabled && num(w.amount) > 0);
  if (!active.length) return;
  const W = Math.max(box.clientWidth || 700, 300);
  const left = Math.min(170, W * 0.32), right = 12, rowH = 34, top = 22;
  const H = top + active.length * rowH + 6;
  const n = base.N;
  const x = (m) => left + (m / Math.max(1, n - 1)) * (W - left - right);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '購入タイムライン' });
  let lastX = -99;
  for (let i = 0; i < n; i++) {
    const t = base.start + i;
    if (t % 12 === 0 || i === 0) {
      s.append(svg('line', { x1: x(i), x2: x(i), y1: top - 4, y2: H, style: 'stroke:var(--grid)' }));
      if (x(i) - lastX > 34) { s.append(svg('text', { x: x(i) + 2, y: 12 }, `${Math.floor(t / 12)}`)); lastX = x(i); }
    }
  }
  active.forEach((w, k) => {
    const y = top + k * rowH + rowH / 2;
    const r = sched.res[w.id];
    const name = w.name || '(無題)';
    const maxCh = Math.max(4, Math.floor(left / 14));
    s.append(svg('text', { x: 0, y: y + 4, class: 'name' }, name.length > maxCh ? `${name.slice(0, maxCh - 1)}…` : name));
    const e = ymParse(w.earliest), d = ymParse(w.deadline);
    const from = e == null ? 0 : Math.max(0, e - base.start);
    const to = d == null ? n - 1 : Math.min(n - 1, d - base.start);
    if (to >= from) s.append(svg('rect', { x: x(from), y: y - 6, width: Math.max(4, x(to) - x(from)), height: 12, rx: 6, style: 'fill:color-mix(in srgb, var(--blue) 18%, transparent)' }));
    if (r && r.m != null) {
      const bad = r.late || (r.fixed && !r.ok);
      s.append(svg('circle', { cx: x(r.m), cy: y, r: 7, style: `fill:${bad ? 'var(--bad)' : 'var(--blue)'};stroke:var(--surface);stroke-width:2` }));
      const lbl = ymShort(base.start + r.m);
      const flip = x(r.m) + 60 > W;
      s.append(svg('text', { x: flip ? x(r.m) - 11 : x(r.m) + 11, y: y + 4, 'text-anchor': flip ? 'end' : 'start', style: 'fill:var(--ink);font-weight:800;font-size:12px' }, lbl));
    } else {
      s.append(svg('text', { x: W - right, y: y + 4, 'text-anchor': 'end', style: 'fill:var(--bad-ink);font-weight:700' }, '期間内は不可'));
    }
  });
  box.append(s);
}

// ---------- グラフ ----------
function niceTicks(min, max, count = 5) {
  if (min === max) max = min + 1;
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
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
const tipRow = (color, label, v) => `<div class="r"><span>${color ? `<i style="background:${color}"></i>` : ''}${esc(label)}</span><span>${esc(v)}</span></div>`;

function lineChart(box, cfg) {
  box.innerHTML = '';
  const W = Math.max(box.clientWidth || 800, 300), narrow = W < 560, H = narrow ? 260 : 360;
  const m = { l: 52, r: narrow ? 10 : 64, t: 14, b: 26 };
  const n = cfg.n, pw = W - m.l - m.r, ph = H - m.t - m.b;
  const vals = cfg.series.flatMap((s) => s.values);
  for (const r of cfg.refs) vals.push(r.v);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(...vals) * 1.04);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const x = (i) => m.l + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw);
  const y = (v) => m.t + ph - ((v - y0) / (y1 - y0)) * ph;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': cfg.title });
  const g = svg('g', { class: 'grid' });
  s.append(g);
  for (const t of ticks) {
    g.append(svg('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }));
    s.append(svg('text', { x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end' }, fmtAxis(t)));
  }
  if (y0 < 0) s.append(svg('line', { class: 'axis', x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }));
  for (const i of cfg.xTickIdx(Math.max(2, Math.floor(pw / 64)))) s.append(svg('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }, cfg.xTick(i)));
  // 下限・目標
  for (const r of cfg.refs) {
    if (r.kind === 'floor' && r.v > y0) s.append(svg('rect', { class: 'floor-zone', x: m.l, y: y(r.v), width: pw, height: Math.max(0, y(y0) - y(r.v)) }));
    s.append(svg('line', { class: r.kind, x1: m.l, x2: W - m.r, y1: y(r.v), y2: y(r.v) }));
    s.append(svg('text', { x: m.l + 6, y: y(r.v) - 5, style: `fill:${r.kind === 'goal' ? 'var(--violet)' : 'var(--ink)'};font-weight:700` }, r.label));
  }
  for (const se of cfg.series) {
    const d = se.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    s.append(svg('path', { d, fill: 'none', style: `stroke:${se.color};stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round` }));
  }
  if (!narrow) {
    const labels = cfg.series.map((se) => ({ name: se.name, yy: y(se.values[n - 1]) })).sort((a, b) => a.yy - b.yy);
    for (let k = 1; k < labels.length; k++) if (labels[k].yy - labels[k - 1].yy < 15) labels[k].yy = labels[k - 1].yy + 15;
    for (const lb of labels) s.append(svg('text', { x: W - m.r + 8, y: lb.yy + 4, class: 'label-strong' }, lb.name));
  }
  for (const mk of cfg.markers) s.append(svg('circle', { cx: x(mk.i), cy: y(mk.v), r: 6, style: 'fill:var(--violet);stroke:var(--surface);stroke-width:2' }));
  // ホバー
  const cross = svg('line', { class: 'cross', y1: m.t, y2: m.t + ph, visibility: 'hidden' });
  const dots = cfg.series.map((se) => svg('circle', { r: 5, visibility: 'hidden', style: `fill:${se.color};stroke:var(--surface);stroke-width:2` }));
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
  const W = Math.max(box.clientWidth || 600, 280), H = 280;
  const m = { l: 52, r: 8, t: 12, b: 26 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const n = cfg.groups.length;
  if (!n) return;
  const maxV = Math.max(1, ...cfg.groups.map((gr) => Math.max(...gr.bars.map((b) => b.segs.reduce((a, sg) => a + Math.max(0, sg.v), 0)))));
  const ticks = niceTicks(0, maxV * 1.04);
  const y1 = ticks[ticks.length - 1];
  const y = (v) => m.t + ph - (v / y1) * ph;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': cfg.title });
  for (const t of ticks) {
    s.append(svg('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), style: 'stroke:var(--grid)' }));
    s.append(svg('text', { x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end' }, fmtAxis(t)));
  }
  const gw = pw / n, nb = cfg.groups[0].bars.length;
  const bw = Math.max(3, Math.min(26, (gw * 0.72 - (nb - 1) * 2) / nb));
  const every = Math.ceil(n / Math.max(1, Math.floor(pw / 46)));
  cfg.groups.forEach((gr, gi) => {
    const gx = m.l + gi * gw + (gw - (bw * nb + 2 * (nb - 1))) / 2;
    gr.bars.forEach((b, bi) => {
      let acc = 0;
      const bx = gx + bi * (bw + 2);
      b.segs.forEach((sg, si) => {
        if (sg.v <= 0) return;
        const yTop = y(acc + sg.v), yBot = y(acc) - (acc > 0 ? 2 : 0);
        const h = Math.max(0, yBot - yTop);
        const isTop = b.segs.slice(si + 1).every((o) => o.v <= 0);
        const r = isTop ? Math.min(4, bw / 2, h) : 0;
        const d = `M${bx},${yTop + h}V${yTop + r}${r ? `Q${bx},${yTop} ${bx + r},${yTop}` : ''}H${bx + bw - r}${r ? `Q${bx + bw},${yTop} ${bx + bw},${yTop + r}` : ''}V${yTop + h}Z`;
        s.append(svg('path', { d, style: `fill:${sg.color}` }));
        acc += sg.v;
      });
    });
    if (gi % every === 0) s.append(svg('text', { x: m.l + gi * gw + gw / 2, y: H - 8, 'text-anchor': 'middle' }, gr.label));
    const hit = svg('rect', { x: m.l + gi * gw, y: m.t, width: gw, height: ph, fill: 'transparent' });
    hit.addEventListener('pointermove', (ev) => { hit.setAttribute('style', 'fill:var(--ink);opacity:0.05'); showTip(cfg.tooltip(gi), ev); });
    hit.addEventListener('pointerleave', () => { hit.removeAttribute('style'); hideTip(); });
    s.append(hit);
  });
  s.append(svg('line', { class: 'axis', x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), style: 'stroke:var(--axis)' }));
  box.append(s);
}

function drawCharts() {
  if (!last) return;
  const { plan, years, floor } = last;
  const incl = !!state.settings.floorIncludesInvest;
  const goal = num(state.settings.goal);
  const limit = view.range ? Math.min(plan.length, view.range * 12) : plan.length;
  const rows = plan.slice(0, limit);

  $('#legend-assets').innerHTML = [
    '<span><i style="background:var(--s1)"></i>預金</span>',
    '<span><i style="background:var(--s2)"></i>投資</span>',
    '<span><i style="background:var(--s3)"></i>総資産</span>',
    `<span><i class="dash"></i>貯蓄の下限（${incl ? '預金＋投資' : '預金'}で判定）</span>`,
    goal > 0 ? '<span><i class="dot2"></i>目標の総資産</span>' : '',
    '<span><i class="dot" style="background:var(--violet)"></i>欲しいものを購入</span>',
  ].join('');

  let pts;
  if (view.unit === 'month') pts = rows.map((r) => ({ ...r, flow: r.net - r.purchase, label: `${ymLabel(r.t)}${ageTxt(state, r.t)}` }));
  else pts = aggregateYears(rows).map((a) => ({ ...plan[a.lastI], items: a.items, flow: a.net - a.purchase, label: `${a.y}年${a.lastT % 12 === 11 ? '末' : `${(a.lastT % 12) + 1}月時点`}${ageTxt(state, a.lastT)}` }));
  const n = pts.length;
  const markKey = incl ? 'total' : 'cash';
  const refs = [{ kind: 'floor', v: floor, label: `下限 ${fmtMan(floor, 0)}` }];
  if (goal > 0) refs.push({ kind: 'goal', v: goal, label: `目標 ${fmtMan(goal, 0)}` });
  lineChart($('#chart-assets'), {
    title: '資産のうつりかわり',
    n,
    series: [
      { name: '預金', color: 'var(--s1)', values: pts.map((r) => r.cash) },
      { name: '投資', color: 'var(--s2)', values: pts.map((r) => r.inv) },
      { name: '総資産', color: 'var(--s3)', values: pts.map((r) => r.total) },
    ],
    refs,
    markers: pts.map((r, i) => (r.items.length ? { i, v: r[markKey] } : null)).filter(Boolean),
    xTickIdx: (max) => {
      const idx = pts.map((_, i) => i);
      if (view.unit === 'year') { const every = Math.ceil(n / max); return idx.filter((i) => i % every === 0); }
      if (n <= 24) { const st = n <= 12 ? 1 : 3; return idx.filter((i) => i % st === 0); }
      const stepY = Math.max(1, Math.ceil(Math.ceil(n / 12) / max));
      return idx.filter((i) => pts[i].t % 12 === 0 && Math.floor(pts[i].t / 12) % stepY === 0);
    },
    xTick: (i) => (view.unit === 'month' && n <= 24 ? ymShort(pts[i].t) : `${Math.floor(pts[i].t / 12)}`),
    tooltip: (i) => {
      const r = pts[i];
      let h = `<div class="t">${esc(r.label)}</div>`;
      h += tipRow('var(--s1)', '預金', fmtMan(r.cash)) + tipRow('var(--s2)', '投資', fmtMan(r.inv)) + tipRow('var(--s3)', '総資産', fmtMan(r.total));
      h += `<div class="p">${tipRow('', view.unit === 'month' ? 'この月の預金の増減' : 'この年の預金の増減', fmtManSigned(r.flow))}</div>`;
      if (r.items.length) h += `<div class="p"><b>購入</b>${r.items.map((w) => tipRow('var(--violet)', w.name || '(無題)', fmtMan(num(w.amount)))).join('')}</div>`;
      return h;
    },
  });

  const ys = years.filter((a) => a.lastI < limit);
  $('#legend-annual').innerHTML = [
    '<span><i class="sq" style="background:var(--s1)"></i>収入</span>',
    '<span><i class="sq" style="background:var(--s2)"></i>生活費（固定＋変動）</span>',
    '<span><i class="sq" style="background:var(--violet)"></i>欲しいもの</span>',
  ].join('');
  barChart($('#chart-annual'), {
    title: '年間の収入と支出',
    groups: ys.map((a) => ({
      label: `${a.y}`,
      bars: [{ segs: [{ v: a.income, color: 'var(--s1)' }] }, { segs: [{ v: a.living, color: 'var(--s2)' }, { v: a.purchase, color: 'var(--violet)' }] }],
    })),
    tooltip: (gi) => {
      const a = ys[gi];
      let h = `<div class="t">${a.y}年${a.months < 12 ? `（${a.months}ヶ月分）` : ''}${esc(ageTxt(state, a.lastT))}</div>`;
      h += tipRow('var(--s1)', '収入', fmtMan(a.income)) + tipRow('', '　給与', fmtMan(a.salary)) + tipRow('', '　ボーナス', fmtMan(a.bonus)) + tipRow('', '　その他', fmtMan(a.other));
      h += tipRow('var(--s2)', '生活費', fmtMan(a.living)) + tipRow('var(--violet)', '欲しいもの', fmtMan(a.purchase));
      h += `<div class="p">${tipRow('', '投資に積立', fmtMan(a.contrib))}${tipRow('', '運用益', fmtMan(a.gain))}${tipRow('', '預金の増減', fmtManSigned(a.net - a.purchase))}</div>`;
      if (a.items.length) h += `<div class="p"><b>購入</b>${a.items.map((w) => tipRow('', w.name || '(無題)', fmtMan(num(w.amount)))).join('')}</div>`;
      return h;
    },
  });
}

function renderBreakdown() {
  const vf = varFactor(state);
  const income = num(state.salary) + num(state.bonus.amount) * state.bonus.months.length / 12 + monthlyEq(state.incomes);
  const fixed = monthlyEq(state.fixed), variable = monthlyEq(state.variable) * vf;
  const invest = num(state.invest.monthly) + num(state.invest.bonusExtra) * state.bonus.months.length / 12;
  const rest = income - fixed - variable - invest;
  const segs = [['固定費', fixed, 'var(--orange)'], ['変動費', variable, 'var(--pink)'], ['投資', invest, 'var(--aqua)'], ['預金へ', Math.max(0, rest), 'var(--blue)']];
  const total = Math.max(income, fixed + variable + invest);
  const box = $('#breakdown');
  if (total <= 0) { box.innerHTML = '<div class="empty">収入と支出を入れると表示されます</div>'; return; }
  let h = `<p class="hint">ボーナス・年払いも月割りにした、手取り ${fmtMan(income)} の内訳です。</p>`;
  h += '<div class="stackbar">' + segs.filter((s) => s[1] > 0).map(([nm, v, c]) => {
    const pct = (v / total) * 100;
    return `<div style="flex:${v} 1 0;background:${c}" title="${nm} ${fmtMan(v)}">${pct >= 12 ? `${nm} ${Math.round(pct)}%` : ''}</div>`;
  }).join('') + '</div>';
  h += `<div class="legend">${segs.map(([nm, v, c]) => `<span><i class="sq" style="background:${c}"></i>${nm} ${fmtMan(v)}</span>`).join('')}</div>`;
  if (rest < 0) h += `<div class="alert bad" style="margin-bottom:10px"><span class="ic" style="--c:var(--bad)">!</span><span>月平均で ${fmtMan(-rest)} の赤字です</span></div>`;
  const items = [
    ...state.fixed.map((it) => ({ name: it.name || '(無題)', v: it.freq === 'monthly' ? num(it.amount) : it.freq === 'yearly' ? num(it.amount) / 12 : 0, c: 'var(--orange)' })),
    ...state.variable.map((it) => ({ name: it.name || '(無題)', v: (it.freq === 'monthly' ? num(it.amount) : it.freq === 'yearly' ? num(it.amount) / 12 : 0) * vf, c: 'var(--pink)' })),
  ].filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const maxV = items.length ? items[0].v : 1;
  h += '<div class="bars">' + items.map((x) => `<div class="bar-row" style="--c:${x.c}"><span class="nm" title="${esc(x.name)}">${esc(x.name)}</span><span class="track"><span class="fill" style="display:block;width:${(x.v / maxV) * 100}%"></span></span><span class="val">${fmtMan(x.v)}<small>${income > 0 ? Math.round((x.v / income) * 100) : 0}%</small></span></div>`).join('') + '</div>';
  box.innerHTML = h;
}

function renderTable() {
  const { plan, years, floor } = last;
  const cols = [
    ['収入', (r) => r.income], ['生活費', (r) => r.living], ['投資積立', (r) => r.contrib], ['欲しいもの', (r) => r.purchase],
    ['預金の増減', (r) => r.net - r.purchase], ['運用益', (r) => r.gain], ['預金残高', (r) => r.cash], ['投資残高', (r) => r.inv], ['総資産', (r) => r.total],
  ];
  const monthly = view.tunit === 'month';
  const rows = monthly ? plan : years;
  let h = `<table><thead><tr><th>${monthly ? '月' : '年'}</th>${cols.map(([c]) => `<th>${c}</th>`).join('')}<th style="text-align:left">購入したもの</th></tr></thead><tbody>`;
  for (const r of rows) {
    const label = monthly ? `${ymLabel(r.t)}${ageTxt(state, r.t)}` : `${r.y}年${r.months < 12 ? `（${r.months}ヶ月）` : ''}${ageTxt(state, r.lastT)}`;
    h += `<tr${r.purchase > 0 ? ' class="purchase"' : ''}><td>${esc(label)}</td>`;
    for (const [c, f] of cols) {
      const v = f(r);
      const neg = v < 0 || (c === '預金残高' && !state.settings.floorIncludesInvest && v < floor);
      h += `<td${neg ? ' class="neg"' : ''}>${fmtMan(v)}</td>`;
    }
    h += `<td style="text-align:left">${esc(r.items.map((w) => w.name || '(無題)').join('、'))}</td></tr>`;
  }
  $('#cf-table').innerHTML = `${h}</tbody></table>`;
}

// ---------- イベント ----------
function init() {
  for (const b of $$('[data-tab]')) b.onclick = () => setTab(b.dataset.tab);
  for (const b of $$('[data-floormode]')) b.onclick = () => { state.settings.floorMode = b.dataset.floormode; update(); };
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
  $('#btn-adjust-reset').onclick = () => { state.adjust.variablePct = 0; update(); };

  for (const b of $$('[data-add]')) b.onclick = () => {
    const k = b.dataset.add;
    if (k === 'wishes') { state.wishes.push(blankWish()); renderWishes(); }
    else if (k === 'salaryChanges') {
      const c = blankChange();
      c.ym = ymFmt(ymParse(state.settings.startYM) + 12);
      c.amount = num(state.salary);
      state.salaryChanges.push(c); renderSalaryChanges();
    } else { state[k].push(blankItem()); renderItemList(k); }
    update();
  };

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
    const json = serialize(2);
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const a = el('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: `kakeibo-cashflow-${stamp}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    try { await navigator.clipboard.writeText(json); toast('書き出しました（クリップボードにもコピー済み）'); }
    catch (_) { toast('書き出しました'); }
  };
  $('#file-import').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      state = normalize(JSON.parse(await f.text()));
      renderAllInputs(); update();
      toast('データを読み込みました');
    } catch (err) {
      toast(`読み込めませんでした: ${err.message}`);
    }
    e.target.value = '';
  };

  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { drawCharts(); renderTimeline(); }, 150); });

  renderPresets();
  renderAllInputs();
  setTab(view.tab);
  update();
}

init();
