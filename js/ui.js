/* 界面层：渲染与交互 */

import {
  state, categoryMap, getCategory, categoriesFor, systemCategory,
  addTransaction, updateTransaction, deleteTransaction, restoreTransaction,
  createCategory, renameCategory, deleteCategory, saveSettings,
  exportPayload, importPayload, resetAll
} from './store.js';
import { computeStats, METRIC_DEFS } from './stats.js';
import {
  formatMoney, formatSignedMoney, formatPercent, parseAmountToCents,
  todayKey, formatMonthCN, formatDateCN, formatRangeCN, formatTime,
  addMonths, addWeeks, addYears, startOfMonth, monthRange, rangeForMode,
  daysInclusive, lastNDaysRange, escapeHTML, downloadText, readFileText, fromDateKey
} from './utils.js';

const $ = (sel) => document.querySelector(sel);
const viewEl = () => document.getElementById('view');
const topbarEl = () => document.getElementById('topbar');
const modalEl = () => document.getElementById('modal-root');
const toastEl = () => document.getElementById('toast-root');

let draft = null;
let modalType = 'expense';
let pendingImport = null;
let deferredInstallPrompt = null;
let lastTab = null;
let toastTimer = null;

/* ================= 初始化 ================= */
export function initUI() {
  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalEl().innerHTML) closeModal();
  });
  window.addEventListener('scroll', () => {
    topbarEl().classList.toggle('scrolled', window.scrollY > 4);
  }, { passive: true });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    showToast('已安装到主屏幕');
    render();
  });
}

/* ================= 渲染入口 ================= */
export function render() {
  const tab = state.tab;
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  topbarEl().innerHTML = topbarHTML();
  if (tab === 'ledger') viewEl().innerHTML = ledgerHTML();
  else if (tab === 'stats') viewEl().innerHTML = statsHTML();
  else viewEl().innerHTML = settingsHTML();

  if (lastTab !== tab) {
    window.scrollTo(0, 0);
    lastTab = tab;
  }
}

function topbarHTML() {
  if (state.tab === 'ledger') {
    return `<div class="topbar-inner">
      <div class="brand">
        <div class="brand-mark">忆</div>
        <div><div class="brand-name">忆账</div><div class="brand-sub">本地记账 · 无需登录</div></div>
      </div>
      <div class="spacer"></div>
      <button class="iconbtn" data-action="open-categories" aria-label="分类管理"><svg class="ic"><use href="#i-wallet"/></svg></button>
      <button class="iconbtn" data-action="tab" data-tab="settings" aria-label="设置"><svg class="ic"><use href="#i-gear"/></svg></button>
    </div>`;
  }
  if (state.tab === 'stats') {
    return `<div class="topbar-inner">
      <div class="brand">
        <div class="brand-mark">忆</div>
        <div><div class="brand-name">统计</div><div class="brand-sub">看清钱花在哪</div></div>
      </div>
      <div class="spacer"></div>
      <button class="iconbtn" data-action="open-stats-prefs" aria-label="统计偏好"><svg class="ic"><use href="#i-edit"/></svg></button>
    </div>`;
  }
  return `<div class="topbar-inner">
    <div class="brand">
      <div class="brand-mark">忆</div>
      <div><div class="brand-name">设置</div><div class="brand-sub">数据与偏好</div></div>
    </div>
  </div>`;
}

/* ================= 账本 ================= */
function ledgerHTML() {
  const range = monthRange(state.viewMonth);
  const txs = state.transactions
    .filter((t) => t.dateKey >= range.startKey && t.dateKey <= range.endKey)
    .sort((a, b) => (b.occurredAt || 0) - (a.occurredAt || 0));

  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.type === 'income') income += t.amountCents;
    else expense += t.amountCents;
  }
  const balance = income - expense;

  const groups = new Map();
  for (const t of txs) {
    if (!groups.has(t.dateKey)) groups.set(t.dateKey, []);
    groups.get(t.dateKey).push(t);
  }
  const dates = [...groups.keys()].sort((a, b) => (a < b ? 1 : -1));

  const listHTML = dates.length
    ? dates.map((date) => {
        const items = groups.get(date);
        let dayExpense = 0;
        for (const t of items) if (t.type === 'expense') dayExpense += t.amountCents;
        return `<div class="day-head"><b>${formatDateCN(date)}</b><span>支出 ${formatMoney(dayExpense)}</span></div>
          <div class="group-card">${items.map(txRowHTML).join('')}</div>`;
      }).join('')
    : `<div class="empty">
        <span class="emoji">📒</span>
        <b>本月还没有记录</b>
        <p>记下第一笔，月底就能看清钱花在哪。</p>
        <button class="btn primary" data-action="open-add" style="max-width:220px;margin:0 auto">记一笔</button>
      </div>`;

  return `<section class="screen">
    <div class="month-bar">
      <button class="nav-arrow" data-action="prev-month" aria-label="上个月"><svg class="ic" style="transform:rotate(180deg)"><use href="#i-chevron"/></svg></button>
      <button class="month-label" data-action="current-month">${formatMonthCN(state.viewMonth)}</button>
      <button class="nav-arrow" data-action="next-month" aria-label="下个月"><svg class="ic"><use href="#i-chevron"/></svg></button>
    </div>

    <div class="summary-card">
      <div class="summary-label">本月支出</div>
      <div class="summary-amount">${formatMoney(expense)}</div>
      <div class="summary-row">
        <div><span>收入</span><strong>${formatMoney(income)}</strong></div>
        <div><span>结余</span><strong>${formatMoney(balance)}</strong></div>
      </div>
    </div>

    <div class="section-head">明细 <span>${txs.length} 笔</span></div>
    ${listHTML}
  </section>
  <button class="fab" data-action="open-add" aria-label="记一笔"><svg class="ic"><use href="#i-plus"/></svg></button>`;
}

