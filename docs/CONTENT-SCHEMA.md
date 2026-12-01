# 内容包格式规范（Content Schema v1）

> 本文件是**内容作者**与**游戏引擎**之间的契约。改这个文件 = 改协议，必须同步升级 `schemaVersion`。
> 内容源文件放在 `content/packs/<packId>/` 下，构建脚本 `tools/build_content.py` 会把它们打包成
> `prototype/content.js`（`window.ZERODAY_CONTENT`），引擎只读这个打包产物。

## 目录结构

```
content/packs/main/
├─ manifest.json          # 包清单：章节、顺序、任务索引
├─ knowledge/*.json       # 知识卡（一个知识点一个文件）
└─ missions/*.json        # 任务（一个任务一个文件）
```

文件命名：知识卡 `k-<topic>.json`，任务 `m<章号>-<序号>.json`，全部 UTF-8、LF、无 BOM。

---

## 1. manifest.json

```json
{
  "schemaVersion": 1,
  "id": "main",
  "title": "零日训练营 · 主线",
  "version": "0.1.0",
  "locale": "zh-CN",
  "description": "一句话介绍",
  "chapters": [
    { "id": "ch0", "order": 0, "title": "序章 · 接触", "summary": "一句话", "missions": ["m0-1"] }
  ]
}
```

- `chapters[].missions` 的顺序 = 解锁顺序；第一个任务默认解锁。
- 章节 `id` 用 `ch0`…`ch6`，任务 `id` 用 `m<章>-<序>`。

---

## 2. 知识卡 knowledge/k-*.json

```json
{
  "id": "k-linux-perm",
  "title": "文件权限：rwx 与 chmod",
  "module": "linux",
  "difficulty": 1,
  "prereq": ["k-linux-fs"],
  "tags": ["linux", "permission"],
  "summary": "一句话说明这张卡解决什么问题",
  "body": "Markdown 正文，200–800 字。必须包含：是什么 → 为什么 → 怎么做 → 最容易错在哪。",
  "citations": [
    {
      "kind": "book",
      "title": "The Linux Command Line",
      "author": "William E. Shotts Jr.",
      "locator": "第 5 章 权限",
      "url": "https://linuxcommand.org/tlcl.php",
      "verified": false,
      "license": "official-free-online"
    },
    {
      "kind": "kb",
      "profile": "ai_books",
      "title": "机器学习（西瓜书）",
      "isbn": "9787302423287",
      "pageLabel": "45",
      "pdfPage": 45,
      "quote": "泛化误差可分解为偏差、方差与噪声之和",
      "verified": true
    }
  ],
  "misconceptions": ["把 777 当成“万能修复”"],
  "checkpoint": [
    { "q": "chmod 640 表示？", "options": ["所有者 rw-，组 r--，其他 ---", "所有者 rwx，组 r-x，其他 ---", "所有人只读"], "answer": 0, "explain": "6=rw-,4=r--,0=---" }
  ]
}
```

规则：

- **`kind: "kb"` 的引用必须真实可核验**：`isbn`、`pageLabel`/`pdfPage`、`quote`（≤50 字）必须来自
  `E:\电子资源` 的 `rag.ai_books`，并用 `python -X utf8 -m rag.ai_books.page ...` 读回整页确认原文存在。
  禁止凭记忆写 ISBN/页码。查不到就不写 `kind:"kb"`。
- `kind: "book"` 用于尚未入库的书（Linux/Python/C/安全书单）。必须给 `url`（官方免费版）或注明
  `"license": "user-owned"`，且 `verified` 固定为 `false`，正文里对应句子要标注“待入库核验”。
- `body` 里不要出现“根据某书第 X 页”这种精确引用，精确引用只放 `citations`，由 UI 单独展示。
- 每张卡 1–3 条 `misconceptions`，1–2 道 `checkpoint`。

---

## 3. 任务 missions/m*.json

```json
{
  "id": "m1-1",
  "chapter": "ch1",
  "order": 1,
  "title": "幽灵账户",
  "codename": "GHOST-01",
  "npc": "K",
  "brief": [
    "K：训练营网关被人动过手脚。",
    "K：去 /home/cadet 看看，别急着动手，先看清结构。"
  ],
  "objective": "找到隐藏目录里的凭据备份并读出来",
  "knowledge": ["k-linux-fs", "k-linux-hidden"],
  "setup": {
    "host": "camp-gw-01",
    "user": "cadet",
    "cwd": "/home/cadet",
    "motd": ["ZERODAY CAMP · 训练网关", "所有操作均在授权训练环境内。"],
    "fs": [
      { "path": "/home/cadet/notes.txt", "type": "file", "mode": "644", "owner": "cadet", "content": "..." },
      { "path": "/home/cadet/.backup", "type": "dir", "mode": "700", "owner": "cadet" },
      { "path": "/home/cadet/.backup/creds.txt", "type": "file", "mode": "600", "owner": "cadet", "content": "..." }
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "列出隐藏文件",
      "check": { "type": "output_match", "regex": "\.backup", "command": "ls" },
      "hint": ["ls 默认不显示以 . 开头的文件。", "用 ls -a 或 ls -la。", "输入：ls -la"]
    }
  ],
  "flag": "FLAG{gh0st_1n_th3_sh3ll}",
  "reward": { "xp": 120, "unlock": "m1-2" },
  "debrief": "复盘：隐藏文件不是“删除”，只是命名约定；真正的敏感文件还要看权限位。"
}
```

