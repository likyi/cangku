# 忆账 PWA · 前端

## 运行

在 `PWA记账版/` 目录执行：

```bash
npm start
```

然后浏览器打开 `http://localhost:5173`。

> 也可以直接 `python -m http.server 5173 --directory frontend`。

## 在 iPhone 上使用

PWA 的「安装到主屏幕」和 Service Worker 离线缓存需要 **HTTPS**。任选一个免费静态托管：

1. **Netlify Drop**：把 `frontend/` 文件夹拖到 Netlify Drop，获得 HTTPS 链接。
2. **GitHub Pages**：把 `frontend/` 内容推到仓库，开启 Pages。
3. **Cloudflare Pages / Vercel**：导入仓库，构建目录选 `frontend`，无构建命令。

部署后用 iPhone Safari 打开链接 → 底部「分享」→「添加到主屏幕」。

## 数据

- 所有数据保存在浏览器 **IndexedDB**，不上传服务器。
- 设置 → 导出 JSON 备份；换浏览器 / 清缓存前务必先导出。
- 清理 Safari 网站数据会删除账本数据。

## 功能

- 支出 / 收入快速记账，分类点选、最近使用排序
- 自定义分类、删除保护（记录归入「其他」）
- 月度明细、按日分组
- 统计中心：月 / 周 / 年 / 自定义范围，指标卡、分类占比、排行、趋势、环比洞察
- JSON 导出 / 合并导入 / 覆盖导入
- PWA 安装与离线缓存
- 深色模式、移动端安全区适配

## 目录

```
frontend/
├── index.html
├── manifest.webmanifest
├── service-worker.js
├── css/styles.css
├── js/
│   ├── app.js       # 启动、Service Worker
│   ├── ui.js        # 页面渲染与交互
│   ├── store.js     # 本地仓库与导入导出
│   ├── stats.js     # 统计引擎（纯函数）
│   ├── db.js        # IndexedDB 封装
│   ├── utils.js     # 日期、金额、格式化
│   └── seed.js      # 预设分类与默认设置
└── icons/
```