function txRowHTML(tx) {
  const cat = getCategory(tx.categoryId);
  const name = cat ? cat.name : '其他';
  const icon = cat ? cat.icon : '📦';
  const color = cat ? cat.color : '#A99E8D';
  const time = formatTime(tx.occurredAt || fromDateKey(tx.dateKey).getTime());
  const note = tx.note ? `${escapeHTML(tx.note)} · ${time}` : time;
  return `<button class="tx-row" data-action="edit-tx" data-id="${tx.id}">
    <span class="cat-badge" style="background:${color}1f">${icon}</span>
    <span class="tx-main"><b>${escapeHTML(name)}</b><small>${note}</small></span>
    <span class="tx-amt ${tx.type}">${formatSignedMoney(tx.amountCents, tx.type)}</span>
  </button>`;
}

/* ================= 统计 ================= */
function statsHTML() {
  const range = rangeForMode(state.statsMode, state.statsAnchor, state.customRange);
  const stats = computeStats({
    transactions: state.transactions,
    categories: state.categories,
    range,
    mode: state.statsMode,
    anchor: state.statsAnchor,
    prefs: state.settings.statsPrefs
  });

  const modeTabs = [
    ['month', '月'], ['week', '周'], ['year', '年'], ['custom', '自定义']
  ].map(([key, label]) => `<button class="chip ${state.statsMode === key ? 'active' : ''}" data-action="stats-mode" data-mode="${key}">${label}</button>`).join('');

  const rangeLabel = state.statsMode === 'month'
    ? formatMonthCN(state.statsAnchor)
    : state.statsMode === 'year'
      ? `${state.statsAnchor.getFullYear()}年`
      : formatRangeCN(range, state.statsMode === 'custom');

  const canShift = state.statsMode !== 'custom';
  const rangeBar = `<div class="range-bar">
    ${canShift ? `<button class="nav-arrow" data-action="stats-prev" aria-label="上一期"><svg class="ic" style="transform:rotate(180deg)"><use href="#i-chevron"/></svg></button>` : '<span style="width:34px"></span>'}
    <span class="range-label">${rangeLabel}</span>
    ${canShift ? `<button class="nav-arrow" data-action="stats-next" aria-label="下一期"><svg class="ic"><use href="#i-chevron"/></svg></button>` : `<button class="chip" data-action="open-custom-stats">调整范围</button>`}
  </div>`;

  const prefs = state.settings.statsPrefs;
  const metricValues = {
    dailyAverage: formatMoney(stats.dailyAverageCents),
    maxExpense: stats.maxExpense ? formatMoney(stats.maxExpense.amountCents) : '—',
    savingsRate: formatPercent(stats.savingsRate),
    count: `${stats.summary.count} 笔`
  };
  const metricCards = (prefs.metrics || [])
    .map((key) => {
      const def = METRIC_DEFS.find((m) => m.key === key);
      if (!def) return '';
      return `<div class="stat-card"><span>${def.label}</span><b>${metricValues[key]}</b></div>`;
    }).join('');

  const insight = stats.insight
    ? `<div class="insight"><svg class="ic sm"><use href="#i-spark"/></svg><div>${escapeHTML(stats.insight)}</div></div>`
    : '';

  const breakdown = stats.breakdown;
  const donutStyle = buildDonutStyle(breakdown);
  const legend = breakdown.slice(0, 6).map((b) => `<div class="legend-row">
    <i style="background:${b.color}"></i><span>${escapeHTML(b.name)}</span><b>${Math.round(b.percentage * 100)}%</b>
  </div>`).join('');

  const trend = stats.series.buckets;
  const maxVal = Math.max(1, ...trend.map((b) => Math.max(b.incomeCents, b.expenseCents)));
  const step = Math.max(1, Math.ceil(trend.length / 6));
  const trendHTML = trend.map((b, i) => {
    const ih = Math.max(0, Math.round((b.incomeCents / maxVal) * 100));
    const eh = Math.max(0, Math.round((b.expenseCents / maxVal) * 100));
    const showLabel = i % step === 0 || i === trend.length - 1;
    return `<div class="trend-group">
      <div class="trend-pair">
        <div class="trend-bar income" style="height:${ih}%"></div>
        <div class="trend-bar expense" style="height:${eh}%"></div>
      </div>
      ${showLabel ? `<label>${b.label}</label>` : '<label></label>'}
    </div>`;
  }).join('');

  const ranking = stats.ranking.map((b, i) => `<div class="rank-row">
    <span class="rank">${i + 1}</span>
    <span class="rank-name">${escapeHTML(b.name)}</span>
    <span class="rank-bar"><i style="width:${Math.max(3, Math.round(b.percentage * 100))}%;background:${b.color}"></i></span>
    <b>${formatMoney(b.amountCents)}</b>
  </div>`).join('');

  const noData = !stats.summary.count;

  return `<section class="screen">
    <div class="stats-tabs">${modeTabs}</div>
    ${rangeBar}

    <div class="stat-cards">
      <div class="stat-card"><span>支出</span><b>${formatMoney(stats.summary.expenseCents)}</b></div>
      <div class="stat-card"><span>收入</span><b>${formatMoney(stats.summary.incomeCents)}</b></div>
      <div class="stat-card"><span>结余</span><b>${formatMoney(stats.summary.balanceCents)}</b></div>
    </div>
    ${metricCards ? `<div class="metric-grid">${metricCards}</div>` : ''}
    ${insight}

    ${noData ? `<div class="empty">
      <span class="emoji">📊</span>
      <b>所选范围内暂无数据</b>
      <p>换个时间范围，或先记一笔。</p>
      <button class="btn primary" data-action="open-add" style="max-width:220px;margin:0 auto">记一笔</button>
    </div>` : `
      <div class="card">
        <div class="card-head"><b>支出构成</b><span class="muted">${breakdown.length} 个分类</span></div>
        <div class="chart-row">
          <div class="donut-wrap">
            <div class="donut" style="${donutStyle}"></div>
            <div class="donut-center"><div><small>总支出</small><b>${formatMoney(stats.summary.expenseCents)}</b></div></div>
          </div>
          <div class="legend">${legend || '<span class="muted">暂无支出</span>'}</div>
        </div>
      </div>

      <div class="card" style="margin-top:12px">
        <div class="card-head"><b>收支趋势</b><span class="muted">${stats.series.grain === 'day' ? '按日' : stats.series.grain === 'week' ? '按周' : '按月'}</span></div>
        <div class="trend"><div class="trend-bars">${trendHTML}</div></div>
      </div>

      <div class="card" style="margin-top:12px;overflow:hidden">
        <div class="card-head"><b>分类排行</b><span class="muted">支出 Top 5</span></div>
        <div class="rank-list">${ranking || '<div class="rank-row"><span class="muted">暂无支出</span></div>'}</div>
      </div>
    `}
  </section>
  <button class="fab" data-action="open-add" aria-label="记一笔"><svg class="ic"><use href="#i-plus"/></svg></button>`;
}

