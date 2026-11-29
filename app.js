'use strict';

// 本文を入れた状態で新しいチャットを開くURL（非公式の仕様。変わる可能性あり）
const SERVICES = {
  claude: {
    home: 'https://claude.ai/new',
    newChatUrl: (q) => 'https://claude.ai/new?q=' + encodeURIComponent(q),
  },
  chatgpt: {
    home: 'https://chatgpt.com/',
    newChatUrl: (q) => 'https://chatgpt.com/?q=' + encodeURIComponent(q),
  },
};

const msg = document.getElementById('msg');

function copyText(text) {
  // ボタンを押した操作の中で呼ぶ必要があるので、awaitせずに始める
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

document.querySelectorAll('.send-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const svc = SERVICES[btn.dataset.service];
    const text = msg.value.trim();
    if (text) copyText(text); // 本文が渡らなかったときに貼り付けられるよう、コピーもしておく
    msg.value = '';
    window.location.href = text ? svc.newChatUrl(text) : svc.home;
  });
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
