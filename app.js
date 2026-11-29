'use strict';

// ---- サービスの定義 ----
// newChatUrl: 本文を入れた状態で新しいチャットを開くURL（非公式の仕様。変わる可能性あり）
const SERVICES = {
  claude: {
    name: 'Claude',
    color: 'var(--claude)',
    home: 'https://claude.ai/new',
    newChatUrl: (q) => 'https://claude.ai/new?q=' + encodeURIComponent(q),
    defaultUsageUrl: 'https://claude.ai/settings/usage',
  },
  chatgpt: {
    name: 'ChatGPT',
    color: 'var(--chatgpt)',
    home: 'https://chatgpt.com/',
    newChatUrl: (q) => 'https://chatgpt.com/?q=' + encodeURIComponent(q),
    defaultUsageUrl: 'https://chatgpt.com/codex/settings/usage',
  },
};

const STORAGE_KEY = 'aihub:v1';
const WEEK_MS = 7 * 24 * 3600 * 1000;

function defaultServiceState(id) {
  return {
    windowHours: 5,
    windowEnd: null,   // 5時間枠が切れる時刻（ms）
    shortPct: null,    // 5時間枠の残り%（手入力）
    shortPctAt: null,
    weekPct: null,     // 週の枠の残り%（手入力）
    weekPctAt: null,
    weekDay: 1,        // リセット曜日（0=日）
    weekTime: '09:00',
    weekResetAt: null, // 貼り付けで分かった次の週リセット（ms）
    usageUrl: SERVICES[id].defaultUsageUrl,
    convs: [],         // { name, url }
  };
}

function loadState() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (_) {}
  const state = { services: {}, ui: { target: 'claude', conv: { claude: 'new', chatgpt: 'new' } } };
  for (const id of Object.keys(SERVICES)) {
    state.services[id] = Object.assign(defaultServiceState(id), saved?.services?.[id] || {});
  }
  if (saved?.ui) Object.assign(state.ui, saved.ui);
  return state;
}

let state = loadState();
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
}

// ---- 時間の計算 ----
// 次の週リセット。貼り付けで日時が分かっていればそれを使い、過ぎていたら1週間ずつ進める
function nextWeeklyReset(s, now = Date.now()) {
  if (s.weekResetAt) {
    let t = s.weekResetAt;
    while (t <= now) t += WEEK_MS;
    return t;
  }
  return lastWeeklyReset(s, now) + WEEK_MS;
}

function lastWeeklyReset(s, now = Date.now()) {
  const [hh, mm] = (s.weekTime || '00:00').split(':').map(Number);
  const d = new Date(now);
  d.setHours(hh, mm, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - Number(s.weekDay) + 7) % 7));
  if (d.getTime() > now) d.setDate(d.getDate() - 7);
  return d.getTime();
}

function fmtDuration(ms) {
  const totalMin = Math.max(0, Math.ceil(ms / 60000));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}日${h}時間`;
  if (h > 0) return `${h}時間${m}分`;
  return `${m}分`;
}

const WD = ['日', '月', '火', '水', '木', '金', '土'];
function fmtTime(ts) {
  const d = new Date(ts);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function fmtDateTime(ts) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]}) ${fmtTime(ts)}`;
}
function fmtAgo(ts) {
  if (Date.now() - ts < 60000) return 'たった今';
  return fmtDuration(Date.now() - ts) + '前';
}

// 送信したとき：枠が切れていれば新しい枠を始める
function recordSend(id) {
  const s = state.services[id];
  const now = Date.now();
  if (!s.windowEnd || s.windowEnd <= now) {
    s.windowEnd = now + s.windowHours * 3600 * 1000;
  }
  saveState();
}

// ---- 表示 ----
const $ = (sel) => document.querySelector(sel);
const esc = (str) => String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function meterHtml({ label, pct, note, sub }) {
  const has = typeof pct === 'number';
  const cls = !has ? '' : pct <= 0 ? 'empty' : pct <= 20 ? 'low' : '';
  return `
    <div class="meter">
      <div class="meter-top">
        <span class="meter-label">${label}</span>
        <span class="meter-pct ${has ? '' : 'none'}">${has ? `残り ${pct}%` : '残り：未入力'}</span>
      </div>
      <div class="bar ${cls}"><span style="width:${has ? Math.min(100, Math.max(0, pct)) : 0}%"></span></div>
      <div class="meter-sub"><span>${sub}</span><span>${note}</span></div>
    </div>`;
}