function buildDonutStyle(breakdown) {
  if (!breakdown.length) return 'background:var(--surface-2)';
  let acc = 0;
  const stops = [];
  for (const b of breakdown) {
    const start = acc;
    acc += b.percentage * 100;
    stops.push(`${b.color} ${start.toFixed(2)}% ${Math.min(acc, 100).toFixed(2)}%`);
  }
  if (acc < 100) {
    const last = breakdown[breakdown.length - 1];
    stops.push(`${last.color} ${acc.toFixed(2)}% 100%`);
  }
  return `background:conic-gradient(${stops.join(',')})`;
}

/* ================= 设置 ================= */
function settingsHTML() {
  const lastBackup = state.settings.lastBackupAt
    ? formatDateCN(String(state.settings.lastBackupAt).slice(0, 10))
    : '从未导出';
  const installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;

  return `<section class="screen">
    <div class="status-card">
      <svg class="ic"><use href="#i-shield"/></svg>
      <div><b>本地优先 · 无需登录</b><span>数据只保存在这台设备的浏览器中</span></div>
    </div>

    <div class="settings-group">
      <div class="group-title">数据</div>
      <div class="settings-card">
        <button class="setting-row" data-action="export-data">
          <span class="setting-icon">⬇️</span>
          <span class="setting-main"><b>导出 JSON 备份</b><small>上次导出：${lastBackup}</small></span>
          <svg class="ic sm"><use href="#i-chevron"/></svg>
        </button>
        <button class="setting-row" data-action="import-data">
          <span class="setting-icon">⬆️</span>
          <span class="setting-main"><b>导入 JSON 备份</b><small>合并或覆盖现有数据</small></span>
          <svg class="ic sm"><use href="#i-chevron"/></svg>
        </button>
        <button class="setting-row danger" data-action="clear-data">
          <span class="setting-icon">🧹</span>
          <span class="setting-main"><b>清空所有数据</b><small>不可撤销，建议先导出备份</small></span>
          <svg class="ic sm"><use href="#i-chevron"/></svg>
        </button>
      </div>
      <input id="import-file" type="file" accept="application/json,.json" hidden>
    </div>

    <div class="settings-group">
      <div class="group-title">记账</div>
      <div class="settings-card">
        <button class="setting-row" data-action="open-categories">
          <span class="setting-icon">🏷️</span>
          <span class="setting-main"><b>分类管理</b><small>预设分类与自定义分类</small></span>
          <svg class="ic sm"><use href="#i-chevron"/></svg>
        </button>
        <button class="setting-row" data-action="open-stats-prefs">
          <span class="setting-icon">📊</span>
          <span class="setting-main"><b>统计偏好</b><small>指标卡与分类维度</small></span>
          <svg class="ic sm"><use href="#i-chevron"/></svg>
        </button>
      </div>
    </div>

    <div class="settings-group">
      <div class="group-title">关于</div>
      <div class="settings-card">
        <button class="setting-row" data-action="show-privacy">
          <span class="setting-icon">🔒</span>
          <span class="setting-main"><b>隐私说明</b></span>
          <svg class="ic sm"><use href="#i-chevron"/></svg>
        </button>
        <div class="setting-row">
          <span class="setting-icon">ℹ️</span>
          <span class="setting-main"><b>版本</b></span>
          <span class="setting-value">2.0.0</span>
        </div>
      </div>
    </div>

    <div class="install-card">
      <b>${installed ? '已在主屏幕运行' : '安装到 iPhone 主屏幕'}</b>
      <p>${installed ? '你正在以独立 App 的方式使用忆账。' : '添加到主屏幕后，可以像 App 一样全屏打开，并支持离线使用。'}</p>
      ${installed ? '' : `<div class="steps">Safari：底部「分享」→「添加到主屏幕」<br>Chrome：右上角菜单 →「安装应用」</div>
      <button class="btn primary small" data-action="install-app" style="margin-top:10px">立即安装 / 查看方法</button>`}
    </div>

    <p class="fineprint">忆账不接入账号、广告或第三方统计。<br>导出的 JSON 含个人账目，请妥善保管。</p>
  </section>`;
}

