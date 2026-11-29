'use strict';

// ---- サービスの定義 ----
// newChatUrl: 本文を入れた状態で新しいチャットを開くURL（非公式の仕様。変わる可能性あり）
const SERVICES = {
  claude: {
    name: 'Claude',
    color: 'var(--claude)',
    home: 'https://claude.ai/new',
    newChatUrl: (q) => 'https://claude.ai/new?q=' + encodeURIComponent(q),
  },
  chatgpt: {
    name: 'ChatGPT',
    color: 'var(--chatgpt)',
    home: 'https://chatgpt.com/',
    newChatUrl: (q) => 'https://chatgpt.com/?q=' + encodeURIComponent(q),
  },
};

const STORAGE_KEY = 'aihub:v1';

function loadState() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (_) {}
  const state = { services: {}, ui: { target: 'claude', conv: { claude: 'new', chatgpt: 'new' } } };
  for (const id of Object.keys(SERVICES)) {
    // 以前の版の使用状況のデータは捨てて、会話だけ引き継ぐ
    state.services[id] = { convs: saved?.services?.[id]?.convs || [] }; // { name, url }
  }
  if (saved?.ui) Object.assign(state.ui, saved.ui);
  return state;
}

let state = loadState();
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
}

// ---- 表示 ----
const $ = (sel) => document.querySelector(sel);
const esc = (str) => String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderCards() {
  $('#cards').innerHTML = Object.entries(SERVICES).map(([id, svc]) => {
    const convs = state.services[id].convs;
    const list = convs.length
      ? convs.map((c) => `<a class="conv-link" href="${esc(c.url)}">${esc(c.name)}</a>`).join('')
      : '<p class="hint">よく使う会話はまだありません。「編集」から追加できます。</p>';
    return `
      <section class="card" style="--svc:${svc.color}">
        <div class="card-head">
          <h2>${svc.name}</h2>
          <a class="icon-btn" href="${svc.home}">開く</a>
          <button class="icon-btn" data-edit="${id}" type="button">編集</button>
        </div>
        <div class="conv-links">${list}</div>
      </section>`;
  }).join('');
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
  } else {
    const conv = state.services[id].convs[Number(convKey)];
    if (!conv) return;
    url = conv.url;
  }
  if (text) copyText(text); // 本文が渡らなかったときのために、毎回コピーもしておく

  $('#msg').value = '';
  autoGrow();

  const needPaste = convKey !== 'new' && text;
  if (needPaste) toast('コピーしました。開いた会話で貼り付けて送信してください');
  // 少し待ってトーストを見せてから開く
  setTimeout(() => { window.location.href = url; }, needPaste ? 700 : 0);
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

// ---- 会話の編集ダイアログ ----
const dlg = $('#settings');
let editingId = null;
let editingConvs = [];

function renderConvList() {
  $('#convList').innerHTML = editingConvs.length
    ? editingConvs.map((c, i) => `
        <div class="conv-item"><span>${esc(c.name)}</span>
          <button type="button" class="btn small" data-del="${i}">削除</button></div>`).join('')
    : '<p class="hint">まだありません。会話を開いて共有ボタンなどからリンクをコピーし、ここに貼り付けます。</p>';
}

function openSettings(id) {
  editingId = id;
  $('#settingsTitle').textContent = `${SERVICES[id].name} のよく使う会話`;
  editingConvs = state.services[id].convs.map((c) => ({ ...c }));
  $('#convName').value = '';
  $('#convUrl').value = '';
  renderConvList();
  dlg.showModal();
}

$('#cards').addEventListener('click', (e) => {
  const edit = e.target.closest('[data-edit]');
  if (edit) openSettings(edit.dataset.edit);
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

dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'save' || !editingId) return;
  state.services[editingId].convs = editingConvs;
  saveState();
  render();
});

// ---- 起動 ----
render();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { state = loadState(); render(); }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
