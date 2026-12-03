import { initStore } from './store.js';
import { initUI, render } from './ui.js';

async function main() {
  try {
    await initStore();
    initUI();
    render();
  } catch (err) {
    console.error(err);
    const view = document.getElementById('view');
    if (view) {
      view.innerHTML = `<div class="empty">
        <span class="emoji">⚠️</span>
        <b>无法打开本地数据库</b>
        <p>请确认浏览器允许本站使用 IndexedDB；Safari 无痕模式可能限制本地存储。换用普通窗口或关闭无痕模式后再试。</p>
      </div>`;
    }
  }
  registerServiceWorker();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const secure = location.protocol === 'https:'
    || location.hostname === 'localhost'
    || location.hostname === '127.0.0.1';
  if (!secure) {
    console.info('Service Worker 需要 HTTPS 或 localhost；当前环境将只在线使用。');
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch((err) => {
      console.warn('Service Worker 注册失败：', err);
    });
  });
}

main();