function renderCards() {
  const now = Date.now();
  const html = Object.entries(SERVICES).map(([id, svc]) => {
    const s = state.services[id];

    // 5時間枠
    let shortSub, shortPct = s.shortPct, shortNote = '';
    const active = s.windowEnd && s.windowEnd > now;
    if (active) {
      shortSub = `リセットまで ${fmtDuration(s.windowEnd - now)}（${fmtTime(s.windowEnd)}）`;
    } else {
      shortSub = '枠は未開始（次に送ると開始）';
    }
    if (typeof shortPct === 'number' && s.shortPctAt) {
      // 入力したあとに枠が切れていれば、リセット済みとみなす
      if (s.windowEnd && s.windowEnd <= now && s.shortPctAt < s.windowEnd) {
        shortPct = 100;
        shortNote = 'リセット済み';
      } else {
        shortNote = `${fmtAgo(s.shortPctAt)}に入力`;
      }
    }

    // 週の枠
    const nextReset = nextWeeklyReset(s, now);
    const lastReset = nextReset - WEEK_MS;
    let weekPct = s.weekPct, weekNote = '';
    if (typeof weekPct === 'number' && s.weekPctAt) {
      if (s.weekPctAt < lastReset) {
        weekPct = 100;
        weekNote = 'リセット済み';
      } else {
        weekNote = `${fmtAgo(s.weekPctAt)}に入力`;
      }
    }
    const weekSub = `リセット ${fmtDateTime(nextReset)}・あと${fmtDuration(nextReset - now)}`;

    return `
      <section class="card" style="--svc:${svc.color}">
        <div class="card-head">
          <h2>${svc.name}</h2>
          <a class="icon-btn" href="${esc(s.usageUrl)}" target="_blank" rel="noopener">使用状況</a>
          <button class="icon-btn strong" data-paste="${id}" type="button">貼り付け</button>
          <button class="icon-btn" data-edit="${id}" type="button" aria-label="設定">設定</button>
        </div>
        ${meterHtml({ label: `${s.windowHours}時間枠`, pct: shortPct, note: shortNote, sub: shortSub })}
        ${meterHtml({ label: '週の枠', pct: weekPct, note: weekNote, sub: weekSub })}
      </section>`;
  }).join('');
  $('#cards').innerHTML = html;
}

function renderComposer() {
  const target = state.ui.target;
  document.querySelectorAll('.seg-btn').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.service === target));
  });
  document.documentElement.style.setProperty('--accent', SERVICES[target].color);

  const sel = $('#convSelect');
  const convs = state.services[target].convs;
  sel.innerHTML = '<option value="new">新しいチャット</option>' +
    convs.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join('');
  const cur = state.ui.conv[target];
  sel.value = (cur === 'new' || convs[cur]) ? String(cur) : 'new';
}

function render() {
  renderCards();
  renderComposer();
}

// ---- トースト ----
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

// ---- 送信 ----
function copyText(text) {
  // ユーザーの操作の中で呼ぶ必要があるので、awaitせずに始める
  try {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      return;
    }
  } catch (_) {}
  fallbackCopy(text);
}
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (_) {}
  ta.remove();
}

$('#composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = state.ui.target;
  const svc = SERVICES[id];
  const text = $('#msg').value.trim();
  const convKey = $('#convSelect').value;

  let url;
  if (convKey === 'new') {
    url = text ? svc.newChatUrl(text) : svc.home;
    if (text) copyText(text); // 念のためコピーもしておく
  } else {
    const conv = state.services[id].convs[Number(convKey)];
    if (!conv) return;
    url = conv.url;
    if (text) copyText(text);
  }

  recordSend(id);
  $('#msg').value = '';
  autoGrow();
  renderCards();

  if (convKey !== 'new' && text) {
    toast('コピーしました。開いた会話で貼り付けて送信してください');
  }
  // 少し待ってトーストを見せてから開く
  setTimeout(() => { window.location.href = url; }, convKey !== 'new' && text ? 700 : 0);
});

// 送り先の切り替え
document.querySelectorAll('.seg-btn').forEach((b) => {
  b.addEventListener('click', () => {
    state.ui.target = b.dataset.service;
    saveState();
    renderComposer();
  });
});
$('#convSelect').addEventListener('change', (e) => {
  const v = e.target.value;
  state.ui.conv[state.ui.target] = v === 'new' ? 'new' : Number(v);
  saveState();
});

// 入力欄の高さを内容に合わせる
function autoGrow() {
  const ta = $('#msg');
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 'px';
}
$('#msg').addEventListener('input', autoGrow);

// ---- 設定ダイアログ ----
const dlg = $('#settings');
const form = $('#settingsForm');
let editingId = null;
let editingConvs = [];

function renderConvList() {
  $('#convList').innerHTML = editingConvs.length
    ? editingConvs.map((c, i) => `
        <div class="conv-item"><span>${esc(c.name)}</span>
          <button type="button" class="btn small" data-del="${i}">削除</button></div>`).join('')
    : '<p class="hint">まだありません。会話を開いてアドレスバーのURLをコピーし、ここに貼り付けます。</p>';
}

function openSettings(id) {
  editingId = id;
  const s = state.services[id];
  $('#settingsTitle').textContent = `${SERVICES[id].name} の設定`;
  form.windowHours.value = s.windowHours;
  form.shortPct.value = s.shortPct ?? '';
  form.shortH.value = '';
  form.shortM.value = '';
  form.weekPct.value = s.weekPct ?? '';
  form.weekDay.value = String(s.weekDay);
  form.weekTime.value = s.weekTime;
  form.usageUrl.value = s.usageUrl;
  editingConvs = s.convs.map((c) => ({ ...c }));
  $('#convName').value = '';
  $('#convUrl').value = '';
  renderConvList();
  dlg.showModal();
}

