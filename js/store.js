/* 本地数据仓库 */

import * as db from './db.js';
import { PRESET_CATEGORIES, DEFAULT_SETTINGS } from './seed.js';
import {
  uid, toDateKey, fromDateKey, startOfMonth, lastNDaysRange, formatSignedMoney
} from './utils.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function defaultSettings() {
  return {
    ...clone(DEFAULT_SETTINGS),
    statsPrefs: {
      metrics: [...DEFAULT_SETTINGS.statsPrefs.metrics],
      categoryIds: []
    }
  };
}

export const state = {
  transactions: [],
  categories: [],
  settings: defaultSettings(),
  tab: 'ledger',
  viewMonth: startOfMonth(new Date()),
  statsMode: 'month',
  statsAnchor: new Date(),
  customRange: lastNDaysRange(90)
};

export async function initStore() {
  let categories = await db.getAll('categories');
  if (!categories.length) {
    categories = clone(PRESET_CATEGORIES);
    await db.bulkPut('categories', categories);
  }
  state.categories = categories;

  await ensureSystemCategories();

  state.transactions = (await db.getAll('transactions'))
    .sort((a, b) => (b.occurredAt || 0) - (a.occurredAt || 0));

  const rows = await db.getAll('settings');
  const settingsObj = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  state.settings = {
    ...defaultSettings(),
    ...settingsObj,
    statsPrefs: {
      ...defaultSettings().statsPrefs,
      ...(settingsObj.statsPrefs || {})
    }
  };
}

async function ensureSystemCategories() {
  const missing = [];
  for (const type of ['expense', 'income']) {
    if (!state.categories.some((c) => c.type === type && c.isSystem)) {
      const preset = PRESET_CATEGORIES.find((c) => c.type === type && c.isSystem);
      if (preset) {
        state.categories.push(clone(preset));
        missing.push(clone(preset));
      }
    }
  }
  if (missing.length) await db.bulkPut('categories', missing);
}

export function categoryMap() {
  return new Map(state.categories.map((c) => [c.id, c]));
}

export function getCategory(id) {
  return state.categories.find((c) => c.id === id) || null;
}

export function categoriesFor(type) {
  return state.categories
    .filter((c) => c.type === type)
    .sort((a, b) => {
      if ((b.usageCount || 0) !== (a.usageCount || 0)) return (b.usageCount || 0) - (a.usageCount || 0);
      if ((b.lastUsedAt || 0) !== (a.lastUsedAt || 0)) return (b.lastUsedAt || 0) - (a.lastUsedAt || 0);
      return (a.sortOrder || 0) - (b.sortOrder || 0);
    });
}

export function systemCategory(type) {
  return state.categories.find((c) => c.type === type && c.isSystem) || null;
}

export async function addTransaction(draft) {
  const now = Date.now();
  const isToday = draft.dateKey === toDateKey(new Date(now));
  const occurredAt = isToday ? now : fromDateKey(draft.dateKey).getTime();
  const tx = {
    id: uid(),
    type: draft.type,
    amountCents: draft.amountCents,
    categoryId: draft.categoryId,
    dateKey: draft.dateKey,
    occurredAt,
    note: (draft.note || '').trim(),
    source: 'manual',
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString()
  };
  await db.put('transactions', tx);
  state.transactions.push(tx);
  await touchCategory(tx.categoryId);
  return tx;
}

export async function updateTransaction(id, draft) {
  const index = state.transactions.findIndex((t) => t.id === id);
  if (index < 0) throw new Error('记录不存在');
  const prev = state.transactions[index];
  const now = Date.now();
  const isToday = draft.dateKey === toDateKey(new Date(now));
  const updated = {
    ...prev,
    type: draft.type,
    amountCents: draft.amountCents,
    categoryId: draft.categoryId,
    dateKey: draft.dateKey,
    occurredAt: isToday ? now : fromDateKey(draft.dateKey).getTime(),
    note: (draft.note || '').trim(),
    updatedAt: new Date(now).toISOString()
  };
  await db.put('transactions', updated);
  state.transactions[index] = updated;
  await touchCategory(updated.categoryId);
  return updated;
}

