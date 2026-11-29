'use strict';
// 使用状況ページからコピーした文字を読み取る。
// 公式ページの文言は変わることがあるので、英語・日本語のいくつかの書き方に合わせて、ゆるく探す。
// 返り値: { short: { pct, resetAt }, week: { pct, resetAt } }（見つからない項目は null）

(function (root) {
  const SHORT_RE = /current\s*session|現在のセッション|5[\s-]*(?:hours?|hr|h|時間)|five[\s-]*hour|session/i;
  const WEEK_RE = /weekly|週間|毎週|週の|今週|週|7[\s-]*(?:days?|日)/i;

  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const WD_EN = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  const WD_JA = { 日: 0, 月: 1, 火: 2, 水: 3, 木: 4, 金: 5, 土: 6 };

  function splitSections(text) {
    const s = text.search(SHORT_RE);
    const w = text.search(WEEK_RE);
    // 見出しが出てきた順に区切る（どちらが先でもよい）
    const shortText = s < 0 ? null : text.slice(s, w > s ? w : undefined);
    const weekText = w < 0 ? null : text.slice(w, s > w ? s : undefined);
    return { shortText, weekText };
  }

  // 残り%を返す（「使用済み」なら100から引く）
  function findPct(t) {
    const re = /(\d{1,3}(?:\.\d+)?)\s*[%％]/g;
    let m;
    while ((m = re.exec(t))) {
      const n = Number(m[1]);
      if (n > 100) continue;
      const around = t.slice(Math.max(0, m.index - 16), m.index + m[0].length + 16);
      if (/remaining|left|残り|残量/i.test(around)) return Math.round(n);
      return Math.round(100 - n); // 書いていなければ「使用済み」とみなす
    }
    return null;
  }

  function hm(hStr, mStr, ampm) {
    let h = Number(hStr);
    const min = Number(mStr || 0);
    if (ampm) {
      const pm = /pm|午後/i.test(ampm);
      if (pm && h < 12) h += 12;
      if (!pm && h === 12) h = 0;
    }
    return [h, min];
  }

  function findTime(t) {
    let m = t.match(/(午前|午後)\s*(\d{1,2})(?:[:：時](\d{2}))?/);
    if (m) return hm(m[2], m[3], m[1]);
    m = t.match(/(\d{1,2})[:：](\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/i);
    if (m) return hm(m[1], m[2], m[3] && m[3].replace(/\./g, ''));
    m = t.match(/(\d{1,2})\s*(am|pm)\b/i);
    if (m) return hm(m[1], 0, m[2]);
    return null;
  }

  function findReset(t, now) {
    // 「リセット」「Resets」の近くを優先して見る
    const idx = t.search(/reset|リセット|更新/i);
    const area = idx >= 0 ? t.slice(Math.max(0, idx - 30), idx + 60) : t;

    // 日付（例: Dec 3 / 12月3日 / 12/3）
    let date = null;
    let m = area.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})/i);
    if (m) date = [MONTHS[m[1].toLowerCase()], Number(m[2])];
    if (!date && (m = area.match(/(\d{1,2})月\s*(\d{1,2})日/))) date = [Number(m[1]) - 1, Number(m[2])];
    if (!date && (m = area.match(/(?<![\d:])(\d{1,2})\/(\d{1,2})(?![\d:])/))) date = [Number(m[1]) - 1, Number(m[2])];

    // 曜日（例: Thu / 木曜 / (木)）
    let wd = null;
    m = area.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i);
    if (m) wd = WD_EN[m[1].toLowerCase()];
    if (wd == null && (m = area.match(/([日月火水木金土])(?:曜日?|[)）])/))) wd = WD_JA[m[1]];

    const time = findTime(area);

    if (date || wd != null) {
      const d = new Date(now);
      const [h, min] = time || [0, 0];
      d.setHours(h, min, 0, 0);
      if (date) {
        d.setMonth(date[0], date[1]);
        if (d.getTime() < now - 24 * 3600e3) d.setFullYear(d.getFullYear() + 1);
      } else {
        d.setDate(d.getDate() + ((wd - d.getDay() + 7) % 7));
        if (d.getTime() <= now) d.setDate(d.getDate() + 7);
      }
      return d.getTime();
    }

    // 時刻（例: Resets 9:41 PM / リセット: 21:41）
    if (time) {
      const d = new Date(now);
      d.setHours(time[0], time[1], 0, 0);
      if (d.getTime() <= now) d.setDate(d.getDate() + 1);
      return d.getTime();
    }

    // 残り時間（例: Resets in 2 hr 13 min / 2時間13分後 / あと2時間13分）
    const days = area.match(/(\d+)\s*(?:days?\b|日(?!曜))/i);
    const hours = area.match(/(\d+)\s*(?:hours?|hrs?|h\b|時間)/i);
    const mins = area.match(/(\d+)\s*(?:minutes?|mins?|m\b|分)/i);
    if (days || hours || mins) {
      const ms = ((days ? Number(days[1]) * 24 : 0) + (hours ? Number(hours[1]) : 0)) * 3600e3 +
        (mins ? Number(mins[1]) : 0) * 60e3;
      if (ms > 0) return now + ms;
    }

    // 「21時」のような書き方
    m = area.match(/(\d{1,2})時(?!間)(?:(\d{1,2})分)?/);
    if (m) {
      const d = new Date(now);
      d.setHours(Number(m[1]), Number(m[2] || 0), 0, 0);
      if (d.getTime() <= now) d.setDate(d.getDate() + 1);
      return d.getTime();
    }
    return null;
  }

  function parseUsage(text, now = Date.now()) {
    const clean = String(text || '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ');
    const { shortText, weekText } = splitSections(clean);
    const pick = (t) => t ? { pct: findPct(t), resetAt: findReset(t, now) } : { pct: null, resetAt: null };
    return { short: pick(shortText), week: pick(weekText) };
  }

  root.parseUsage = parseUsage;
  if (typeof module !== 'undefined') module.exports = { parseUsage };
})(typeof self !== 'undefined' ? self : globalThis);
