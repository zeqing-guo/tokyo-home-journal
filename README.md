# Lambda 的东京家居逛街手帐 🪑

私人收藏的 **84 家**日本家具、中古器物与生活杂货小店的手绘风逛街手帐网站。纯静态，无需构建，零依赖，支持 **7 国语言**。

## 特色

- **84 家实景转手绘小店插画**：每家店都基于真实门面 / 店内实拍图重绘为统一的水彩彩铅手绘风格。
- **真实方位手绘东京逛店地图**：上北下南的东京手绘地图与 7 个街区交互小旗，点击即可筛选对应街区。
- **双维度筛选与跨语言搜索**：支持按街区、品类（家具+家居都卖 / 仅家居用品）、风格及关键词搜索。
- **7 国语言切换**：支持简体中文 `zh-CN`、繁體中文 `zh-TW`、日本語 `ja`、English `en`、한국어 `ko`、ภาษาไทย `th`、Tiếng Việt `vi`，各语种均配专属圆润手写风字体。

## 本地预览

- **macOS**：双击 `start.command`（会自动启动本地服务并打开浏览器）
- **命令行**：在项目根目录运行 `python3 -m http.server 8000`，然后访问 http://localhost:8000

> 页面通过 `fetch` 读取 `data/stores.json` 与 `data/i18n/*.json`，直接双击 `index.html`（`file://`）会被浏览器拦截，请通过本地服务或线上站点访问。

## 目录结构

```text
index.html                            页面结构与语言初始化
css/style.css                         手绘手账样式（纸张纹理、胶带、波浪描边等）
js/app.js                             多语言、渲染、筛选、地图小旗与详情弹窗
data/stores.json                      84 家日本店铺数据
data/i18n/*.json                      7 种语言完整翻译
assets/images/                        手绘街景、东京手绘地图、头像等主插画
assets/images/stores/store-{id}.jpg   84 家店铺专属实景转手绘插画
start.command                         macOS 双击启动脚本
```

## 小技巧与分享

- 筛选与语言状态会自动同步到 URL，可直接分享，如 `?lang=ja&region=meguro&style=vintage_antique`
- 单家店铺支持直达分享链接：`#store-32`
- 地图小旗位置与街区配色可在 `js/app.js` 顶部的 `REGION_LOOK` 中调整

## 欢迎推荐好店

如果你在东京或日本其他城市发现了宝藏家具、中古或家居小店，欢迎写信至 **zeqing@lambdaintheshell.com** 推荐给 Lambda！
