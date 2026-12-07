# IHBB Simulator Web

A fast, browser-based IHBB practice app for running tossup drills, buzzing in, tracking mistakes, and reviewing progress.

## Live App (Vercel)
👉 **Vercel URL:** `https://your-vercel-deployment-url.vercel.app`

> Replace the URL above with your real Vercel deployment link.

## What This Project Is
IHBB Simulator Web is designed to feel like real competition practice while staying lightweight and easy to use in a browser. It supports solo prep, targeted review, and repeat practice on weak areas.

## Core Features
- **Game-like practice flow** with read-aloud style prompts, buzz timing, and timed answering.
- **Smart filtering** by Region, Era, and Source so you can train specific categories.
- **Instant grading** with local matching and optional DeepSeek-assisted evaluation.
- **Review system** with session history and a wrong-answer/SRS workflow.
- **Library tools** to import/export and manage question sets.
- **Question pipeline support** for converting raw source text into app-ready `questions.json`.

## Why Use It
- Practice in a realistic IHBB rhythm.
- Turn mistakes into repeatable drills.
- Keep everything in one place: practice, review, and question management.

## Tech Snapshot (Short)
- Frontend: `index.html`, `app.js`, `styles.css`
- Backend/runtime: `server.py`
- Data prep: `build_db.py`
- Instructions: `GEMINI.md` (Project-specific mandates)

After updating `questions.json`, run `python scripts/build_startup_bank.py` and commit the refreshed `questions-start.json`. Its version identifies which full question bank the browser should cache.

## Minimal Local Run (Optional)
This repo is primarily intended to be used via the Vercel deployment, but you can also run it locally:

```bash
python -m pip install -r requirements.txt
python server.py
```

Then open `http://127.0.0.1:5057`.

---

# IHBB 模拟器网页版

一个面向 IHBB 训练的网页应用：可进行读题抢答、错题复盘、分项练习与题库管理。

## 在线体验（Vercel）
👉 **Vercel 链接：** `https://your-vercel-deployment-url.vercel.app`

> 请将上方链接替换为你实际部署的 Vercel 地址。

## 项目定位
这个项目强调“直接开始训练”，尽量还原比赛练习节奏，同时把练习、复盘和题库管理放在同一个界面里。

## 主要功能
- **接近实战的练习流程**：读题 + 抢答 + 限时作答。
- **多维筛选**：按 Region / Era / Source 定向训练。
- **即时判分**：本地判分，并支持可选 DeepSeek 辅助判分。
- **复盘系统**：历史记录与错题 SRS。
- **题库管理**：支持导入/导出与题集管理。
- **数据构建能力**：可将原始文本处理为 `questions.json`。

更新 `questions.json` 后，请运行 `python scripts/build_startup_bank.py` 并提交更新后的 `questions-start.json`。浏览器使用其中的版本号更新题库缓存。

## 极简本地运行（可选）
如果你想在本地运行：

```bash
python -m pip install -r requirements.txt
python server.py
```

访问 `http://127.0.0.1:5057`。
