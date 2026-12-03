/* 通用工具：日期、金额、格式化、下载 */

export const pad2 = (n) => String(n).padStart(2, '0');

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function toDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function fromDateKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function todayKey() {
  return toDateKey(new Date());
}

export function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

export function addMonths(date, n) {
  return new Date(date.getFullYear(), date.getMonth() + n, 1, 12, 0, 0, 0);
}

export function addWeeks(date, n) {
  return addDays(date, n * 7);
}

export function addYears(date, n) {
  return new Date(date.getFullYear() + n, 0, 1, 12, 0, 0, 0);
}

export function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1, 12, 0, 0, 0);
}

export function endOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 12, 0, 0, 0);
}

export function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  const offset = (d.getDay() + 6) % 7; // 周一为一周开始
  return addDays(d, -offset);
}

export function endOfWeek(date) {
  return addDays(startOfWeek(date), 6);
}

export function startOfYear(date) {
  return new Date(date.getFullYear(), 0, 1, 12, 0, 0, 0);
}

export function endOfYear(date) {
  return new Date(date.getFullYear(), 11, 31, 12, 0, 0, 0);
}

export function monthRange(date) {
  return { startKey: toDateKey(startOfMonth(date)), endKey: toDateKey(endOfMonth(date)) };
}

export function weekRange(date) {
  return { startKey: toDateKey(startOfWeek(date)), endKey: toDateKey(endOfWeek(date)) };
}

export function yearRange(date) {
  return { startKey: toDateKey(startOfYear(date)), endKey: toDateKey(endOfYear(date)) };
}

export function customRange(startKey, endKey) {
  const a = startKey <= endKey ? startKey : endKey;
  const b = startKey <= endKey ? endKey : startKey;
  return { startKey: a, endKey: b };
}

export function rangeForMode(mode, anchor = new Date(), custom = null) {
  if (mode === 'week') return weekRange(anchor);
  if (mode === 'year') return yearRange(anchor);
  if (mode === 'custom') return custom || lastNDaysRange(90);
  return monthRange(anchor);
}

export function previousRangeForMode(mode, anchor, range) {
  if (mode === 'week') return weekRange(addWeeks(anchor, -1));
  if (mode === 'year') return yearRange(addYears(anchor, -1));
  if (mode === 'month') return monthRange(addMonths(anchor, -1));
  const days = daysInclusive(range.startKey, range.endKey);
  const prevEnd = addDays(fromDateKey(range.startKey), -1);
  const prevStart = addDays(prevEnd, -(days - 1));
  return { startKey: toDateKey(prevStart), endKey: toDateKey(prevEnd) };
}

export function lastNDaysRange(n) {
  const end = new Date();
  const start = addDays(end, -(Math.max(1, n) - 1));
  return { startKey: toDateKey(start), endKey: toDateKey(end) };
}

export function daysInclusive(startKey, endKey) {
  const ms = fromDateKey(endKey).getTime() - fromDateKey(startKey).getTime();
  return Math.max(0, Math.round(ms / 86400000) + 1);
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function formatMonthCN(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

export function formatDateCN(key, withWeekday = true) {
  const d = fromDateKey(key);
  const base = `${d.getMonth() + 1}月${d.getDate()}日`;
  return withWeekday ? `${base} ${WEEKDAYS[d.getDay()]}` : base;
}

export function formatRangeCN(range, withYear = true) {
  const a = fromDateKey(range.startKey);
  const b = fromDateKey(range.endKey);
  const sameYear = a.getFullYear() === b.getFullYear();
  const year = withYear ? `${a.getFullYear()}年` : '';
  if (sameYear && a.getMonth() === b.getMonth()) {
    return `${year}${a.getMonth() + 1}月${a.getDate()}日 – ${b.getDate()}日`;
  }
  if (sameYear) {
    return `${year}${a.getMonth() + 1}月${a.getDate()}日 – ${b.getMonth() + 1}月${b.getDate()}日`;
  }
  return `${a.getFullYear()}年${a.getMonth() + 1}月${a.getDate()}日 – ${b.getFullYear()}年${b.getMonth() + 1}月${b.getDate()}日`;
}

export function formatTime(timestamp) {
  const d = new Date(timestamp);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatMoney(cents, { plus = false } = {}) {
  const n = Number(cents) || 0;
  const abs = Math.abs(n);
  const yuan = Math.floor(abs / 100);
  const fen = String(abs % 100).padStart(2, '0');
  const text = `¥${yuan.toLocaleString('zh-CN')}.${fen}`;
  if (n < 0) return `−${text}`;
  return plus && n > 0 ? `+${text}` : text;
}

export function formatSignedMoney(cents, type) {
  const text = formatMoney(Math.abs(cents));
  return type === 'income' ? `+${text}` : `−${text}`;
}

export function formatMoneyShort(cents) {
  const n = Number(cents) || 0;
  const yuan = n / 100;
  if (Math.abs(yuan) >= 10000) return `¥${(yuan / 10000).toFixed(1)}万`;
  return `¥${Math.round(yuan).toLocaleString('zh-CN')}`;
}

export function formatPercent(ratio, digits = 1) {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(digits)}%`;
}

function normalizeDigits(input) {
  return String(input)
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[．。]/g, '.')
    .replace(/[，]/g, ',');
}

/**
 * 解析金额输入，返回整数分。
 * 支持 12、12.5、1,234.56、¥12、12+8、12-3。
 */
export function parseAmountToCents(raw) {
  if (raw == null) return null;
  let s = normalizeDigits(raw).trim();
  s = s.replace(/[¥￥\s]/g, '').replace(/,/g, '');
  if (!s) return null;
  if (!/^[0-9.+\-]+$/.test(s)) return null;

  const parts = s.split(/([+-])/).filter((p) => p !== '');
  let total = 0;
  let sign = 1;
  for (const part of parts) {
    if (part === '+') { sign = 1; continue; }
    if (part === '-') { sign = -1; continue; }
    if (!/^\d+(\.\d{1,2})?$/.test(part)) return null;
    total += sign * parseFloat(part);
    sign = 1;
  }
  const cents = Math.round(total * 100);
  if (!Number.isFinite(cents) || cents <= 0 || cents > 999999999) return null;
  return cents;
}

export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function downloadText(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function readFileText(file) {
  return file.text();
}

export function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}
