# Life Workbench · 中文说明

一个纯本地运行的个人工作台：把长期目标拆成「主线 → 阶段」，把每天的任务排进早/中/晚，
用番茄钟记录专注，按周做计划与审计，最后在统计页回看。

它同时也是我用来研究一件事的样本：**AI 生成的 UI 软件，怎么判断它到底对不对？**
英文主文档在 [`README.md`](README.md)，最值得看的是
[`VIBE_CODING_NOTES.md`](VIBE_CODING_NOTES.md)：里面记了 12 个我在真实使用中踩到的缺陷，
以及它们为什么都是「缺少 test oracle」的问题。

![Demo](docs/screenshots/demo.gif)

## 快速运行

需要 Node.js 18+，没有 npm 依赖，也没有构建步骤。

```bash
npm start
# 打开 http://127.0.0.1:47821
```

也可以直接双击 `index.html` 用网页版看演示（数据存在浏览器 localStorage，和本地文件模式分开）。

```bash
npm test
```

## 功能

- **今日**：早/中/晚三段任务，批注、精力、预计/实际用时，番茄钟正计时/倒计时。
- **本周**：7 天分布、周预算、循环任务、习惯打卡，底部是「本周计划 + 本周审计」。
- **长期**：主线与阶段甘特图；阶段可标「确定 / 计划中 / 可能」，不确定的显示为灰色。
- **清单 / 月历 / 统计**：看板、日历、完成率、专注时长、最近 14 天。
- **本地优先**：数据只在本机 `data/workbench.json`，不联网、不上传。

## 目录

```
├─ index.html
├─ server.mjs              可选本地服务（文件持久化）
├─ js/store.js             唯一数据源
├─ js/views/               七个页面
├─ tests/                  数据层 + 服务生命周期测试
├─ docs/ARCHITECTURE.md    架构与生命周期说明
├─ docs/screenshots/       README 截图
├─ examples/demo-state.json 演示数据（可在设置里导入）
└─ VIBE_CODING_NOTES.md    AI 辅助开发 / oracle 复盘
```

## 限制

- 单人、本地、无账号、无同步、无移动端。
- 界面是中文；暂未做 i18n。
- 公开版**不包含**私有版里的桌面桌宠及第三方美术/音频素材（授权原因），也不包含个人扩展。
- 这是个人作品与研究笔记，不是论文结果。

## License

代码 MIT。第三方说明见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