/* ================= 记一笔 Sheet ================= */
function openTransactionSheet(tx = null) {
  draft = tx ? {
    mode: 'edit',
    id: tx.id,
    type: tx.type,
    amountText: (tx.amountCents / 100).toFixed(2),
    categoryId: tx.categoryId,
    dateKey: tx.dateKey,
    note: tx.note || '',
    creating: false
  } : {
    mode: 'add',
    type: 'expense',
    amountText: '',
    categoryId: categoriesFor('expense')[0]?.id || '',
    dateKey: todayKey(),
    note: '',
    creating: false
  };
  if (!draft.categoryId) draft.categoryId = categoriesFor(draft.type)[0]?.id || '';
  openModal(transactionSheetHTML());
  setTimeout(() => {
    const input = document.getElementById('tx-amount');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }, 60);
}

function transactionSheetHTML() {
  const editing = draft.mode === 'edit';
  return `<div class="sheet-backdrop" data-action="close-modal">
    <div class="sheet" data-modal-panel>
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <div class="sheet-title">${editing ? '编辑记录' : '记一笔'}</div>
        <button class="iconbtn sheet-close" data-action="dismiss-modal" aria-label="关闭"><svg class="ic"><use href="#i-close"/></svg></button>
      </div>

      <div class="segmented" id="tx-type" style="margin:6px 0 0">
        <button class="${draft.type === 'expense' ? 'active' : ''}" data-action="select-type" data-type="expense">支出</button>
        <button class="${draft.type === 'income' ? 'active' : ''}" data-action="select-type" data-type="income">收入</button>
      </div>

      <div class="amount-display">
        <span>¥</span>
        <input id="tx-amount" inputmode="decimal" autocomplete="off" value="${escapeHTML(draft.amountText)}" placeholder="0.00" aria-label="金额">
      </div>

      <div class="quick-amounts">
        ${['10', '20', '50', '100', '200'].map((v) => `<button class="chip" data-action="quick-amount" data-amount="${v}">${v}</button>`).join('')}
      </div>

      <div class="section-label">分类 <span>点选即可</span></div>
      <div class="cat-grid" id="tx-cats">${categoryGridHTML(draft.type)}</div>

      <div class="form-row" id="new-cat-row" ${draft.creating ? '' : 'hidden'}>
        <div class="form-field" style="flex:2">
          <label>新分类名称（≤8 字）</label>
          <input id="new-cat-name" maxlength="8" placeholder="例如：咖啡">
        </div>
        <button class="btn small primary" data-action="create-inline-cat" style="align-self:flex-end;flex:1">创建并选中</button>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label>日期</label>
          <input id="tx-date" type="date" max="${todayKey()}" value="${draft.dateKey}">
        </div>
        <div class="form-field" style="flex:1.4">
          <label>备注（可选）</label>
          <input id="tx-note" maxlength="50" value="${escapeHTML(draft.note)}" placeholder="午饭、地铁…">
        </div>
      </div>

      <div class="sheet-actions">
        <button class="btn primary" data-action="save-tx">保存</button>
        ${editing ? '<button class="btn danger" data-action="delete-tx">删除记录</button>' : ''}
      </div>
    </div>
  </div>`;
}