export async function deleteTransaction(id) {
  const tx = state.transactions.find((t) => t.id === id);
  if (!tx) return null;
  await db.del('transactions', id);
  state.transactions = state.transactions.filter((t) => t.id !== id);
  return tx;
}

export async function restoreTransaction(tx) {
  if (!tx) return;
  if (state.transactions.some((t) => t.id === tx.id)) return;
  await db.put('transactions', tx);
  state.transactions.push(tx);
}

async function touchCategory(categoryId) {
  const category = getCategory(categoryId);
  if (!category) return;
  category.usageCount = (category.usageCount || 0) + 1;
  category.lastUsedAt = Date.now();
  category.updatedAt = new Date().toISOString();
  await db.put('categories', category);
}

const CUSTOM_COLORS = ['#C25A34', '#3E6B66', '#BE9147', '#6C8AA6', '#9A6B7A', '#8A8B5C', '#B23B2E', '#5B7C99'];

function colorForName(name) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return CUSTOM_COLORS[hash % CUSTOM_COLORS.length];
}

export async function createCategory({ name, type }) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('请输入分类名称');
  if (clean.length > 8) throw new Error('分类名称最多 8 个字');
  const exists = state.categories.some(
    (c) => c.type === type && c.name.toLowerCase() === clean.toLowerCase()
  );
  if (exists) throw new Error('同类型下已有这个分类');

  const maxOrder = Math.max(0, ...state.categories.filter((c) => c.type === type).map((c) => c.sortOrder || 0));
  const category = {
    id: uid(),
    name: clean,
    type,
    icon: '🏷️',
    color: colorForName(clean),
    isPreset: false,
    isSystem: false,
    sortOrder: maxOrder + 10,
    usageCount: 0,
    lastUsedAt: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  await db.put('categories', category);
  state.categories.push(category);
  return category;
}

export async function renameCategory(id, name) {
  const category = getCategory(id);
  if (!category) throw new Error('分类不存在');
  const clean = String(name || '').trim();
  if (!clean) throw new Error('请输入分类名称');
  if (clean.length > 8) throw new Error('分类名称最多 8 个字');
  const exists = state.categories.some(
    (c) => c.type === category.type && c.id !== id && c.name.toLowerCase() === clean.toLowerCase()
  );
  if (exists) throw new Error('同类型下已有这个分类');
  category.name = clean;
  category.updatedAt = new Date().toISOString();
  await db.put('categories', category);
  return category;
}

export async function deleteCategory(id) {
  const category = getCategory(id);
  if (!category) throw new Error('分类不存在');
  if (category.isPreset || category.isSystem) throw new Error('预设分类不可删除');

  const fallback = systemCategory(category.type);
  if (!fallback) throw new Error('缺少系统分类');

  const affected = state.transactions.filter((t) => t.categoryId === id);
  const now = new Date().toISOString();
  for (const tx of affected) {
    tx.categoryId = fallback.id;
    tx.updatedAt = now;
  }
  if (affected.length) await db.bulkPut('transactions', affected);

  await db.del('categories', id);
  state.categories = state.categories.filter((c) => c.id !== id);
  return affected.length;
}

export async function saveSettings(patch) {
  state.settings = {
    ...state.settings,
    ...patch,
    statsPrefs: patch.statsPrefs
      ? { ...state.settings.statsPrefs, ...patch.statsPrefs }
      : state.settings.statsPrefs
  };
  for (const key of Object.keys(patch)) {
    await db.put('settings', { key, value: state.settings[key] });
  }
}

export function exportPayload() {
  return {
    formatVersion: '1.0',
    app: 'yizhang-pwa',
    exportedAt: new Date().toISOString(),
    transactions: state.transactions.map((t) => ({ ...t })),
    categories: state.categories.map((c) => ({ ...c })),
    settings: clone(state.settings)
  };
}

