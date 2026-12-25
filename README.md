# 恩声 · 约翰福音 ESV 英语纠音（GraceVoice · John ESV）

面向中国大陆及全球中文用户的《约翰福音》（ESV 版本）英语跟读与发音纠正 PWA 网站。无需安装原生 App，用手机 Safari / 电脑 Edge 打开即可使用，支持 iPhone「添加到主屏幕」全屏离线缓存。

## 核心功能

1. **约翰福音全 21 章（878 节）+ 300+ 核心精练 ESV 经文**
   - 精选覆盖《约翰福音》第 1–21 章的经典段落与金句，支持逐词点读、长句自动分句、意群停顿（`|`）、辅元连读（`‿`）、重读/弱读节奏标注与隐藏英文背诵模式。
   - 其余经节通过 ESV 官方经文窗口与官方真人音频完整收录，并支持一键粘贴解锁本地逐词纠音。
2. **三引擎自适应发音纠正（专为中国大陆网络优化）**
   - **微软 Azure AI 专业音素级纠音（推荐，国内直连）**：在右上角「⚙ 引擎」填入 Azure Speech 免费层（F0，每月 5 小时永久免费）密钥与东亚/东南亚区域，精确到每个国际音标（IPA）打分，返回准确度、流利度、完整度与韵律语调。
   - **浏览器免费实时纠音（零密钥）**：在 iPhone Safari / Mac Safari / Windows Edge 中免配置直连可用，内置基于国际音标相似度的 Needleman-Wunsch 序列对齐算法，精准诊断中式常见错音（如 `th` 咬舌音、`l/r` 混淆、`v/w` 混淆、`word/world`、词尾吞音等）。
   - **纯本地高保真录音对比（离线兜底）**：基于 Web Audio API 录制 16kHz WAV，实时波形 + ESV 原声与自己录音 1:1 交替对比（含 0.75× 慢速听辨）。
3. **21 天打卡计划 · 圣经专有名词库 · 错词强化本 · 薄弱音素报告**
   - 专门整理《约翰福音》48 个高频圣经专有名词与易错词（如 *Nicodemus, Pharisees, Capernaum, Bethany, through, truth, shepherd, resurrection* 等），附音节拆解与单字闯关测试。

## 版权声明

> Scripture quotations are from The ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.

内置 ESV 经文精选严格控制在 Crossway 免授权引用指引范围之内（不超过 500 节且低于单卷书 50%）；其余经节采用 ESV 官方经文窗口在线展示，真人朗读音频来源为 [ESV.org](https://www.esv.org/)。中文参考经文采用简体和合本（神版）。
