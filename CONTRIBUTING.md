# Contributing / 贡献指南

**English** | [简体中文](#简体中文)

## English

Thanks for trying ZeroDay Camp. This is a playtest; small, well-scoped fixes are more useful than large rewrites.

### Before you start

- Read the [playtest guide](docs/PLAYTEST.en.md) and the [maintenance flow](docs/维护流程.md).
- Search existing issues before opening a new one.
- For security-sensitive reports, do not post real credentials or personal data; use placeholders.

### Issues

Use the templates:

- **Bug report** — command errors, judging issues, reset failures, terminal problems
- **Feature request** — missions, systems, story, DLC
- **Stuck / hint request** — a mission is too hard or hints are unclear

Maintenance flow: issue → triage → decision proposal → owner approval → batch changes → release. **No code changes before the owner approves a proposal.**

### Development

Requirements: Python 3, a local VirtualBox VM named <code>ZERODAY-target</code>, and a local <code>config/server.json</code> (not committed).

~~~powershell
python -X utf8 server/app.py
# open http://127.0.0.1:8766
~~~

Content lives in <code>content/packs/main/</code>. After editing missions or knowledge cards:

~~~powershell
python -X utf8 tools/build_content.py --check
~~~

### Pull requests

- One topic per PR; reference the issue it resolves.
- Keep commits small and messages descriptive.
- Run the content validator and, for judging/VM changes, test the affected mission end to end.
- Do not add real names, personal emails, local absolute paths, VM images, or secrets.
- The public repository is a curated export; internal design chat and decision records stay private.

## 简体中文

感谢试玩《零日训练营》。这是试玩版，小而明确的修复比大改更有用。

### 开始之前

- 先读[试玩说明](docs/试玩说明.md)和[维护流程](docs/维护流程.md)。
- 开 issue 前先搜一下有没有重复。
- 安全相关反馈不要贴真实凭据或个人信息，用占位符代替。

### Issue

使用模板：

- **报 Bug**：命令异常、判分不对、重置失败、终端问题
- **功能建议**：任务、系统、剧情、DLC
- **卡关求助**：某一关过不去，提示不清楚

维护流程：issue → triage → 决策提案 → 所有者拍板 → 批量修改 → 发版。**没有拍板的提案不动代码。**

### 开发

需要 Python 3、本地 VirtualBox 靶机 <code>ZERODAY-target</code>，以及本地 <code>config/server.json</code>（不进仓库）。

~~~powershell
python -X utf8 server/app.py
# 打开 http://127.0.0.1:8766
~~~

内容在 <code>content/packs/main/</code>。修改任务或知识卡后：

~~~powershell
python -X utf8 tools/build_content.py --check
~~~

### Pull Request

- 一个 PR 只做一件事，引用对应的 issue。
- 提交要小，信息要写清楚。
- 跑内容校验；涉及判分/靶机的修改要实测对应任务。
- 不要加入真实姓名、个人邮箱、本地绝对路径、VM 镜像或密钥。
- 公开仓是裁剪后的导出；内部设计对话和决策记录保留在私有仓。