function categoryGridHTML(type) {
  const cats = categoriesFor(type).slice(0, 15);
  const buttons = cats.map((c) => `<button class="cat ${c.id === draft.categoryId ? 'selected' : ''}" data-action="select-cat" data-id="${c.id}">
    <span class="emoji">${c.icon}</span>${escapeHTML(c.name)}
  </button>`).join('');
  return `${buttons}<button class="cat new" data-action="new-category-inline"><span class="emoji">＋</span>新建</button>`;
}

/* ================= 分类管理 ================= */
function openCategoriesModal(type = 'expense') {
  modalType = type;
  openModal(categoriesModalHTML());
}

function categoriesModalHTML() {
  const cats = state.categories
    .filter((c) => c.type === modalType)
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  const rows = cats.map((c) => {
    const count = state.transactions.filter((t) => t.categoryId === c.id).length;
    const canDelete = !c.isPreset && !c.isSystem;
    const canRename = !c.isPreset && !c.isSystem;
    return `<div class="cat-row">
      <span class="emoji">${c.icon}</span>
      <span class="name">${canRename ? `<button style="font:inherit;font-weight:600;color:inherit;padding:0" data-action="rename-cat" data-id="${c.id}">${escapeHTML(c.name)}</button>` : escapeHTML(c.name)}</span>
      <span class="meta">${count} 笔${c.isSystem ? ' · 系统' : ''}</span>
      ${canDelete ? `<button class="del" data-action="delete-cat" data-id="${c.id}">删除</button>` : ''}
    </div>`;
  }).join('');

  return `<div class="sheet-backdrop" data-action="close-modal">
    <div class="sheet" data-modal-panel>
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <div class="sheet-title">分类管理</div>
        <button class="iconbtn sheet-close" data-action="dismiss-modal" aria-label="关闭"><svg class="ic"><use href="#i-close"/></svg></button>
      </div>
      <div class="segmented" style="margin:4px 0 12px">
        <button class="${modalType === 'expense' ? 'active' : ''}" data-action="cat-type" data-type="expense">支出分类</button>
        <button class="${modalType === 'income' ? 'active' : ''}" data-action="cat-type" data-type="income">收入分类</button>
      </div>
      <div class="cat-manage">${rows}</div>
      <div class="form-row" style="margin-top:14px">
        <div class="form-field">
          <label>新分类名称（≤8 字）</label>
          <input id="new-cat-input" maxlength="8" placeholder="例如：咖啡">
        </div>
        <button class="btn small primary" data-action="create-cat" style="align-self:flex-end;flex:1">添加</button>
      </div>
      <p class="fineprint">预设分类不可删除；自定义分类删除后，记录会归入「其他」。</p>
    </div>
  </div>`;
}

/* ================= 统计弹窗 ================= */
function openCustomStats() {
  const range = state.customRange || lastNDaysRange(90);
  openModal(`<div class="sheet-backdrop" data-action="close-modal">
    <div class="sheet" data-modal-panel>
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <div class="sheet-title">自定义统计范围</div>
        <button class="iconbtn sheet-close" data-action="dismiss-modal" aria-label="关闭"><svg class="ic"><use href="#i-close"/></svg></button>
      </div>
      <div class="form-row">
        <div class="form-field"><label>开始日期</label><input id="custom-start" type="date" value="${range.startKey}" max="${todayKey()}"></div>
        <div class="form-field"><label>结束日期</label><input id="custom-end" type="date" value="${range.endKey}" max="${todayKey()}"></div>
      </div>
      <div class="section-label">快捷范围</div>
      <div class="chiprow">
        <button class="chip" data-action="quick-range" data-days="7">最近 7 天</button>
        <button class="chip" data-action="quick-range" data-days="30">最近 30 天</button>
        <button class="chip" data-action="quick-range" data-days="90">最近 90 天</button>
        <button class="chip" data-action="quick-range" data-preset="quarter">本季度</button>
        <button class="chip" data-action="quick-range" data-preset="year">今年</button>
        <button class="chip" data-action="quick-range" data-preset="lastYear">去年</button>
      </div>
      <button class="btn primary" data-action="apply-custom-range" style="margin-top:16px">应用</button>
      <p class="fineprint">最长 5 年；结束日期不能晚于今天。</p>
    </div>
  </div>`);
}