$('#cards').addEventListener('click', (e) => {
  const edit = e.target.closest('[data-edit]');
  if (edit) openSettings(edit.dataset.edit);
  const paste = e.target.closest('[data-paste]');
  if (paste) pasteFromClipboard(paste.dataset.paste);
});

// ---- 使用状況の貼り付け ----
// 読み取れた値を反映し、何を反映したかの説明を返す（何も読めなければ null）
function applyUsage(id, text) {
  const r = parseUsage(text);
  const s = state.services[id];
  const now = Date.now();
  const done = [];

  if (r.short.pct != null) { s.shortPct = r.short.pct; s.shortPctAt = now; }
  if (r.short.resetAt && r.short.resetAt > now) {
    s.windowEnd = r.short.resetAt;
  }
  if (r.short.pct != null || r.short.resetAt) {
    done.push(`${s.windowHours}時間枠 ` +
      [r.short.pct != null ? `残り${r.short.pct}%` : null,
       r.short.resetAt ? `${fmtTime(r.short.resetAt)}リセット` : null].filter(Boolean).join('・'));
  }

  if (r.week.pct != null) { s.weekPct = r.week.pct; s.weekPctAt = now; }
  if (r.week.resetAt && r.week.resetAt > now) {
    const d = new Date(r.week.resetAt);
    s.weekResetAt = r.week.resetAt;
    s.weekDay = d.getDay();
    s.weekTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (r.week.pct != null || r.week.resetAt) {
    done.push('週 ' +
      [r.week.pct != null ? `残り${r.week.pct}%` : null,
       r.week.resetAt ? `${fmtDateTime(r.week.resetAt)}リセット` : null].filter(Boolean).join('・'));
  }

  if (!done.length) return null;
  saveState();
  render();
  return done.join(' / ');
}

async function pasteFromClipboard(id) {
  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch (_) {
    // 読めない（許可されなかった等）ときは、手で貼り付ける画面を出す
  }
  const result = text ? applyUsage(id, text) : null;
  if (result) {
    toast('反映しました：' + result);
  } else {
    openPasteDialog(id, text);
  }
}

const pasteDlg = $('#pasteDialog');
let pasteId = null;
function openPasteDialog(id, text) {
  pasteId = id;
  $('#pasteTitle').textContent = `${SERVICES[id].name} の使用状況を貼り付け`;
  $('#pasteText').value = text || '';
  $('#pasteMsg').textContent = text
    ? '読み取れませんでした。使用状況ページの文字を全部選んでコピーしたものか確認してください。'
    : '下の欄を長押しして「ペースト」してください。';
  pasteDlg.showModal();
}
pasteDlg.addEventListener('close', () => {
  if (pasteDlg.returnValue !== 'apply' || !pasteId) return;
  const result = applyUsage(pasteId, $('#pasteText').value);
  toast(result ? '反映しました：' + result : '読み取れませんでした');
});

$('#convList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-del]');
  if (!btn) return;
  editingConvs.splice(Number(btn.dataset.del), 1);
  renderConvList();
});

$('#convAdd').addEventListener('click', () => {
  const name = $('#convName').value.trim();
  const url = $('#convUrl').value.trim();
  if (!/^https:\/\//.test(url)) { toast('https:// で始まるURLを入れてください'); return; }
  editingConvs.push({ name: name || url, url });
  $('#convName').value = '';
  $('#convUrl').value = '';
  renderConvList();
});

function numOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'save' || !editingId) return;
  const s = state.services[editingId];
  const now = Date.now();

  const wh = numOrNull(form.windowHours.value);
  if (wh && wh > 0) s.windowHours = wh;

  const sp = numOrNull(form.shortPct.value);
  if (sp !== s.shortPct) { s.shortPct = sp == null ? null : Math.min(100, Math.max(0, Math.round(sp))); s.shortPctAt = sp == null ? null : now; }

  const h = numOrNull(form.shortH.value), m = numOrNull(form.shortM.value);
  if (h != null || m != null) {
    const ms = ((h || 0) * 60 + (m || 0)) * 60000;
    s.windowEnd = ms > 0 ? now + ms : null;
  }

  const wp = numOrNull(form.weekPct.value);
  if (wp !== s.weekPct) { s.weekPct = wp == null ? null : Math.min(100, Math.max(0, Math.round(wp))); s.weekPctAt = wp == null ? null : now; }

  const newDay = Number(form.weekDay.value);
  const newTime = form.weekTime.value || '00:00';
  if (newDay !== s.weekDay || newTime !== s.weekTime) s.weekResetAt = null; // 手で変えたらそちらを使う
  s.weekDay = newDay;
  s.weekTime = newTime;
  s.usageUrl = form.usageUrl.value.trim() || SERVICES[editingId].defaultUsageUrl;
  s.convs = editingConvs;

  saveState();
  render();
});

// ---- 起動 ----
render();
setInterval(renderCards, 30000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { state = loadState(); render(); }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
