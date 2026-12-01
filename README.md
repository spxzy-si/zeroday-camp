# 零日训练营 · ZERODAY CAMP

**简体中文** | [English](README.en.md)

> **当前状态：v0.1-playtest 试玩版（2026-11-22）。主线可从序章打到结业。**
> 9 个任务 / 20 张知识卡 / 7 章；仓库不含虚拟机镜像，需要本机已有 `ZERODAY-target` 靶机。
> 发布说明见 [docs/RELEASE-v0.1-playtest.md](docs/RELEASE-v0.1-playtest.md)。

## 这是什么

一款**剧情驱动的白帽黑客训练营**：玩家扮演零号学员，在本地隔离环境里用真实命令、脚本和证据分析完成 K 派发的任务；每个任务确定性判分，每个知识点可回查教材原页。

靶机用本机已装的 VirtualBox 跑无头 Debian VM（快照重置 + SSH 真实终端），界面是浏览器里的任务面板 + 真实终端。

它与本机已有的知识库项目（E:\电子资源，18 本 AI/ML 教材的页级检索 + 引用核验）联动：
把"页级检索 + 引用门禁"变成游戏机制——**情报终端 + 证据链判分 + 内容生产流水线**。

## 试玩版快速开始

- 一页说明：[docs/试玩说明.pdf](docs/试玩说明.pdf)（给试玩者，可打印/转发）
- 英文一页说明：[docs/PLAYTEST.en.pdf](docs/PLAYTEST.en.pdf)
- 贡献指南：[CONTRIBUTING.md](CONTRIBUTING.md)
- 全流程录像：[docs/assets/full-playthrough.mp4](docs/assets/full-playthrough.mp4)（116 秒，1280×720）

### 三种运行方式

1. **VirtualBox（完整真实 VM）**：双击 [start.bat](start.bat)；需要本机已有靶机 `ZERODAY-target`（SSH 127.0.0.1:2222，用户 cadet）。
2. **Docker（无需 VirtualBox）**：安装 Docker Desktop，双击 [start-docker.bat](start-docker.bat)；首次会构建 Debian 靶机容器并映射 2222。
3. **演示模式（无 VM）**：打开页面，点终端右上角「演示模式」，可玩序章（模拟终端，非真实环境）。

浏览器：http://127.0.0.1:8766

### 试玩反馈