function openStatsPrefs() {
  const prefs = state.settings.statsPrefs || {};
  const selectedMetrics = new Set(prefs.metrics || []);
  const selectedCats = new Set(prefs.categoryIds || []);
  const metrics = METRIC_DEFS.map((m) => `<button class="chip ${selectedMetrics.has(m.key) ? 'selected' : ''}" data-action="toggle-metric" data-key="${m.key}">${m.label}</button>`).join('');
  const cats = state.categories
    .filter((c) => c.type === 'expense')
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map((c) => `<button class="chip ${selectedCats.has(c.id) ? 'selected' : ''}" data-action="toggle-cat-pref" data-id="${c.id}">${c.icon} ${escapeHTML(c.name)}</button>`).join('');

  openModal(`<div class="sheet-backdrop" data-action="close-modal">
    <div class="sheet" data-modal-panel>
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <div class="sheet-title">统计偏好</div>
        <button class="iconbtn sheet-close" data-action="dismiss-modal" aria-label="关闭"><svg class="ic"><use href="#i-close"/></svg></button>
      </div>
      <div class="section-label">指标卡</div>
      <div class="chiprow" style="flex-wrap:wrap;overflow:visible">${metrics}</div>
      <div class="section-label">分类维度 <span>不选 = 全部分类</span></div>
      <div class="chiprow" style="flex-wrap:wrap;overflow:visible">${cats}</div>
      <button class="btn primary" data-action="save-stats-prefs" style="margin-top:18px">保存偏好</button>
      <p class="fineprint">偏好仅保存在本机，不影响账本数据。</p>
    </div>
  </div>`);
}

/* ================= 通用弹窗 ================= */
function openModal(html) {
  modalEl().innerHTML = html;
  modalEl().classList.add('active');
}

function closeModal() {
  modalEl().innerHTML = '';
  modalEl().classList.remove('active');
  draft = null;
}

function showToast(message, actionLabel, action) {
  const root = toastEl();
  root.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'toast';
  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);
  if (actionLabel) {
    const btn = document.createElement('button');
    btn.textContent = actionLabel;
    btn.addEventListener('click', async () => {
      try { await action?.(); } finally { el.remove(); }
    });
    el.appendChild(btn);
  }
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 240);
  }, 5000);
}

function confirmDialog({ title, message, confirmLabel = '确定', danger = false, onConfirm }) {
  openModal(`<div class="dialog-backdrop" data-action="close-modal">
    <div class="dialog" data-modal-panel>
      <h3>${escapeHTML(title)}</h3>
      <p>${message}</p>
      <div class="dialog-actions">
        <button class="btn small" data-action="dismiss-modal">取消</button>
        <button class="btn small ${danger ? 'danger' : 'primary'}" id="confirm-action">${escapeHTML(confirmLabel)}</button>
      </div>
    </div>
  </div>`);
  document.getElementById('confirm-action').addEventListener('click', async () => {
    try {
      await onConfirm?.();
    } catch (err) {
      console.error(err);
      showToast(err?.message || '操作失败');
    }
  }, { once: true });
}

