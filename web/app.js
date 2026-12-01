/* 零日训练营 · 正式前端（M1）
 * 真实 SSH 终端（xterm.js + WebSocket）+ 内容包 + 确定性判分
 */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  var SAVE_KEY = "zeroday.web.v1";
  var RANKS = [
    { xp: 0, name: "见习学员", en: "Trainee", lv: "L1" },
    { xp: 300, name: "白帽学徒", en: "White-hat Apprentice", lv: "L2" },
    { xp: 800, name: "初级分析员", en: "Junior Analyst", lv: "L3" },
    { xp: 1500, name: "安全分析员", en: "Security Analyst", lv: "L4" },
    { xp: 2600, name: "白帽工程师", en: "White-hat Engineer", lv: "L5" },
    { xp: 4000, name: "守护者", en: "Guardian", lv: "L6" }
  ];

  var state = {
    content: null,
    current: null,
    xp: 0,
    completed: {},
    unlocked: [],
    hints: {},
    history: [],
    output: "",
    term: null,
    fit: null,
    ws: null,
    connected: false,
    evaluating: false,
    lineBuf: "",
    fileCache: {},
    reconnectAttempts: 0,
    historyIndex: 0,
    demo: false,
    lang: (localStorage.getItem("zeroday.lang") || "zh")
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function escapeReg(s) {
    var src = String(s), out = "";
    var special = "\\^$.*+?()[]{}|";
    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i);
      if (special.indexOf(ch) >= 0) out += "\\";
      out += ch;
    }
    return out;
  }
  function stripAnsi(s) {
    return String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\x1b\][^\x07]*\x07/g, "");
  }
  function toast(msg, ok) {
    var el = $("#toast");
    el.textContent = msg;
    el.style.borderColor = ok === false ? "rgba(248,113,113,.5)" : "rgba(74,222,128,.4)";
    el.style.color = ok === false ? "#f87171" : "#4ade80";
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        xp: state.xp, completed: state.completed, unlocked: state.unlocked,
        current: state.current, hints: state.hints
      }));
    } catch (e) {}
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      state.xp = s.xp || 0;
      state.completed = s.completed || {};
      state.unlocked = s.unlocked || [];
      state.current = s.current || null;
      state.hints = s.hints || {};
    } catch (e) {}
  }


  var I18N = {
    zh: {
      missions: "任务", objectives: "当前目标", brief: "任务简报", knowledge: "知识卡",
      hint: "提示", briefBtn: "简报", reset: "重置靶机", help: "帮助",
      done: "已完成", active: "进行中", available: "可进入", locked: "锁定",
      objective: "目标", cards: "张", misconception: "易错",
      allDone: "所有目标都完成了，提交 flag 试试",
      lockedToast: "任务未解锁：先完成当前任务",
      demoOnly: "演示模式只包含序章；连接真实靶机后继续",
      hintFallback: "先看清目标，再动手。",
      bannerTarget: "目标：", bannerHint: "（左侧看目标，卡住了点提示）",
      rank: "段位", card: "张", missionComplete: "任务完成：", complete: "任务完成", debrief: "复盘", unlocked: "已解锁", retrain: "（复训）", submitFlag: "提交 flag", gradTitle: "结业评估", gradDone: "训练营结业", gradMissions: "任务完成", gradXp: "总经验", gradRank: "段位", gradNext: "下一步：DLC（红队靶场 / AI 安全 / 逆向入门）或继续复习错题。", gradClose: "关闭", sshFail: "靶机未启动，可点「演示模式」体验序章。",
      brandTitle: "零日训练营", brandSub: "ZERODAY CAMP · 白帽训练环境",
      loading: "载入中…", close: "关闭", vmBadge: "真实靶机 · VirtualBox",
      statusVm: "靶机 camp-gw-01", statusUser: "用户 cadet", statusCwd: "目录 ~",
      statusMode: "模式 真实 VM · 隔离 · 快照重置"
    },
    en: {
      missions: "Missions", objectives: "Objective", brief: "Briefing", knowledge: "Knowledge",
      hint: "Hint", briefBtn: "Brief", reset: "Reset VM", help: "Help",
      done: "done", active: "active", available: "available", locked: "locked",
      objective: "Objective", cards: "cards", misconception: "Common mistake",
      allDone: "All objectives are complete — submit the flag",
      lockedToast: "Mission locked: finish the current mission first",
      demoOnly: "Demo mode only covers the prologue; connect a real VM to continue",
      hintFallback: "Read the objective first, then act.",
      bannerTarget: "Objective: ", bannerHint: " (check the objectives on the left; use Hint if stuck)",
      rank: "Rank", card: "card", missionComplete: "Mission complete: ", complete: "Mission complete", debrief: "Debrief", unlocked: "Unlocked", retrain: "(replay)", submitFlag: "Submit flag", gradTitle: "Graduation", gradDone: "Training complete", gradMissions: "Missions", gradXp: "Total XP", gradRank: "Rank", gradNext: "Next: DLC (red-team lab / AI security / reverse engineering) or review your mistakes.", gradClose: "Close", sshFail: "VM is offline. Click Demo mode to try the prologue.",
      brandTitle: "ZeroDay Camp", brandSub: "ZERODAY CAMP · White-hat training",
      loading: "Loading…", close: "Close", vmBadge: "Real VM · VirtualBox",
      statusVm: "VM camp-gw-01", statusUser: "User cadet", statusCwd: "CWD ~",
      statusMode: "Mode real VM · isolated · snapshot reset"
    }
  };
  function t(key) { return (I18N[state.lang] && I18N[state.lang][key]) || I18N.zh[key] || key; }
  function locale() { return (state.content && state.content.locales && state.content.locales[state.lang]) || null; }
  function localizeMission(base) {
    var loc = locale();
    if (state.lang === "zh" || !loc || !loc.missions || !loc.missions[base.id]) return base;
    var lm = loc.missions[base.id];
    var out = Object.assign({}, base);
    out.title = lm.title || base.title;
    out.brief = lm.brief || base.brief;
    out.objective = lm.objective || base.objective;
    out.debrief = lm.debrief || base.debrief;
    out.steps = (base.steps || []).map(function (s) {
      var ls = lm.steps && lm.steps[s.id];
      return ls ? Object.assign({}, s, { title: ls.title || s.title, hint: ls.hint || s.hint }) : s;
    });
    return out;
  }
  function localizeCard(base) {
    var loc = locale();
    if (state.lang === "zh" || !loc || !loc.knowledge || !loc.knowledge[base.id]) return base;
    var lc = loc.knowledge[base.id];
    var out = Object.assign({}, base);
    out.title = lc.title || base.title;
    out.summary = lc.summary || base.summary;
    out.body = lc.body || base.body;
    out.misconceptions = lc.misconceptions || base.misconceptions;
    out.checkpoint = lc.checkpoint || base.checkpoint;
    out.citations = (base.citations || []).map(function (c, i) {
      var l = (lc.citations || [])[i];
      return l ? Object.assign({}, c, { title: l.title || c.title, locator: l.locator || c.locator }) : c;
    });
    return out;
  }
  function chapterTitle(ch) {
    var loc = locale();
    return loc && loc.manifest && loc.manifest.chapters && loc.manifest.chapters[ch.id] && loc.manifest.chapters[ch.id].title || ch.title;
  }
  function applyLang() {
    document.documentElement.lang = state.lang === "en" ? "en" : "zh-CN";
    document.querySelectorAll("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    var lb = document.getElementById("btn-lang");
    if (lb) lb.textContent = state.lang === "en" ? "中文" : "EN";
    var hn = document.getElementById("hint-n");
    var hb = document.getElementById("btn-hint");
    if (hb && hn) hb.innerHTML = t("hint") + ' <span id="hint-n">' + hn.textContent + "</span>";
    if (state.content) renderAll();
  }
  function toggleLang() {
    state.lang = state.lang === "en" ? "zh" : "en";
    localStorage.setItem("zeroday.lang", state.lang);
    applyLang();
  }

  function order() {
    var out = [];
    (state.content.manifest.chapters || []).forEach(function (ch) {
      (ch.missions || []).forEach(function (id) { out.push(id); });
    });
    return out;
  }
  function mission(id) { var m = state.content.missions[id]; return m ? localizeMission(m) : null; }
  function nextOf(id) {
    var o = order(), i = o.indexOf(id);
    return (i >= 0 && i + 1 < o.length) ? o[i + 1] : null;
  }
  function isUnlocked(id) {
    return state.unlocked.indexOf(id) >= 0 || !!state.completed[id];
  }

  function initTerminal() {
    state.term = new Terminal({
      fontFamily: '"Cascadia Code", Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.2,
      cursorBlink: true,
      convertEol: false,
      scrollback: 2000,
      theme: {
        background: "#050809", foreground: "#c9d8d4", cursor: "#4ade80",
        selectionBackground: "#1b3b2e", black: "#050809", brightBlack: "#556763",
        green: "#4ade80", brightGreen: "#86efac", cyan: "#38bdf8", yellow: "#fbbf24",
        red: "#f87171", brightRed: "#fca5a5", magenta: "#a78bfa", white: "#c9d8d4"
      }
    });
    state.fit = new FitAddon.FitAddon();
    state.term.loadAddon(state.fit);
    state.term.open($("#term"));
    try { state.fit.fit(); } catch (e) {}
    state.term.onData(onTermData);
    state.term.onResize(function (size) {
      if (state.ws && state.ws.readyState === 1) {
        state.ws.send(JSON.stringify({ type: "resize", cols: size.cols, rows: size.rows }));
      }
    });
    window.addEventListener("resize", function () { try { state.fit.fit(); } catch (e) {} });
    state.term.element.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      var sel = state.term.getSelection();
      if (sel) { copyText(sel); toast("已复制选中"); }
      else pasteFromClipboard();
    }, true);
    state.term.element.addEventListener("auxclick", function (e) {
      if (e.button === 1) { e.preventDefault(); pasteFromClipboard(); }
    }, true);
    state.term.attachCustomKeyEventHandler(function (e) {
      if (e.type !== "keydown") return true;
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === "c" && state.term.hasSelection()) {
        copyText(state.term.getSelection());
        return false;
      }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "c") {
        var sel = state.term.getSelection();
        if (sel) { try { navigator.clipboard.writeText(sel); } catch (err) {} return false; }
      }
      return true;
    });
  }

  function setTermStatus(cls, text) {
    var el = $("#term-status");
    el.className = "term-status " + cls;
    el.textContent = text;
  }

  function connectTerminal() {
    if (state.demo) return;
    if (state.ws) {
      try { state.ws.onclose = null; state.ws.onerror = null; state.ws.close(); } catch (e) {}
    }
    var url = "ws://" + location.hostname + ":8767/term";
    var ws = new WebSocket(url);
    state.ws = ws;
    ws.onopen = function () { state.reconnectAttempts = 0; setTermStatus("wait", "已连接，等待 SSH…"); };
    ws.onmessage = function (ev) {
      try {
      var data = ev.data;
      if (typeof data === "string" && data.charAt(0) === "{") {
        var ctrl = null;
        try { ctrl = JSON.parse(data); } catch (e) {}
        if (ctrl && ctrl.type === "ready") {
          state.connected = true;
          setTermStatus("on", state.lang === "en" ? "SSH connected" : "SSH 已连接");
          var badge = document.querySelector(".term-badge");
          if (badge) badge.textContent = state.lang === "en" ? "Real VM · VirtualBox" : "真实靶机 · VirtualBox";
          try { ws.send("stty -echo 2>/dev/null\n"); } catch (e) {}
          return;
        }
        if (ctrl && ctrl.type === "error") {
          if (state.demo) return;
          setTermStatus("off", state.lang === "en" ? "VM offline" : "靶机未启动");
          state.term.writeln("\r\n" + t("sshFail"));
          return;
        }
      }
      var text = (typeof data === "string") ? data : new TextDecoder().decode(data);
      state.output += stripAnsi(text);
      if (state.output.length > 60000) state.output = state.output.slice(-48000);
      state.term.write(text);
      } catch (e) { state.wsMsgErr = String(e); }
    };
    ws.onclose = function (e) { state.connected = false; state.wsClose = { code: e.code, reason: e.reason, wasClean: e.wasClean }; setTermStatus("off", state.lang === "en" ? "VM offline · demo available" : "靶机未启动 · 可演示"); if (state.reconnectAttempts < 8) { state.reconnectAttempts++; setTimeout(connectTerminal, 2000); } };
    ws.onerror = function (e) { state.wsError = String(e && e.message || e); setTermStatus("off", "连接错误"); };
  }

  function sendRaw(text) {
    if (state.ws && state.ws.readyState === 1) state.ws.send(text);
  }
  function isGameCommand(cmd) {
    return /^(answer|submit|hint)\b/i.test(cmd);
  }
  function handleGameCommand(cmd) {
    var m = cmd.match(/^(\w+)\s*([\s\S]*)$/);
    var name = (m ? m[1] : cmd).toLowerCase();
    var arg = m ? m[2].trim() : "";
    var en = state.lang === "en";
    if (name === "answer") state.term.writeln((en ? "[system] Answer recorded: " : "[系统] 已记录回答：") + arg);
    else if (name === "submit") state.term.writeln((en ? "[system] Submitted: " : "[系统] 已提交：") + arg);
    else if (name === "hint") { showHint(); state.term.writeln(en ? "[system] Hint shown on the left." : "[系统] 提示已显示在左侧面板。"); }
  }
  var KNOWN_COMMANDS = ["ls", "cd", "pwd", "cat", "head", "tail", "grep", "find", "chmod", "stat",
    "python3", "gcc", "sed", "nano", "whoami", "id", "env", "history", "ps", "man", "help", "clear",
    "submit", "answer", "hint", "./tools/memdump", "tools/logscan.py", "tools/bsearch.py"];

  function clearLineEcho() {
    for (var i = 0; i < state.lineBuf.length; i++) state.term.write("\b \b");
    state.lineBuf = "";
  }
  function setLine(text) {
    clearLineEcho();
    state.lineBuf = text;
    state.term.write(text);
  }
  function historyPrev() {
    if (!state.history.length) return;
    if (state.historyIndex < 0) state.historyIndex = state.history.length;
    if (state.historyIndex > 0) state.historyIndex--;
    setLine(state.history[state.historyIndex] || "");
  }
  function historyNext() {
    if (!state.history.length) return;
    if (state.historyIndex < state.history.length - 1) {
      state.historyIndex++;
      setLine(state.history[state.historyIndex] || "");
    } else {
      state.historyIndex = state.history.length;
      setLine("");
    }
  }
  function commonPrefix(arr) {
    if (!arr.length) return "";
    var p = arr[0];
    for (var i = 1; i < arr.length; i++) {
      while (p && arr[i].indexOf(p) !== 0) p = p.slice(0, -1);
    }
    return p;
  }
  async function handleTab() {
    var line = state.lineBuf;
    var m = line.match(/^(.*\s)(\S*)$/);
    if (!m) {
      var cands = KNOWN_COMMANDS.filter(function (c) { return c.indexOf(line) === 0; });
      if (cands.length === 1) { setLine(cands[0] + " "); return; }
      if (cands.length > 1) {
        state.term.write("\r\n" + cands.join("  ") + "\r\n");
        var cp = commonPrefix(cands);
        if (cp.length > line.length) setLine(cp);
      }
      return;
    }
    var head = m[1], partial = m[2];
    try {
      var r = await fetch("/api/complete?prefix=" + encodeURIComponent(partial));
      var j = await r.json();
      var items = (j.items || []).filter(Boolean);
      if (!items.length) return;
      if (items.length === 1) {
        var item = items[0];
        setLine(head + item);
        if (item.charAt(item.length - 1) !== "/") state.term.write(" ");
        return;
      }
      state.term.write("\r\n" + items.join("  ") + "\r\n");
      var cp2 = commonPrefix(items);
      if (cp2.length > partial.length) setLine(head + cp2);
    } catch (e) {}
  }
  function copyText(text) {
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(fallback);
    } else fallback();
  }

  function pasteFromClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      toast("浏览器未授权剪贴板，请用 Ctrl+V 或右上角「粘贴」", false);
      return;
    }
    navigator.clipboard.readText().then(function (t) {
      if (t) insertText(t);
    }).catch(function () {
      toast("浏览器未授权剪贴板，请用 Ctrl+V 或右上角「粘贴」", false);
    });
  }

  function demoPrompt() {
    state.term.write("\r\ncadet@camp-gw-01:~$ ");
  }
  function demoOut(text) {
    state.output += text + "\n";
    if (state.output.length > 60000) state.output = state.output.slice(-48000);
    state.term.write(text.replace(/\n/g, "\r\n"));
  }
  function startDemo() {
    state.demo = true;
    state.reconnectAttempts = 8;
    if (state.ws) {
      try {
        state.ws.onopen = null;
        state.ws.onmessage = null;
        state.ws.onerror = null;
        state.ws.onclose = null;
        state.ws.close();
      } catch (e) {}
      state.ws = null;
    }
    state.connected = true;
    state.output = "";
    state.history = [];
    state.lineBuf = "";
    $("#btn-demo").style.display = "none";
    setTermStatus("on", state.lang === "en" ? "Demo mode · simulated" : "演示模式 · 非真实终端");
    var badge = document.querySelector(".term-badge");
    if (badge) badge.textContent = state.lang === "en" ? "Demo · simulated" : "演示 · 模拟终端";
    state.term.reset();
    if (state.lang === "en") {
      state.term.writeln("ZeroDay Camp · Demo mode");
      state.term.writeln("This is a simulated terminal in your browser; it does not connect to a real VM.");
      state.term.writeln("Try the prologue: ls / cat README.first / whoami / submit flag");
    } else {
      state.term.writeln("ZeroDay Camp · 演示模式");
      state.term.writeln("这是浏览器内的模拟终端，不会连接真实靶机。");
      state.term.writeln("可体验序章：ls / cat README.first / whoami / submit flag");
    }
    if (state.current !== "m0-1") { state.current = "m0-1"; renderAll(); }
    demoPrompt();
  }
  function demoCommand(cmd) {
    var c = cmd.trim();
    if (!c) { demoPrompt(); return; }
    if (c === "ls") {
      demoOut("README.first  notes.txt  logs  tools  web  reports");
    } else if (c === "ls -la") {
      demoOut("total 32\ndrwxr-xr-x 6 cadet cadet 4096 .\ndrwxr-xr-x 3 root  root  4096 ..\ndrwx------ 2 cadet cadet 4096 .backup\n-rw-r--r-- 1 cadet cadet  341 README.first\n-rw-r--r-- 1 cadet cadet  212 notes.txt\ndrwxr-xr-x 2 cadet cadet 4096 logs\ndrwxr-xr-x 2 cadet cadet 4096 tools\ndrwxr-xr-x 2 cadet cadet 4096 web\ndrwxr-xr-x 2 cadet cadet 4096 reports");
    } else if (c === "pwd") {
      demoOut("/home/cadet");
    } else if (c === "whoami") {
      demoOut("cadet");
    } else if (c === "cat README.first") {
      if (state.lang === "en") {
        demoOut("ZeroDay Camp · training gateway camp-gw-01\n================================\nAll activity stays inside the authorized training environment.\n\nNotes:\n1. Everything on this machine can be reset.\n2. If unsure, try man or help first.\n3. Submit the flag when done: FLAG{w3lc0me_c4det_0}\n\n-- K");
      } else {
        demoOut("零日训练营 · 训练网关 camp-gw-01\n================================\n所有操作均在授权训练环境内。\n\n训练须知：\n1. 你在这台机器上做的一切都可以被重置。\n2. 遇到不确定的命令，先 man 或 help。\n3. 完成任务后提交 flag：FLAG{w3lc0me_c4det_0}\n\n—— K");
      }
    } else if (c === "cat notes.txt") {
      demoOut(state.lang === "en" ? "11/01 22:07  Routine gateway check; nothing unusual.\n11/02 03:10  .backup directory created, mode 700, owner cadet.\n11/02 03:12  Likely a former trainee's credential backup; mode changed to 000." : "11/01 22:07  网关例行巡检，未发现异常。\n11/02 03:10  发现 .backup 目录被创建，权限 700，所有者 cadet。\n11/02 03:12  疑似前学员留下的凭据备份，文件权限被改成 000。");
    } else if (c === "clear") {
      state.term.clear();
    } else if (c === "help") {
      demoOut(state.lang === "en" ? "Demo commands: ls / ls -la / pwd / whoami / cat README.first / cat notes.txt / clear / submit FLAG{...}" : "演示模式可用：ls / ls -la / pwd / whoami / cat README.first / cat notes.txt / clear / submit FLAG{...}");
    } else {
      demoOut("bash: " + c.split(/\s+/)[0] + ": command not found");
    }
    demoPrompt();
  }

  function insertText(text) {
    var clean = String(text).replace(/\x1b\[20[01]~/g, "");
    for (var i = 0; i < clean.length; i++) {
      var ch = clean.charAt(i);
      if (ch === "\r" || ch === "\n") {
        var cmd = state.lineBuf.trim();
        state.term.write("\r\n");
        state.lineBuf = "";
        state.historyIndex = state.history.length;
        if (cmd) {
          state.history.push(cmd);
          if (state.history.length > 200) state.history.shift();
          state.historyIndex = state.history.length;
          if (isGameCommand(cmd)) handleGameCommand(cmd);
          else if (state.demo) demoCommand(cmd);
          else sendRaw(cmd + "\r");
          setTimeout(evaluate, 250);
          setTimeout(evaluate, 1200);
        } else if (state.demo) {
          demoPrompt();
        } else {
          sendRaw("\r");
        }
      } else if (ch === "\t") {
        handleTab();
      } else if (ch === "\x7f") {
        if (state.lineBuf.length) {
          state.lineBuf = state.lineBuf.slice(0, -1);
          state.term.write("\b \b");
        }
      } else if (ch === "\x03") {
        state.lineBuf = "";
        state.term.write("^C\r\n");
        if (state.demo) demoPrompt();
        else sendRaw("\x03");
      } else if (ch >= " ") {
        state.lineBuf += ch;
        state.term.write(ch);
      }
    }
  }
  function onTermData(data) {
    var s = String(data);
    if (s === "\x1b[A") { historyPrev(); return; }
    if (s === "\x1b[B") { historyNext(); return; }
    var clean = s.replace(/\x1b\[[0-9;]*[A-Za-z~]/g, "");
    insertText(clean);
  }

  function histMatch(cmd, argsRegex) {
    for (var i = 0; i < state.history.length; i++) {
      var h = state.history[i];
      if (!new RegExp("^" + escapeReg(cmd) + "(\\s|$)", "i").test(h)) continue;
      if (!argsRegex) return true;
      try { if (new RegExp(argsRegex, "i").test(h)) return true; } catch (e) {}
    }
    return false;
  }
  function readMatch(path) {
    var base = path.split("/").pop();
    for (var i = 0; i < state.history.length; i++) {
      var h = state.history[i];
      if (!/^(cat|head|tail|grep|less|more|vim|nano)\b/.test(h)) continue;
      if (h.indexOf(path) >= 0 || (base && h.indexOf(base) >= 0)) return true;
    }
    return false;
  }
  async function fileState(path, mode) {
    var key = path + "|" + (mode || "");
    if (state.fileCache[key] !== undefined) return state.fileCache[key];
    try {
      var r = await fetch("/api/check/file_state?path=" + encodeURIComponent(path) + "&mode=" + encodeURIComponent(mode || ""));
      var j = await r.json();
      var ok = !!(j.ok && j.match);
      if (ok) state.fileCache[key] = true;
      return ok;
    } catch (e) { return false; }
  }

  async function checkStep(step) {
    var c = step.check || {};
    if (c.type === "command_used") return histMatch(c.command, c.args_regex);
    if (c.type === "output_match") {
      try { return new RegExp(c.regex, "m").test(state.output); } catch (e) { return false; }
    }
    if (c.type === "file_read") return readMatch(c.path);
    if (c.type === "answer") {
      for (var i = 0; i < state.history.length; i++) {
        var m = state.history[i].match(/^answer\s+(.+)$/i);
        if (m && m[1].trim().toLowerCase() === String(c.value).toLowerCase()) return true;
      }
      return false;
    }
    if (c.type === "choice") {
      for (var j = 0; j < state.history.length; j++) {
        var mm = state.history[j].match(/^answer\s+(\d+)$/i);
        if (mm && parseInt(mm[1], 10) === c.answerIndex) return true;
      }
      return false;
    }
    if (c.type === "file_state") return await fileState(c.path, c.mode);
    if (c.type === "file_content") {
      try {
        var fr = await fetch("/api/check/file_content?path=" + encodeURIComponent(c.path));
        var fj = await fr.json();
        return !!(fj.ok && new RegExp(c.regex, "m").test(fj.content || ""));
      } catch (e) { return false; }
    }
    if (c.type === "flag") return histMatch("submit", escapeReg(c.value));
    return false;
  }

  async function evaluate() {
    if (state.evaluating || !state.current) return;
    var m = mission(state.current);
    if (!m) return;
    state.evaluating = true;
    try {
      var rec = state.completed[state.current];
      if (!rec) { rec = { steps: [], xp: 0 }; state.completed[state.current] = rec; }
      for (var i = 0; i < m.steps.length; i++) {
        var s = m.steps[i];
        if (rec.steps.indexOf(s.id) >= 0) continue;
        if (await checkStep(s)) {
          rec.steps.push(s.id);
          toast("✓ " + s.title);
          renderObjectives();
          save();
        }
      }
      var allSteps = m.steps.every(function (s) { return rec.steps.indexOf(s.id) >= 0; });
      if (allSteps && !rec.done) {
        if (m.flag && !histMatch("submit", escapeReg(m.flag))) {
          return;
        }
        completeMission(m, rec);
      }
    } finally {
      state.evaluating = false;
    }
  }

  function allDone() {
    return order().every(function (id) {
      return state.completed[id] && state.completed[id].done;
    });
  }

  function showGraduation() {
    var r = RANKS[0];
    for (var i = 0; i < RANKS.length; i++) { if (state.xp >= RANKS[i].xp) r = RANKS[i]; }
    var total = order().length;
    var en = state.lang === "en";
    var rn = en ? (r.en || r.name) : r.name;
    $("#modal-title").textContent = t("gradTitle");
    $("#modal-body").innerHTML =
      '<h4>' + t("gradDone") + '</h4>' +
      '<p>' + t("gradMissions") + ': ' + total + ' / ' + total + '  ·  ' + t("gradXp") + ': ' + state.xp + ' XP  ·  ' + t("gradRank") + ': ' + rn + ' (' + r.lv + ')</p>' +
      '<p>' + (en ? "K: You went from a training gateway to an evidence chain that holds up. Technology is only a tool; judgment is yours." : "K：你从一台训练网关走到了一份能站住脚的证据链。技术只是工具，判断才是你的。") + '</p>' +
      '<p>' + t("gradNext") + '</p>' +
      '<p><button id="grad-close" class="action" style="max-width:160px">' + t("gradClose") + '</button></p>';
    $("#modal").classList.remove("hidden");
    $("#grad-close").addEventListener("click", function () { $("#modal").classList.add("hidden"); });
  }

  function completeMission(m, rec) {
    var first = !rec.done;
    rec.done = true;
    rec.at = new Date().toISOString();
    if (first) {
      state.xp += (m.reward && m.reward.xp) || 100;
      var nx = (m.reward && m.reward.unlock) || nextOf(m.id);
      if (nx && state.unlocked.indexOf(nx) < 0) state.unlocked.push(nx);
      toast(t("missionComplete") + m.title + "  +" + ((m.reward && m.reward.xp) || 100) + " XP");
    }
    save();
    renderAll();
    if (allDone()) setTimeout(showGraduation, 700);
    if (state.term) {
      state.term.writeln("");
      state.term.writeln("[" + t("complete") + "] " + m.title + (first ? "  +" + ((m.reward && m.reward.xp) || 100) + " XP" : t("retrain")));
      state.term.writeln("[" + t("debrief") + "] " + m.debrief);
      if (m.reward && m.reward.unlock) {
        var nm = mission(m.reward.unlock);
        if (nm) state.term.writeln("[" + t("unlocked") + "] " + nm.title);
      }
    }
  }

  function renderRank() {
    var r = RANKS[0], idx = 0;
    for (var i = 0; i < RANKS.length; i++) { if (state.xp >= RANKS[i].xp) { r = RANKS[i]; idx = i; } }
    var nx = RANKS[idx + 1];
    $("#rank-name").textContent = state.lang === "en" ? (r.en || r.name) : r.name;
    $("#rank-lv").textContent = r.lv;
    $("#xp-text").textContent = state.xp + " / " + (nx ? nx.xp : "MAX");
    var base = r.xp, top = nx ? nx.xp : r.xp + 1;
    var pct = nx ? Math.min(100, Math.round((state.xp - base) / (top - base) * 100)) : 100;
    $("#xp-fill").style.width = pct + "%";
  }

  function renderMissions() {
    var box = $("#mission-list");
    box.innerHTML = "";
    var chapters = state.content.manifest.chapters || [];
    var total = 0, done = 0;
    chapters.forEach(function (ch) {
      var title = document.createElement("div");
      title.className = "chapter";
      title.textContent = chapterTitle(ch);
      box.appendChild(title);
      (ch.missions || []).forEach(function (id) {
        total++;
        var m = mission(id);
        if (!m) return;
        var el = document.createElement("div");
        var cls = "mission";
        if (state.completed[id] && state.completed[id].done) { cls += " done"; done++; }
        if (state.current === id) cls += " active";
        if (!isUnlocked(id)) cls += " locked";
        el.className = cls;
        el.innerHTML = '<span class="m-dot"></span><span class="m-name">' + esc(m.title) + '</span><span class="m-tag">' +
          (state.completed[id] && state.completed[id].done ? t("done") : (state.current === id ? t("active") : (isUnlocked(id) ? t("available") : t("locked")))) + '</span>';
        el.addEventListener("click", function () { enterMission(id); });
        box.appendChild(el);
      });
    });
    $("#mission-count").textContent = done + " / " + total;
  }

  function renderObjectives() {
    var m = mission(state.current);
    if (!m) { $("#objectives").innerHTML = ""; $("#obj-title").textContent = t("loading"); return; }
    $("#obj-title").textContent = m.objective;
    $("#mission-code").textContent = m.codename || m.id;
    var rec = state.completed[state.current] || { steps: [] };
    var ul = $("#objectives");
    ul.innerHTML = "";
    var firstOpen = false;
    var allStepsDone = true;
    m.steps.forEach(function (s) {
      var li = document.createElement("li");
      var done = rec.steps.indexOf(s.id) >= 0;
      if (!done) allStepsDone = false;
      if (done) li.className = "done";
      else if (!firstOpen) { li.className = "current"; firstOpen = true; }
      li.innerHTML = '<span class="box"></span>' + esc(s.title);
      ul.appendChild(li);
    });
    if (m.flag) {
      var li2 = document.createElement("li");
      var fd = rec.done;
      li2.className = fd ? "done" : (allStepsDone ? "current" : "");
      li2.innerHTML = '<span class="box"></span>' + t("submitFlag");
      ul.appendChild(li2);
    }
  }

  function renderBrief() {
    var m = mission(state.current);
    if (!m) return;
    $("#brief-code").textContent = m.codename || m.id;
    var html = "";
    (m.brief || []).forEach(function (line) { html += '<div class="npc-line">' + esc(line) + '</div>'; });
    html += '<div class="obj">' + t("objective") + '：' + esc(m.objective) + '</div>';
    $("#brief").innerHTML = html;
  }

  function renderKnowledge() {
    var m = mission(state.current);
    var box = $("#knowledge-list");
    box.innerHTML = "";
    var ids = (m && m.knowledge) || [];
    $("#knowledge-count").textContent = ids.length + " " + (ids.length === 1 ? t("card") : t("cards"));
    ids.forEach(function (kid, idx) {
      var card = localizeCard(state.content.knowledge[kid]);
      if (!card) return;
      var d = document.createElement("details");
      d.className = "kcard";
      if (idx === 0) d.open = true;
      var body = esc(card.body).replace(/\n/g, "<br>");
      var cites = (card.citations || []).map(function (c) {
        var loc = c.locator || (c.pageLabel ? (state.lang === "en" ? "Page " + c.pageLabel : "第 " + c.pageLabel + " 页") : "");
        return '<div class="cite">' + esc(c.title || "引用") + " · " + esc(loc) + " · " +
          (c.kind === "kb" ? '<span class="c-verified">已核验</span>' : '<span class="c-pending">待入库</span>') + "</div>";
      }).join("");
      var mis = (card.misconceptions || []).map(function (x) { return '<div class="misconception">' + t("misconception") + '：' + esc(x) + "</div>"; }).join("");
      d.innerHTML = '<summary><span class="ktag">' + esc((card.module || "").toUpperCase()) + '</span><span class="kname">' + esc(card.title) + '</span><span class="arrow">›</span></summary>' +
        '<div class="kbody"><p>' + body + "</p>" + mis + cites + "</div>";
      box.appendChild(d);
    });
  }

  function renderAll() { renderRank(); renderMissions(); renderObjectives(); renderBrief(); renderKnowledge(); }

  function enterMission(id) {
    if (!state.content || !mission(id)) return;
    if (!isUnlocked(id)) { toast(t("lockedToast"), false); return; }
    if (state.demo && id !== "m0-1") { toast(t("demoOnly"), false); return; }
    state.current = id;
    state.history = [];
    state.output = "";
    state.fileCache = {};
    state.hints[id] = state.hints[id] || 0;
    if (!state.completed[id]) state.completed[id] = { steps: [], xp: 0 };
    save();
    renderAll();
    $("#hint-box").classList.remove("show");
    if (state.term) {
      state.term.writeln("");
      state.term.writeln("=== " + mission(id).title + " ===");
      state.term.writeln(t("bannerTarget") + mission(id).objective);
      state.term.writeln(t("bannerHint"));
    }
  }

  function showHint() {
    var m = mission(state.current);
    if (!m) return;
    var rec = state.completed[state.current] || { steps: [] };
    var step = null;
    for (var i = 0; i < m.steps.length; i++) {
      if (rec.steps.indexOf(m.steps[i].id) < 0) { step = m.steps[i]; break; }
    }
    if (!step) { toast(t("allDone")); return; }
    var lv = state.hints[state.current] || 0;
    var text = (step.hint && step.hint[Math.min(lv, 2)]) || t("hintFallback");
    var box = $("#hint-box");
    box.textContent = t("hint") + " " + (Math.min(lv, 2) + 1) + "/3: " + text;
    box.classList.add("show");
    state.hints[state.current] = Math.min(lv + 1, 3);
    $("#hint-n").textContent = Math.min(lv + 1, 3) + " / 3";
    save();
  }

  async function pollHealth() {
    try {
      var r = await fetch("/api/health");
      var j = await r.json();
      var ok = j.ok && j.ssh && j.ssh.ready;
      if (state.demo) {
        $("#kb-pill").className = "kb-pill offline";
        $("#kb-text").textContent = state.lang === "en" ? "Demo mode · simulated" : "演示模式 · 非真实终端";
        return;
      }
      $("#kb-pill").className = "kb-pill " + (ok ? "online" : "offline");
      $("#kb-text").textContent = ok ? (state.lang === "en" ? "VM online · SSH ready" : "靶机在线 · SSH 就绪") : (j.vm && j.vm.state === "running" ? (state.lang === "en" ? "SSH not ready" : "SSH 未就绪") : (state.lang === "en" ? "VM offline" : "靶机未启动"));
      if (!ok && !state.demo && !state.connected) { $("#btn-demo").style.display = ""; } else if (ok) { $("#btn-demo").style.display = "none"; }
    } catch (e) {
      $("#kb-pill").className = "kb-pill offline";
      $("#kb-text").textContent = state.lang === "en" ? "Server unreachable" : "服务未连接";
    }
  }

  function resetVM() {
    var en = state.lang === "en";
    $("#modal-title").textContent = en ? "Reset VM" : "重置靶机";
    $("#modal-body").innerHTML = '<p>' + (en ? "This discards changes on the target and restores the mission files. Continue?" : "重置会丢失当前靶机上的改动，并把任务文件恢复到初始状态。确定？") + '</p>' +
      '<p><button id="confirm-reset" class="action" style="max-width:180px">' + (en ? "Confirm reset" : "确认重置") + '</button> ' +
      '<button id="cancel-reset" class="ghost-btn">' + (en ? "Cancel" : "取消") + '</button></p>';
    $("#modal").classList.remove("hidden");
    $("#confirm-reset").addEventListener("click", function () {
      $("#modal").classList.add("hidden");
      doResetVM();
    });
    $("#cancel-reset").addEventListener("click", function () {
      $("#modal").classList.add("hidden");
    });
  }

  async function doResetVM() {
    var btn = $("#btn-reset-vm");
    btn.disabled = true;
    btn.textContent = state.lang === "en" ? "Resetting…" : "重置中…";
    try {
      var r = await fetch("/api/vm/reset", { method: "POST" });
      var j = await r.json();
      if (j.ok) {
        toast(state.lang === "en" ? "VM reset to the initial state" : "靶机已重置到初始状态");
        state.history = [];
        state.output = "";
        state.fileCache = {};
        if (state.current && state.completed[state.current] && !state.completed[state.current].done) {
          state.completed[state.current].steps = [];
        }
        save(); renderAll();
        if (state.term) state.term.writeln("\r\n[系统] 靶机已重置。");
        state.reconnectAttempts = 0;
        setTimeout(connectTerminal, 800);
      } else {
        toast("重置失败：" + (j.error || "unknown"), false);
      }
    } catch (e) {
      toast("重置失败：" + e.message, false);
    } finally {
      btn.disabled = false;
      btn.textContent = state.lang === "en" ? "Reset VM" : "重置靶机";
      pollHealth();
    }
  }

  function showHelp() {
    var en = state.lang === "en";
    $("#modal-title").textContent = en ? "Help" : "帮助";
    $("#modal-body").innerHTML = en
      ? '<h4>How to play</h4><p>Pick a mission on the left, work in the real terminal in the middle, tick objectives automatically, and submit the flag.</p>' +
        '<h4>Common commands</h4><p>ls -la lists everything including hidden files; cat file reads a file; chmod 600 file changes permissions; find . -name ".*" finds hidden entries; submit FLAG{...} submits the flag.</p>' +
        '<h4>Stuck</h4><p>Click Hint for three levels: direction -> concept -> near-answer. It never gives the answer directly.</p>' +
        '<h4>Terminal shortcuts</h4><p>Tab completes commands/paths; Up/Down history; Ctrl+Shift+C copy selection; Ctrl+V paste; Ctrl+C interrupts the line.</p>' +
        '<h4>Note</h4><p>The terminal connects to a real Debian VM (VirtualBox). If it breaks, click Reset VM.</p>'
      : '<h4>怎么玩</h4><p>左侧选任务 → 中间真实终端里操作 → 目标会自动打勾 → 提交 flag 通关。</p>' +
        '<h4>常用命令</h4><p>ls -la 看全部文件（含隐藏）；cat 文件 读文件；chmod 600 文件 改权限；find . -name ".*" 找隐藏项；submit FLAG{...} 提交 flag。</p>' +
        '<h4>卡住了</h4><p>点「提示」，按 方向 → 知识点 → 接近答案 三级给。不会直接给答案。</p>' +
        '<h4>终端快捷键</h4><p>Tab 补全命令/路径；↑ / ↓ 翻命令历史；Ctrl+Shift+C 复制选中；Ctrl+V 粘贴；Ctrl+C 中断当前行。</p>' +
        '<h4>注意</h4><p>终端连的是真实 Debian 靶机（VirtualBox）。玩坏了点右上角「重置靶机」。</p>';
    $("#modal").classList.remove("hidden");
  }

  function clock() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, "0"); };
    var el = $("#clock");
    if (el) el.textContent = d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }

  async function boot() {
    load();
    initTerminal();
    connectTerminal();
    try {
      var r = await fetch("/api/content");
      state.content = await r.json();
    } catch (e) {
      $("#brief").textContent = "内容载入失败：" + e.message;
      return;
    }
    if (!state.unlocked.length && state.content.manifest.chapters.length) {
      var first = state.content.manifest.chapters[0].missions[0];
      state.unlocked = [first];
      state.current = first;
    }
    if (!state.current) state.current = state.unlocked[0];
    applyLang();
    renderAll();
    pollHealth();
    setInterval(pollHealth, 5000);
    setInterval(clock, 1000); clock();
    if (state.current) enterMission(state.current);
    if (allDone()) setTimeout(showGraduation, 900);

    $("#btn-hint").addEventListener("click", showHint);
    $("#btn-brief").addEventListener("click", function () {
      if (state.term && mission(state.current)) state.term.writeln("\r\n[简报] " + mission(state.current).objective);
    });
    $("#btn-reset-vm").addEventListener("click", resetVM);
    document.addEventListener("paste", function (e) {
      var t = (e.clipboardData || window.clipboardData).getData("text");
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      insertText(t);
    }, true);
    $("#btn-copy").addEventListener("click", function () {
      var sel = state.term ? state.term.getSelection() : "";
      if (!sel) { toast("先在终端里选中文本，再点复制", false); return; }
      copyText(sel); toast("已复制");
    });
    $("#btn-paste").addEventListener("click", pasteFromClipboard);
    $("#btn-lang").addEventListener("click", toggleLang);
    $("#btn-demo").addEventListener("click", startDemo);
    $("#btn-help").addEventListener("click", showHelp);
    $("#modal-close").addEventListener("click", function () { $("#modal").classList.add("hidden"); });
    $("#modal").addEventListener("click", function (e) { if (e.target.id === "modal") $("#modal").classList.add("hidden"); });
  }

  window.ZERODAY = { state: state, evaluate: evaluate, enterMission: enterMission, showGraduation: showGraduation, insertText: insertText, handleTab: handleTab, historyPrev: historyPrev, historyNext: historyNext };

  document.addEventListener("DOMContentLoaded", boot);
})();
