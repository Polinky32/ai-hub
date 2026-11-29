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

// ---- 更新の反映 ----
// 新しい版が公開されたら、次に開いたときに自動で切り替える
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // 初めて入れたときは読み込み直さない
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      // iPhoneはアプリを閉じても裏で開いたままのことがあるので、前に出てきたときにも確かめる
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    }).catch(() => {});
  });
}
