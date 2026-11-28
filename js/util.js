/* =========================================================
   我的工作台 · 通用工具（纯函数，无外部依赖）
   供 store / ui / views 使用；也便于单独跑测试。
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const MONTHS_SHORT = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

  /* 时区：null = 跟随系统；否则是 IANA 时区名（如 Europe/Berlin） */
  let activeTimeZone = null;
  let tzFormatter = null;
  let tzFormatterZone = null;

  function setTimeZone(tz) {
    activeTimeZone = (tz && tz !== 'auto') ? String(tz) : null;
    tzFormatter = null;
    tzFormatterZone = null;
  }
  function getTimeZone() {
    return activeTimeZone;
  }
  function getPartsFormatter() {
    if (!activeTimeZone) return null;
    if (tzFormatter && tzFormatterZone === activeTimeZone) return tzFormatter;
    tzFormatterZone = activeTimeZone;
    tzFormatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: activeTimeZone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
    return tzFormatter;
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function iso(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  /* 按设定时区取“现在”的年月日时分秒 */
  function nowParts() {
    const d = new Date();
    if (!activeTimeZone) {
      return {
        year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
        hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds()
      };
    }
    try {
      const fmt = getPartsFormatter();
      const parts = {};
      fmt.formatToParts(d).forEach(function (p) { if (p.type !== 'literal') parts[p.type] = p.value; });
      return {
        year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
        hour: Number(parts.hour) % 24, minute: Number(parts.minute), second: Number(parts.second)
      };
    } catch (e) {
      return {
        year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
        hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds()
      };
    }
  }

  function todayISO() {
    const p = nowParts();
    return p.year + '-' + pad(p.month) + '-' + pad(p.day);
  }
  function nowText() {
    const p = nowParts();
    return p.year + '年' + p.month + '月' + p.day + '日 ' + pad(p.hour) + ':' + pad(p.minute);
  }

  /* 把 ISO 时间按当前设定时区显示为 YYYY-MM-DD HH:mm */
  function stampText(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      const fmt = getPartsFormatter();
      if (fmt) {
        const parts = {};
        fmt.formatToParts(d).forEach(function (p) { if (p.type !== 'literal') parts[p.type] = p.value; });
        return parts.year + '-' + parts.month + '-' + parts.day + ' ' + parts.hour + ':' + parts.minute;
      }
    } catch (e) { /* fall through */ }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' '
      + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function parseISO(s) {
    const p = String(s).split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }
  function addDays(s, n) {
    const d = parseISO(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  }
  function diffDays(a, b) {
    return Math.round((parseISO(b) - parseISO(a)) / 86400000);
  }
  function weekdayIndex(s) {
    const p = String(s).split('-').map(Number);
    return new Date(Date.UTC(p[0], (p[1] || 1) - 1, p[2] || 1)).getUTCDay();
  }
  function weekdayName(s) { return WEEKDAYS[weekdayIndex(s)]; }
  function weekStartISO(s) {
    const d = parseISO(s || todayISO());
    const off = (d.getDay() + 6) % 7; // 周一为 0
    d.setDate(d.getDate() - off);
    return iso(d);
  }
  function weekDates(start) {
    const out = [];
    for (let i = 0; i < 7; i++) out.push(addDays(start, i));
    return out;
  }
  function fmtDate(s) { const d = parseISO(s); return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  function fmtDateShort(s) { const d = parseISO(s); return (d.getMonth() + 1) + '/' + d.getDate(); }
  function fmtDateLong(s) {
    const d = parseISO(s);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEKDAYS[d.getDay()];
  }
  function fmtMonth(key) { const p = key.split('-'); return p[0] + '年' + Number(p[1]) + '月'; }
  function monthKey(s) { return String(s).slice(0, 7); }
  function monthLabel(key) { const p = key.split('-'); return p[0].slice(2) + '.' + p[1]; }
  function monthAdd(key, n) {
    const p = key.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1 + n, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  function monthsBetween(startKey, endKey) {
    const out = [];
    let cur = startKey;
    let guard = 0;
    while (cur <= endKey && guard++ < 600) { out.push(cur); cur = monthAdd(cur, 1); }
    return out;
  }
  function monthsSpan(startKey, endKey) {
    const p = startKey.split('-').map(Number);
    const q = endKey.split('-').map(Number);
    return (q[0] * 12 + q[1]) - (p[0] * 12 + p[1]) + 1;
  }
  function minutesText(min) {
    min = Math.round(Number(min) || 0);
    if (min <= 0) return '0m';
    const h = Math.floor(min / 60);
    const m = min % 60;
    return (h ? h + 'h' : '') + (m ? (h ? ' ' : '') + m + 'm' : '');
  }
  function hours(min) { return Math.round((Number(min) || 0) / 6) / 10; }
  function sum(arr, fn) {
    let total = 0;
    for (let i = 0; i < arr.length; i++) total += fn ? (Number(fn(arr[i], i)) || 0) : (Number(arr[i]) || 0);
    return total;
  }
  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }
  function clamp(n, a, b) {
    n = Number(n);
    if (!isFinite(n)) n = a;
    return Math.max(a, Math.min(b, n));
  }
  function debounce(fn, ms) {
    let timer = null;
    return function () {
      const args = arguments;
      const ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  }
  function download(filename, text) {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function readFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(reader.error); };
      reader.readAsText(file, 'utf-8');
    });
  }

  WB.util = {
    WEEKDAYS: WEEKDAYS,
    pad: pad,
    iso: iso,
    setTimeZone: setTimeZone,
    getTimeZone: getTimeZone,
    nowParts: nowParts,
    nowText: nowText,
    stampText: stampText,
    todayISO: todayISO,
    parseISO: parseISO,
    addDays: addDays,
    diffDays: diffDays,
    weekdayIndex: weekdayIndex,
    weekdayName: weekdayName,
    weekStartISO: weekStartISO,
    weekDates: weekDates,
    fmtDate: fmtDate,
    fmtDateShort: fmtDateShort,
    fmtDateLong: fmtDateLong,
    fmtMonth: fmtMonth,
    monthKey: monthKey,
    monthLabel: monthLabel,
    monthAdd: monthAdd,
    monthsBetween: monthsBetween,
    monthsSpan: monthsSpan,
    minutesText: minutesText,
    hours: hours,
    sum: sum,
    uid: uid,
    clamp: clamp,
    debounce: debounce,
    download: download,
    readFile: readFile
  };
})();
