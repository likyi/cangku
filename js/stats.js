/* 统计引擎：纯函数，可在 Node 中测试 */

import {
  daysInclusive, fromDateKey, toDateKey, addDays, addMonths,
  startOfMonth, endOfMonth, previousRangeForMode, formatMoney
} from './utils.js';

export const METRIC_DEFS = [
  { key: 'dailyAverage', label: '日均支出' },
  { key: 'maxExpense', label: '最大单笔' },
  { key: 'savingsRate', label: '结余率' },
  { key: 'count', label: '笔数' }
];

export function filterTransactions(transactions, range, categoryIds = []) {
  const set = categoryIds && categoryIds.length ? new Set(categoryIds) : null;
  return transactions.filter((t) => {
    if (t.dateKey < range.startKey || t.dateKey > range.endKey) return false;
    if (set && !set.has(t.categoryId)) return false;
    return true;
  });
}

export function computeStats({ transactions, categories, range, mode = 'month', anchor = new Date(), prefs = {} }) {
  const categoryIds = Array.isArray(prefs.categoryIds) ? prefs.categoryIds : [];
  const filtered = filterTransactions(transactions, range, categoryIds);
  const catMap = new Map((categories || []).map((c) => [c.id, c]));

  let incomeCents = 0;
  let expenseCents = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let maxExpense = null;

  for (const t of filtered) {
    if (t.type === 'income') {
      incomeCents += t.amountCents;
      incomeCount += 1;
    } else {
      expenseCents += t.amountCents;
      expenseCount += 1;
      if (!maxExpense || t.amountCents > maxExpense.amountCents) maxExpense = t;
    }
  }

  const breakdownMap = new Map();
  for (const t of filtered) {
    if (t.type !== 'expense') continue;
    const category = catMap.get(t.categoryId);
    const key = t.categoryId || '__other';
    const prev = breakdownMap.get(key) || {
      categoryId: t.categoryId || null,
      name: category ? category.name : '其他',
      color: category ? category.color : '#A99E8D',
      amountCents: 0,
      count: 0
    };
    prev.amountCents += t.amountCents;
    prev.count += 1;
    breakdownMap.set(key, prev);
  }

  const breakdown = [...breakdownMap.values()]
    .map((b) => ({
      ...b,
      percentage: expenseCents > 0 ? b.amountCents / expenseCents : 0
    }))
    .sort((a, b) => b.amountCents - a.amountCents);

  const days = daysInclusive(range.startKey, range.endKey);
  const dailyAverageCents = days > 0 ? Math.round(expenseCents / days) : 0;
  const balanceCents = incomeCents - expenseCents;
  const savingsRate = incomeCents > 0 ? balanceCents / incomeCents : null;

  const maxExpenseDTO = maxExpense ? {
    amountCents: maxExpense.amountCents,
    categoryName: catMap.get(maxExpense.categoryId)?.name || '其他',
    dateKey: maxExpense.dateKey
  } : null;

  const series = buildSeries(filtered, range);

  const insight = buildInsight({
    transactions, range, mode, anchor, categoryIds,
    breakdown, expenseCents, incomeCents, expenseCount
  });

  return {
    range,
    days,
    summary: { incomeCents, expenseCents, balanceCents, count: filtered.length, incomeCount, expenseCount },
    dailyAverageCents,
    maxExpense: maxExpenseDTO,
    savingsRate,
    breakdown,
    ranking: breakdown.slice(0, 5),
    series,
    insight
  };
}

function buildSeries(transactions, range) {
  const days = daysInclusive(range.startKey, range.endKey);
  const grain = days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
  const sameYear = range.startKey.slice(0, 4) === range.endKey.slice(0, 4);
  const buckets = [];

  if (grain === 'day') {
    let cursor = fromDateKey(range.startKey);
    while (toDateKey(cursor) <= range.endKey) {
      const key = toDateKey(cursor);
      buckets.push({
        startKey: key, endKey: key,
        label: `${cursor.getMonth() + 1}/${cursor.getDate()}`
      });
      cursor = addDays(cursor, 1);
    }
  } else if (grain === 'week') {
    let cursor = fromDateKey(range.startKey);
    while (toDateKey(cursor) <= range.endKey) {
      const start = cursor;
      const rawEnd = addDays(start, 6);
      const endKey = toDateKey(rawEnd) > range.endKey ? range.endKey : toDateKey(rawEnd);
      buckets.push({
        startKey: toDateKey(start), endKey,
        label: `${start.getMonth() + 1}/${start.getDate()}`
      });
      cursor = addDays(fromDateKey(endKey), 1);
    }
  } else {
    let cursor = startOfMonth(fromDateKey(range.startKey));
    while (toDateKey(cursor) <= range.endKey) {
      const startKey = toDateKey(cursor) < range.startKey ? range.startKey : toDateKey(cursor);
      const monthEnd = endOfMonth(cursor);
      const endKey = toDateKey(monthEnd) > range.endKey ? range.endKey : toDateKey(monthEnd);
      buckets.push({
        startKey, endKey,
        label: sameYear ? `${cursor.getMonth() + 1}月` : `${cursor.getFullYear()}/${cursor.getMonth() + 1}`
      });
      cursor = addMonths(cursor, 1);
    }
  }

  for (const bucket of buckets) {
    let incomeCents = 0;
    let expenseCents = 0;
    for (const t of transactions) {
      if (t.dateKey < bucket.startKey || t.dateKey > bucket.endKey) continue;
      if (t.type === 'income') incomeCents += t.amountCents;
      else expenseCents += t.amountCents;
    }
    bucket.incomeCents = incomeCents;
    bucket.expenseCents = expenseCents;
  }

  return { grain, buckets };
}

function buildInsight({ transactions, range, mode, anchor, categoryIds, breakdown, expenseCents, incomeCents, expenseCount }) {
  if (!expenseCents) return null;

  const top = breakdown[0];
  if (top) {
    const prevRange = previousRangeForMode(mode, anchor, range);
    const prevFiltered = filterTransactions(transactions, prevRange, categoryIds);
    let prevAmount = 0;
    for (const t of prevFiltered) {
      if (t.type === 'expense' && t.categoryId === top.categoryId) prevAmount += t.amountCents;
    }
    if (prevAmount > 0) {
      const delta = top.amountCents - prevAmount;
      if (Math.abs(delta) >= 100) {
        const pct = Math.round((delta / prevAmount) * 100);
        return `${top.name}比上期${delta > 0 ? '多' : '少'} ${formatMoney(Math.abs(delta))}（${pct > 0 ? '+' : ''}${pct}%）`;
      }
    }
  }

  if (expenseCents > incomeCents) {
    return `本期支出已超过收入，差额 ${formatMoney(expenseCents - incomeCents)}`;
  }

  return `本期支出 ${formatMoney(expenseCents)} · ${expenseCount} 笔`;
}