### 3.1 setup.fs 节点

| 字段 | 说明 |
|---|---|
| `path` | 绝对路径。父目录会自动创建，也可显式声明 `type:"dir"` 设权限 |
| `type` | `file` 或 `dir` |
| `mode` | 三位八进制字符串，默认文件 `644`、目录 `755` |
| `owner` | 默认 `cadet` |
| `content` | 文件内容（多行用 \n） |
| `mtime` | 可选，如 `"2026-11-02 03:14"` |

引擎会额外注入基础目录：`/bin`、`/etc`、`/var/log`（除非你在 fs 里覆盖）。

### 3.2 steps[].check 类型（**只能用这些**）

| type | 参数 | 通过条件 |
|---|---|---|
| `output_match` | `regex`，可选 `command` | 任意命令输出匹配正则（指定 command 则只看该命令的输出） |
| `file_read` | `path` | 玩家用 cat/head/tail/grep 读过该文件 |
| `file_state` | `path`，可选 `mode` | 文件存在且（若给 mode）权限位等于 mode |
| `file_exists` | `path` | 文件存在 |
| `file_content` | `path`，`regex` | 文件内容匹配正则 |
| `command_used` | `command`，可选 `args_regex` | 玩家执行过该命令（可再用参数正则过滤） |
| `answer` | `value` | 玩家执行 `answer <value>`，忽略大小写与首尾空格 |
| `choice` | `answerIndex`（0 起） | 玩家执行 `answer <数字>` 选中该项 |
| `evidence_report` | 无 | 玩家用 `report` 提交证据，且引擎核验通过（仅 evidence 任务） |

> 步骤按数组顺序展示；任何顺序完成都可以。全部步骤完成 + 提交正确 flag（若任务有 flag）才算通关。

### 3.3 flag 与提示

- `flag` 是可选字段。玩家用 `submit FLAG{...}` 提交，大小写敏感。
- `hint` 必须**正好 3 条**，按“方向提示 → 知识点提示 → 接近答案提示”递进；第 3 条允许直接给命令。
- 任务不设时间限制；提示使用次数只记录、不惩罚（原型阶段）。

### 3.4 evidence 任务（知识库联动）

```json
{
  "evidence": {
    "claim": "Aurora 的审计报告称：泛化误差可分解为偏差、方差与噪声，出处为《机器学习（西瓜书）》第 45 页。",
    "kbProfile": "ai_books",
    "queries": ["偏差 方差 分解"],
    "required": {
      "isbn": "9787302423287",
      "pageLabel": "45",
      "quote": "泛化误差可分解为偏差、方差与噪声"
    },
    "verdict": "ok",
    "mock": {
      "search": [ { "rank": 1, "title": "机器学习（西瓜书）", "isbn": "9787302423287", "pdf_page": 45, "page_label": "45", "chapter": "第2章 模型评估与选择", "citation": "《机器学习（西瓜书）》（ISBN 9787302423287）第 45 页 · 第2章 模型评估与选择", "snippet": "..." } ],
      "page": { "title": "机器学习（西瓜书）", "isbn": "9787302423287", "page_label": "45", "pdf_page": 45, "chapter": "第2章 模型评估与选择", "text": "整页文本..." }
    }
  }
}
```

- `verdict: "ok"` = 该引用**真实**，玩家应判定为“可采信”；`"fail"` = 报告中的页码/引文是**伪造**的，玩家应判定为“不可采信”。
- 玩家命令：`intel search <query>`、`intel page <isbn|书名> <label|pdf:页>`、`report <带引用的结论>`。
- `report` 的引用格式必须能解析出 ISBN/书名、页码、引文（引号内），例如：
  `report 采信：《机器学习（西瓜书）》（ISBN 9787302423287）第 45 页 “泛化误差可分解为偏差、方差与噪声”`
- `mock` 是离线兜底数据；在线时引擎会走本地 KB 桥。`mock` 必须与真实 KB 返回一致（作者要用 CLI 跑一遍再抄）。

---

## 4. 文案规范

- 上级 **K**：短句、冷静、不解释废话；每次任务 2–5 句 brief；不用感叹号堆情绪。
- 剧情设定：全部虚构；组织名、公司名、IP、域名一律虚构；不出现真实目标。
- 安全边界：只做授权训练环境、防御与排查；不写真实攻击利用链、免杀、未授权渗透步骤。
- 技术内容必须正确：拿不准的概念宁可不写，不要编。涉及版本差异的（如 `ss` vs `netstat`）要注明。
- 中文标点，术语首次出现给英文（如 管道 pipe）。

---

## 5. 构建与校验

```powershell
python tools/build_content.py            # 校验 + 打包成 prototype/content.js
python tools/build_content.py --check    # 只校验不写文件
```

校验项：JSON 可解析、id 唯一、manifest 引用的任务/知识卡存在、check.type 在白名单内、
hint 恰好 3 条、fs 路径以 / 开头、flag 格式、kb 引用带 isbn+page+quote。
