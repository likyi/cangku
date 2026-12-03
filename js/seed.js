/* 预设分类与默认设置 */

const now = 0;

function cat(id, name, type, icon, color, sortOrder, isSystem = false) {
  return {
    id, name, type, icon, color,
    isPreset: true, isSystem, sortOrder,
    usageCount: 0, lastUsedAt: now,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  };
}

export const PRESET_CATEGORIES = [
  // 支出
  cat('exp-food', '餐饮', 'expense', '🍜', '#C25A34', 10),
  cat('exp-transport', '交通', 'expense', '🚇', '#3E6B66', 20),
  cat('exp-shopping', '购物', 'expense', '🛍️', '#BE9147', 30),
  cat('exp-home', '居住', 'expense', '🏠', '#6C8AA6', 40),
  cat('exp-entertainment', '娱乐', 'expense', '🎬', '#9A6B7A', 50),
  cat('exp-travel', '旅游', 'expense', '✈️', '#8A8B5C', 60),
  cat('exp-health', '医疗', 'expense', '🏥', '#B23B2E', 70),
  cat('exp-education', '教育', 'expense', '📚', '#5B7C99', 80),
  cat('exp-gift', '人情', 'expense', '🎁', '#C77B4A', 90),
  cat('exp-pet', '宠物', 'expense', '🐾', '#8D6E63', 100),
  cat('exp-other', '其他', 'expense', '📦', '#A99E8D', 999, true),
  // 收入
  cat('inc-salary', '工资', 'income', '💰', '#3E6B66', 10),
  cat('inc-bonus', '奖金', 'income', '🏆', '#BE9147', 20),
  cat('inc-invest', '理财', 'income', '📈', '#6C8AA6', 30),
  cat('inc-redpacket', '红包', 'income', '🧧', '#B23B2E', 40),
  cat('inc-parttime', '兼职', 'income', '💼', '#8A8B5C', 50),
  cat('inc-other', '其他', 'income', '📦', '#A99E8D', 999, true)
];

export const DEFAULT_METRICS = ['dailyAverage', 'maxExpense', 'savingsRate'];

export const DEFAULT_SETTINGS = {
  currency: 'CNY',
  statsPrefs: {
    metrics: [...DEFAULT_METRICS],
    categoryIds: []
  },
  lastBackupAt: null,
  installHintDismissed: false
};
