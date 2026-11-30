# QuackBoom 工作区通用规则

本文件为 `e:\QuackBoom` 工作区常驻生效的通用规则（兼容 Antigravity、Codex、Claude 等所有 Agent）。项目完整架构、历史设计决策与美术/UI 规范另见 `CLAUDE.md` 与 `docs/DESIGN.md`。

## 1. 默认自动部署规则（最高优先级）

- **默认动作**：在本工作区完成任何代码、资源、文案或配置修改后，**默认必须将最新改动部署到用户的自有服务器**（同时保持 GitHub `main` 与 Pages 同步）。
- **唯一例外**：仅当用户在当次指令中**明确要求不要部署**（例如「不要部署」「先不发服务器」「仅本地修改」）时，才跳过部署。
- **标准部署流程**：
  1. **字库检查**：若本次改动新增了玩家界面中文字符，先执行 `npm run font`。
  2. **本地完整校验**：执行 `npm run check`（`tsc --noEmit` + `vitest run` + `vite build`），必要时执行 `npm run wx` 验证微信小游戏包；全部 0 报错后再进入提交与部署。
  3. **提交并推送 `main`**：只暂存并提交本次改动相关的文件（严禁使用 `git stash`、`git checkout --`、`git restore`、`git reset --hard`），推送到 `origin main`（同步触发 `.github/workflows/pages.yml` 部署至 `https://rare1fy.github.io/QuackBoom/`）。
  4. **远程热更新自有服务器**：通过 SSH 登录腾讯云轻量服务器（`148.70.225.143`），执行：
     ```bash
     bash /opt/quackboom/tools/deploy-ubuntu.sh
     ```
     脚本会自动从 `origin/main` 拉取最新代码、构建单文件前端与 Node 权威联机服、重启 `quackboom.service` 并校验 `http://127.0.0.1:8787/healthz`。
  5. **线上验证**：确认服务重启成功且 `http://148.70.225.143:8787/healthz` 返回正常后，在回复中向用户汇报部署结果。
  6. **受阻处理**：若存在无权限/无免密 SSH、推送冲突或工作区含无关未提交改动等阻碍，不得静默跳过，需如实告知用户卡点与已完成步骤。

## 2. 通用协作红线

- 全程使用中文沟通。
- 严格遵守 `CLAUDE.md` 中的美术、UI、性能（`≤ 150` Draw Calls）与 Git 规范；每轮用户反馈结论同步记录到 `CLAUDE.md` 第四节与 `docs/DESIGN.md`。