- 剧情建议：[Story feedback](https://github.com/spxzy-si/zeroday-camp/issues/new?template=story_feedback.md)
- 技术建议：[Technical feedback](https://github.com/spxzy-si/zeroday-camp/issues/new?template=tech_feedback.md)
- 完整反馈指南：[docs/反馈指南.md](docs/反馈指南.md)

### 语言

右上角 **EN / 中文** 切换；英文已覆盖界面、9 个任务与 20 张知识卡（试玩级翻译）。

## 先读哪个

| 文件 | 作用 |
|---|---|
| [docs/GDD.md](docs/GDD.md) | **主方案**（定位、剧情、章节、系统、联动、架构、MVP、风险、决策点） |
| [docs/剧情设定集.md](docs/剧情设定集.md) | **剧情设定集**（世界观、角色、三幕、章节节拍、叙事装置、台词规范） |
| [docs/剧本-序章与幽灵账户.md](docs/剧本-序章与幽灵账户.md) | **剧本样章**（序章 + 幽灵账户的完整文案、判分映射、分支） |
| [docs/AI接入设计.md](docs/AI接入设计.md) | **AI 接入设计**（opencode-go / deepseek-v4.1-flash 实测、架构、Guard、成本） |
| [docs/AI角色提示词.md](docs/AI角色提示词.md) | **AI 角色提示词**（K / 林岚 / 周叙 / 顾清，可直接用） |
| [docs/支线-被偷走的照片.md](docs/支线-被偷走的照片.md) | **支线剧情**（授权取证 + 合法阻断，3 个任务） |
| [docs/决策清单.md](docs/决策清单.md) | 8 个待你拍板的决策点（一页） |
| [docs/CONTENT-SCHEMA.md](docs/CONTENT-SCHEMA.md) | 内容包格式规范（任务/知识卡/评测器） |
| [docs/RELEASE-v0.1-playtest.md](docs/RELEASE-v0.1-playtest.md) | **试玩版发布说明**（内容、验证、前置、已知限制、反馈重点） |
| [docs/试玩说明.pdf](docs/试玩说明.pdf) | **一页试玩说明**（启动、操作、前 5 分钟、反馈问题） |
| [docs/design-chat.md](docs/design-chat.md) | 你提供的原始设计对话存档（未删改） |

## 目录

~~~
黑客游戏/
├─ docs/            设计文档 + 试玩版发布说明 + 截图/录像
├─ content/         9 个任务 / 20 张知识卡（内容包源文件）
├─ server/          本地 HTTP + WebSocket + SSH + 判分 + 靶机布置
├─ web/             浏览器前端（xterm.js 真实终端）
├─ tools/           构建、校验、录制、VM 辅助脚本
├─ prototype/       早期视觉 mockup（保留）
└─ start.bat        一键启动
~~~


## 界面预览（现在就能看）

浏览器界面 mockup 在 [prototype/mockup/index.html](prototype/mockup/index.html)：**双击打开**即可（纯静态、无需安装）。

- 自动演示：boot 动画 → K 对话 → ls/cat/chmod/读 flag 的完整流程
- 可交互：在终端里输入命令（ls -la / cat .backup/creds.txt / chmod 600 .backup/creds.txt / submit FLAG{...} / hint）
- 右侧「证据链」可以点「核验这条引用」，演示知识库联动判分
- 右上角「特效 ON/OFF」切换扫描线、粒子、辉光等效果
- 截图见 [prototype/mockup/screenshots/](prototype/mockup/screenshots/)

> 注意：这只是**视觉与交互 mockup**，终端命令是前端模拟的，数据是演示用的；真实版本会换成 VirtualBox 靶机 + SSH 真实终端。


## 真实靶机（已就绪）

VirtualBox 里已克隆并配置好游戏靶机 **ZERODAY-target**（Debian 13.6，主机名 camp-gw-01）：

~~~powershell
ssh -p 2222 cadet@127.0.0.1     # 密码 cadet123
ls -la
cat .backup/creds.txt            # Permission denied
chmod 600 .backup/creds.txt
cat .backup/creds.txt            # FLAG{gh0st_1n_th3_sh3ll}

python tools/vm_ctl.py reset     # 玩坏了就重置到 base-v1
~~~

详细见 [docs/M1-设计.md](docs/M1-设计.md)。

## 怎么推进

1. 你审阅 docs/GDD.md，回复 docs/决策清单.md 里的选项（可只回关键几项）。
2. 我出 M1 垂直切片的详细设计 + 样张任务（仍只写文档）。
3. 你认可样张后，才开始写代码与内容。

## 边界

- 只做授权靶场、防御与排查；不写真实攻击链、免杀、未授权渗透。
- 教材原文/OCR/索引不进入本目录的版本控制或发行物；仓库只放代码与原创内容。

## 本地服务（M1 骨架已可跑）

~~~powershell
cd <项目目录>
python -X utf8 server/app.py
# 浏览器打开 http://127.0.0.1:8766
~~~

已实现的接口：

| 接口 | 作用 |
|---|---|
| GET /api/health | VM 状态 + SSH 就绪 + 内容统计 |
| GET /api/content | 读取内容包（2 任务 / 6 知识卡） |
| GET /api/vm/status | 靶机状态 |
| POST /api/vm/start / reset | 启动 / 重置靶机 |
| WS /term | 真实 SSH 终端（paramiko PTY ↔ xterm.js） |

> 当前默认靶机：ZERODAY-target（SSH 127.0.0.1:2222，用户 cadet）。
> 干净 VM ZERODAY-camp-gw-01 因多次关机中断安装，暂作为后续任务；先用已装好的克隆靶机推进开发。

## 反馈与维护

- 公开试玩仓：https://github.com/spxzy-si/zeroday-camp
- 提 issue：https://github.com/spxzy-si/zeroday-camp/issues（报 Bug / 功能建议 / 卡关求助）
- 维护流程：[docs/维护流程.md](docs/维护流程.md)（issue → 决策提案 → 所有者拍板 → 批量修改 → 发版）

## 仓库

- GitHub（公开）：https://github.com/spxzy-si/zeroday-camp
- 每次改动提交并推送；vm/、config/server.json 不进仓库。

## 全流程演示

[full-playthrough.mp4](docs/assets/full-playthrough.mp4)（116 秒，1280×720，无声，从零到结业）。

## 一键启动（M1 已可玩）

双击 [start.bat](start.bat)，或手动：

~~~powershell
cd <项目目录>
python -X utf8 server/app.py
# 浏览器打开 http://127.0.0.1:8766
~~~

已验证流程（2026-11-22，9 个任务 / 7 章，从零到结业）：

- 序章「入职」：ls / cat README.first / whoami / submit → 120 XP
- 第一章「幽灵账户」：ls -la → find → stat → cat（Permission denied）→ cat notes.txt → answer 03:10 → chmod 600 → cat（FLAG）→ submit → 180 XP
- 第二章「谁在登录 / 噪声与信号」：grep → sort | uniq -c → answer → submit；+400 XP
- 第三章「坏掉的扫描器」：读 Python → 跑出空结果 → grep 定位 → re.match/re.search → sed 修复 → 验证；+220 XP
- 第四章「越界的下标」：读 C → gcc -Wall → 运行看到 marker=I → 定位 i<=8 → sed 修复 → 重新编译验证 marker=K；+220 XP
- 第五章「边界的二分」：读二分 → 运行返回 -1 → 定位 while low < high → sed 修复 → 返回 999；+220 XP
- 第六章「最小权限 / 零日」：收紧 BIND/DEBUG/密钥权限 → check.py OK；核对 Aurora 伪造引用 → 结业；+540 XP
- **从零到结业实测：1900 XP / 安全分析员 L4 / 9 个任务全通 / 结业弹窗出现**
- 全程真实 SSH 终端、目标自动打勾、通关后晋升「白帽学徒」
- 重置靶机：右上角按钮（启停 + 重新布置初始文件，不依赖快照）

> 当前靶机：ZERODAY-target（127.0.0.1:2222，cadet/cadet123）。
> 干净 VM 的自动安装仍待重做；不影响 M1。

## 终端快捷键

- Tab：补全命令 / 文件路径
- ↑ / ↓：翻命令历史
- Ctrl+Shift+C 或 Ctrl+C（有选中时）：复制选中
- Ctrl+V：粘贴；也可用终端右上角「复制 / 粘贴」按钮
- 右键：有选中文本时复制，没有选中时粘贴（传统终端习惯）
- 鼠标中键：粘贴（X11 习惯）