function sanitizeTransaction(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!raw.id || !raw.type || !raw.categoryId || !raw.dateKey) return null;
  const amount = Number(raw.amountCents);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return {
    id: String(raw.id),
    type: raw.type === 'income' ? 'income' : 'expense',
    amountCents: Math.round(amount),
    categoryId: String(raw.categoryId),
    dateKey: String(raw.dateKey),
    occurredAt: Number(raw.occurredAt) || fromDateKey(raw.dateKey).getTime(),
    note: String(raw.note || '').slice(0, 50),
    source: raw.source === 'import' ? 'import' : 'manual',
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString()
  };
}

function sanitizeCategory(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!raw.id || !raw.name || (raw.type !== 'expense' && raw.type !== 'income')) return null;
  return {
    id: String(raw.id),
    name: String(raw.name).slice(0, 8),
    type: raw.type,
    icon: raw.icon || '🏷️',
    color: raw.color || '#A99E8D',
    isPreset: !!raw.isPreset,
    isSystem: !!raw.isSystem,
    sortOrder: Number(raw.sortOrder) || 0,
    usageCount: Number(raw.usageCount) || 0,
    lastUsedAt: Number(raw.lastUsedAt) || 0,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString()
  };
}

export async function importPayload(payload, mode = 'merge') {
  if (!payload || !Array.isArray(payload.transactions) || !Array.isArray(payload.categories)) {
    throw new Error('备份文件格式不正确');
  }

  const categories = payload.categories.map(sanitizeCategory).filter(Boolean);
  const transactions = payload.transactions.map(sanitizeTransaction).filter(Boolean);
  if (!categories.length) throw new Error('备份中没有任何分类');

  if (mode === 'replace') {
    await db.clear('transactions');
    await db.clear('categories');
    await db.bulkPut('categories', categories);
    await db.bulkPut('transactions', transactions);
  } else {
    const existingCats = new Map(state.categories.map((c) => [c.id, c]));
    const catToPut = [];
    for (const c of categories) {
      const old = existingCats.get(c.id);
      if (!old || String(c.updatedAt) >= String(old.updatedAt)) {
        catToPut.push(c);
        existingCats.set(c.id, c);
      }
    }
    if (catToPut.length) await db.bulkPut('categories', catToPut);

    const existingTx = new Map(state.transactions.map((t) => [t.id, t]));
    const txToPut = [];
    for (const t of transactions) {
      const old = existingTx.get(t.id);
      if (!old || String(t.updatedAt) >= String(old.updatedAt)) {
        txToPut.push(t);
        existingTx.set(t.id, t);
      }
    }
    if (txToPut.length) await db.bulkPut('transactions', txToPut);

    if (payload.settings && typeof payload.settings === 'object') {
      await saveSettings({
        statsPrefs: {
          ...state.settings.statsPrefs,
          ...(payload.settings.statsPrefs || {})
        }
      });
    }
  }

  await reloadState();
  return { transactions: transactions.length, categories: categories.length };
}

async function reloadState() {
  state.categories = await db.getAll('categories');
  await ensureSystemCategories();
  state.transactions = (await db.getAll('transactions'))
    .sort((a, b) => (b.occurredAt || 0) - (a.occurredAt || 0));
  const rows = await db.getAll('settings');
  const settingsObj = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  state.settings = {
    ...defaultSettings(),
    ...settingsObj,
    statsPrefs: {
      ...defaultSettings().statsPrefs,
      ...(settingsObj.statsPrefs || {})
    }
  };
}

export async function resetAll() {
  await db.clear('transactions');
  await db.clear('categories');
  await db.clear('settings');
  state.categories = clone(PRESET_CATEGORIES);
  state.transactions = [];
  state.settings = defaultSettings();
  await db.bulkPut('categories', state.categories);
  state.viewMonth = startOfMonth(new Date());
  state.statsMode = 'month';
  state.statsAnchor = new Date();
  state.customRange = lastNDaysRange(90);
}

export function formatTxAmount(tx) {
  return formatSignedMoney(tx.amountCents, tx.type);
}