/* ================= 事件 ================= */
async function onClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'close-modal') {
    if (e.target.closest('[data-modal-panel]')) return;
    closeModal();
    return;
  }

  if (action === 'dismiss-modal') {
    closeModal();
    return;
  }

  try {
    switch (action) {
      case 'tab':
        state.tab = el.dataset.tab;
        render();
        break;

      case 'prev-month':
        state.viewMonth = addMonths(state.viewMonth, -1);
        render();
        break;
      case 'next-month':
        state.viewMonth = addMonths(state.viewMonth, 1);
        render();
        break;
      case 'current-month':
        state.viewMonth = startOfMonth(new Date());
        render();
        break;

      case 'open-add':
        openTransactionSheet();
        break;
      case 'edit-tx': {
        const tx = state.transactions.find((t) => t.id === el.dataset.id);
        if (tx) openTransactionSheet(tx);
        break;
      }

      case 'select-type':
        draft.type = el.dataset.type;
        if (!getCategory(draft.categoryId) || getCategory(draft.categoryId)?.type !== draft.type) {
          draft.categoryId = categoriesFor(draft.type)[0]?.id || '';
        }
        document.querySelectorAll('#tx-type button').forEach((b) => {
          b.classList.toggle('active', b.dataset.type === draft.type);
        });
        document.getElementById('tx-cats').innerHTML = categoryGridHTML(draft.type);
        break;

      case 'select-cat':
        draft.categoryId = el.dataset.id;
        document.querySelectorAll('#tx-cats .cat').forEach((b) => {
          b.classList.toggle('selected', b.dataset.id === draft.categoryId);
        });
        break;

      case 'quick-amount': {
        const input = document.getElementById('tx-amount');
        if (input) {
          input.value = el.dataset.amount;
          draft.amountText = input.value;
        }
        break;
      }

      case 'new-category-inline': {
        const row = document.getElementById('new-cat-row');
        if (row) {
          row.hidden = false;
          document.getElementById('new-cat-name')?.focus();
        }
        break;
      }

      case 'create-inline-cat': {
        const input = document.getElementById('new-cat-name');
        const name = input?.value || '';
        const cat = await createCategory({ name, type: draft.type });
        draft.categoryId = cat.id;
        draft.creating = false;
        document.getElementById('new-cat-row').hidden = true;
        document.getElementById('tx-cats').innerHTML = categoryGridHTML(draft.type);
        showToast(`已创建分类「${cat.name}」`);
        break;
      }

      case 'save-tx':
        await saveDraft();
        break;

      case 'delete-tx':
        await deleteDraft();
        break;

      case 'open-categories':
        openCategoriesModal('expense');
        break;

      case 'cat-type':
        modalType = el.dataset.type;
        modalEl().innerHTML = categoriesModalHTML();
        break;

      case 'create-cat': {
        const input = document.getElementById('new-cat-input');
        const cat = await createCategory({ name: input?.value || '', type: modalType });
        modalEl().innerHTML = categoriesModalHTML();
        showToast(`已创建分类「${cat.name}」`);
        break;
      }

      case 'rename-cat': {
        const category = getCategory(el.dataset.id);
        if (!category) break;
        const name = prompt('修改分类名称（≤8 字）', category.name);
        if (name == null) break;
        await renameCategory(category.id, name);
        modalEl().innerHTML = categoriesModalHTML();
        showToast('分类已更新');
        break;
      }

      case 'delete-cat': {
        const category = getCategory(el.dataset.id);
        if (!category) break;
        const count = state.transactions.filter((t) => t.categoryId === category.id).length;
        confirmDialog({
          title: '删除分类？',
          message: count > 0
            ? `「${escapeHTML(category.name)}」下有 ${count} 条记录，删除后会归入「其他」。`
            : `确定删除「${escapeHTML(category.name)}」吗？`,
          confirmLabel: '删除',
          danger: true,
          onConfirm: async () => {
            await deleteCategory(category.id);
            closeModal();
            render();
            showToast('分类已删除');
            openCategoriesModal(modalType);
          }
        });
        break;
      }

      case 'stats-mode':
        state.statsMode = el.dataset.mode;
        if (state.statsMode === 'custom' && !state.customRange) {
          state.customRange = lastNDaysRange(90);
        }
        render();
        break;

      case 'stats-prev':
        state.statsAnchor = state.statsMode === 'week'
          ? addWeeks(state.statsAnchor, -1)
          : state.statsMode === 'year'
            ? addYears(state.statsAnchor, -1)
            : addMonths(state.statsAnchor, -1);
        render();
        break;
      case 'stats-next':
        state.statsAnchor = state.statsMode === 'week'
          ? addWeeks(state.statsAnchor, 1)
          : state.statsMode === 'year'
            ? addYears(state.statsAnchor, 1)
            : addMonths(state.statsAnchor, 1);
        render();
        break;

      case 'open-custom-stats':
        openCustomStats();
        break;

      case 'quick-range': {
        const range = quickRangeFrom(el);
        if (range) {
          document.getElementById('custom-start').value = range.startKey;
          document.getElementById('custom-end').value = range.endKey;
        }
        break;
      }

      case 'apply-custom-range': {
        const start = document.getElementById('custom-start')?.value;
        const end = document.getElementById('custom-end')?.value;
        if (!start || !end) { showToast('请选择开始和结束日期'); break; }
        if (start > end) { showToast('开始日期不能晚于结束日期'); break; }
        if (end > todayKey()) { showToast('结束日期不能晚于今天'); break; }
        if (daysInclusive(start, end) > 365 * 5 + 2) { showToast('范围最长 5 年'); break; }
        state.customRange = { startKey: start, endKey: end };
        state.statsMode = 'custom';
        state.statsAnchor = fromDateKey(end);
        closeModal();
        render();
        break;
      }

      case 'open-stats-prefs':
        openStatsPrefs();
        break;

      case 'toggle-metric':
      case 'toggle-cat-pref':
        el.classList.toggle('selected');
        break;

      case 'save-stats-prefs': {
        const metrics = [...modalEl().querySelectorAll('[data-action="toggle-metric"].selected')].map((b) => b.dataset.key);
        const categoryIds = [...modalEl().querySelectorAll('[data-action="toggle-cat-pref"].selected')].map((b) => b.dataset.id);
        await saveSettings({ statsPrefs: { metrics, categoryIds } });
        closeModal();
        render();
        showToast('统计偏好已保存');
        break;
      }

      case 'export-data': {
        const payload = exportPayload();
        downloadText(`忆账备份-${todayKey()}.json`, JSON.stringify(payload, null, 2));
        await saveSettings({ lastBackupAt: new Date().toISOString() });
        render();
        showToast('备份已导出');
        break;
      }

      case 'import-data':
        document.getElementById('import-file')?.click();
        break;

      case 'clear-data':
        confirmDialog({
          title: '清空所有数据？',
          message: '将删除全部记账记录与分类，且不可恢复。建议先导出 JSON 备份。',
          confirmLabel: '清空',
          danger: true,
          onConfirm: async () => {
            await resetAll();
            closeModal();
            render();
            showToast('已清空所有数据');
          }
        });
        break;

      case 'show-privacy':
        openModal(`<div class="dialog-backdrop" data-action="close-modal">
          <div class="dialog" data-modal-panel>
            <h3>隐私说明</h3>
            <p>忆账不需要账号，也不运营服务器。记账数据只保存在这台设备的浏览器 IndexedDB 中，不会上传到任何第三方。导出的 JSON 备份由你自行保管。</p>
            <div class="dialog-actions"><button class="btn small primary" data-action="dismiss-modal">知道了</button></div>
          </div>
        </div>`);
        break;

      case 'install-app':
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          await deferredInstallPrompt.userChoice;
          deferredInstallPrompt = null;
        } else {
          openModal(`<div class="dialog-backdrop" data-action="close-modal">
            <div class="dialog" data-modal-panel>
              <h3>安装到主屏幕</h3>
              <p>iPhone 请用 Safari 打开本页，点击底部的「分享」按钮，再选择「添加到主屏幕」。<br><br>Android / 桌面 Chrome 可在浏览器菜单中点击「安装应用」。</p>
              <div class="dialog-actions"><button class="btn small primary" data-action="dismiss-modal">知道了</button></div>
            </div>
          </div>`);
        }
        break;
    }
  } catch (err) {
    console.error(err);
    showToast(err?.message || '操作失败，请重试');
  }
}

function onInput(e) {
  if (!draft) return;
  if (e.target.id === 'tx-amount') draft.amountText = e.target.value;
  else if (e.target.id === 'tx-date') draft.dateKey = e.target.value || todayKey();
  else if (e.target.id === 'tx-note') draft.note = e.target.value;
}

async function onChange(e) {
  if (e.target.id !== 'import-file') return;
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await readFileText(file);
    const payload = JSON.parse(text);
    if (!Array.isArray(payload.transactions) || !Array.isArray(payload.categories)) {
      throw new Error('备份文件格式不正确');
    }
    pendingImport = payload;
    const preview = `记账 ${payload.transactions.length} 条 · 分类 ${payload.categories.length} 个`;
    openModal(`<div class="dialog-backdrop" data-action="close-modal">
      <div class="dialog" data-modal-panel>
        <h3>导入备份</h3>
        <p>${escapeHTML(preview)}<br>合并会按 ID 去重；覆盖会先清空现有数据。</p>
        <div class="dialog-actions" style="flex-direction:column">
          <button class="btn small primary" data-action="import-merge">合并导入</button>
          <button class="btn small danger" data-action="import-replace">覆盖导入</button>
          <button class="btn small ghost" data-action="dismiss-modal">取消</button>
        </div>
      </div>
    </div>`);
  } catch (err) {
    console.error(err);
    showToast('无法读取备份文件');
  }
}

/* 导入按钮在弹窗里，用单独委托处理 */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action="import-merge"], [data-action="import-replace"]');
  if (!el || !pendingImport) return;
  const mode = el.dataset.action === 'import-replace' ? 'replace' : 'merge';
  try {
    const result = await importPayload(pendingImport, mode);
    pendingImport = null;
    closeModal();
    render();
    showToast(`已导入 ${result.transactions} 条记录`);
  } catch (err) {
    console.error(err);
    showToast(err?.message || '导入失败');
  }
});

async function saveDraft() {
  if (!draft) return;
  const cents = parseAmountToCents(draft.amountText);
  if (!cents) { showToast('请输入大于 0 的有效金额'); return; }
  if (!draft.categoryId) { showToast('请选择分类'); return; }
  if (!draft.dateKey) { showToast('请选择日期'); return; }
  if (draft.dateKey > todayKey()) { showToast('不能记录未来日期'); return; }

  if (draft.mode === 'edit') {
    await updateTransaction(draft.id, {
      type: draft.type,
      amountCents: cents,
      categoryId: draft.categoryId,
      dateKey: draft.dateKey,
      note: draft.note
    });
    closeModal();
    render();
    showToast('记录已更新');
  } else {
    const type = draft.type;
    await addTransaction({
      type,
      amountCents: cents,
      categoryId: draft.categoryId,
      dateKey: draft.dateKey,
      note: draft.note
    });
    closeModal();
    render();
    showToast(`已记录 · ${formatSignedMoney(cents, type)}`);
  }
}

async function deleteDraft() {
  if (!draft || draft.mode !== 'edit') return;
  const tx = state.transactions.find((t) => t.id === draft.id);
  if (!tx) { closeModal(); return; }
  await deleteTransaction(tx.id);
  closeModal();
  render();
  showToast('已删除记录', '撤销', async () => {
    await restoreTransaction(tx);
    render();
  });
}

function quickRangeFrom(el) {
  if (el.dataset.days) return lastNDaysRange(Number(el.dataset.days));
  const now = new Date();
  if (el.dataset.preset === 'quarter') {
    const q = Math.floor(now.getMonth() / 3);
    const start = new Date(now.getFullYear(), q * 3, 1, 12);
    return { startKey: toKey(start), endKey: todayKey() };
  }
  if (el.dataset.preset === 'year') {
    return { startKey: `${now.getFullYear()}-01-01`, endKey: todayKey() };
  }
  if (el.dataset.preset === 'lastYear') {
    const y = now.getFullYear() - 1;
    return { startKey: `${y}-01-01`, endKey: `${y}-12-31` };
  }
  return null;
}

function toKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
