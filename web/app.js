/* 零日训练营 · 正式前端（M1）
 * 真实 SSH 终端（xterm.js + WebSocket）+ 内容包 + 确定性判分
 */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  var SAVE_KEY = "zeroday.web.v1";
  var RANKS = [
    { xp: 0, name: "见习学员", lv: "L1" },
    { xp: 300, name: "白帽学徒", lv: "L2" },
    { xp: 800, name: "初级分析员", lv: "L3" },
    { xp: 1500, name: "安全分析员", lv: "L4" },
    { xp: 2600, name: "白帽工程师", lv: "L5" },
    { xp: 4000, name: "守护者", lv: "L6" }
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
    historyIndex: 0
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

  function order() {
    var out = [];
    (state.content.manifest.chapters || []).forEach(function (ch) {
      (ch.missions || []).forEach(function (id) { out.push(id); });
    });
    return out;
  }
  function mission(id) { return state.content.missions[id]; }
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
          setTermStatus("on", "SSH 已连接");
          try { ws.send("stty -echo 2>/dev/null\n"); } catch (e) {}
          return;
        }
        if (ctrl && ctrl.type === "error") {
          setTermStatus("off", "SSH 连接失败");
          state.term.writeln("\r\n[错误] " + (ctrl.message || "SSH 连接失败"));
          return;
        }
      }
      var text = (typeof data === "string") ? data : new TextDecoder().decode(data);
      state.output += stripAnsi(text);
      if (state.output.length > 60000) state.output = state.output.slice(-48000);
      state.term.write(text);
      } catch (e) { state.wsMsgErr = String(e); }
    };
    ws.onclose = function (e) { state.connected = false; state.wsClose = { code: e.code, reason: e.reason, wasClean: e.wasClean }; setTermStatus("off", "连接已断开 " + e.code); if (state.reconnectAttempts < 8) { state.reconnectAttempts++; setTimeout(connectTerminal, 2000); } };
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
    if (name === "answer") state.term.writeln("[系统] 已记录回答：" + arg);
    else if (name === "submit") state.term.writeln("[系统] 已提交：" + arg);
    else if (name === "hint") { showHint(); state.term.writeln("[系统] 提示已显示在左侧面板。"); }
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
          else sendRaw(cmd + "\r");
          setTimeout(evaluate, 250);
          setTimeout(evaluate, 1200);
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
        sendRaw("\x03");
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
    $("#modal-title").textContent = "结业评估";
    $("#modal-body").innerHTML =
      '<h4>训练营结业</h4>' +
      '<p>任务完成：' + total + ' / ' + total + '　总经验：' + state.xp + ' XP　段位：' + r.name + '（' + r.lv + '）</p>' +
      '<p>K：你从一台训练网关走到了一份能站住脚的证据链。技术只是工具，判断才是你的。</p>' +
      '<p>下一步：DLC（红队靶场 / AI 安全 / 逆向入门）或继续复习错题。</p>' +
      '<p><button id="grad-close" class="action" style="max-width:160px">关闭</button></p>';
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
      toast("任务完成：" + m.title + "  +" + ((m.reward && m.reward.xp) || 100) + " XP");
    }
    save();
    renderAll();
    if (allDone()) setTimeout(showGraduation, 700);
    if (state.term) {
      state.term.writeln("");
      state.term.writeln("[任务完成] " + m.title + (first ? "  +" + ((m.reward && m.reward.xp) || 100) + " XP" : "（复训）"));
      state.term.writeln("[复盘] " + m.debrief);
      if (m.reward && m.reward.unlock) {
        var nm = mission(m.reward.unlock);
        if (nm) state.term.writeln("[已解锁] " + nm.title + "（左侧任务列表进入）");
      }
    }
  }

  function renderRank() {
    var r = RANKS[0], idx = 0;
    for (var i = 0; i < RANKS.length; i++) { if (state.xp >= RANKS[i].xp) { r = RANKS[i]; idx = i; } }
    var nx = RANKS[idx + 1];
    $("#rank-name").textContent = r.name;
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
      title.textContent = ch.title;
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
          (state.completed[id] && state.completed[id].done ? "已完成" : (state.current === id ? "进行中" : (isUnlocked(id) ? "可进入" : "锁定"))) + '</span>';
        el.addEventListener("click", function () { enterMission(id); });
        box.appendChild(el);
      });
    });
    $("#mission-count").textContent = done + " / " + total;
  }

  function renderObjectives() {
    var m = mission(state.current);
    if (!m) { $("#objectives").innerHTML = ""; $("#obj-title").textContent = "载入中…"; return; }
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
      li2.innerHTML = '<span class="box"></span>提交 flag';
      ul.appendChild(li2);
    }
  }

  function renderBrief() {
    var m = mission(state.current);
    if (!m) return;
    $("#brief-code").textContent = m.codename || m.id;
    var html = "";
    (m.brief || []).forEach(function (line) { html += '<div class="npc-line">' + esc(line) + '</div>'; });
    html += '<div class="obj">目标：' + esc(m.objective) + '</div>';
    $("#brief").innerHTML = html;
  }

  function renderKnowledge() {
    var m = mission(state.current);
    var box = $("#knowledge-list");
    box.innerHTML = "";
    var ids = (m && m.knowledge) || [];
    $("#knowledge-count").textContent = ids.length + " 张";
    ids.forEach(function (kid, idx) {
      var card = state.content.knowledge[kid];
      if (!card) return;
      var d = document.createElement("details");
      d.className = "kcard";
      if (idx === 0) d.open = true;
      var body = esc(card.body).replace(/\n/g, "<br>");
      var cites = (card.citations || []).map(function (c) {
        var loc = c.locator || (c.pageLabel ? "第 " + c.pageLabel + " 页" : "");
        return '<div class="cite">' + esc(c.title || "引用") + " · " + esc(loc) + " · " +
          (c.kind === "kb" ? '<span class="c-verified">已核验</span>' : '<span class="c-pending">待入库</span>') + "</div>";
      }).join("");
      var mis = (card.misconceptions || []).map(function (x) { return '<div class="misconception">易错：' + esc(x) + "</div>"; }).join("");
      d.innerHTML = '<summary><span class="ktag">' + esc((card.module || "").toUpperCase()) + '</span><span class="kname">' + esc(card.title) + '</span><span class="arrow">›</span></summary>' +
        '<div class="kbody"><p>' + body + "</p>" + mis + cites + "</div>";
      box.appendChild(d);
    });
  }

  function renderAll() { renderRank(); renderMissions(); renderObjectives(); renderBrief(); renderKnowledge(); }

  function enterMission(id) {
    if (!state.content || !mission(id)) return;
    if (!isUnlocked(id)) { toast("任务未解锁：先完成当前任务", false); return; }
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
      state.term.writeln("目标：" + mission(id).objective);
      state.term.writeln("（左侧看目标，卡住了点提示）");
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
    if (!step) { toast("所有目标都完成了，提交 flag 试试"); return; }
    var lv = state.hints[state.current] || 0;
    var text = (step.hint && step.hint[Math.min(lv, 2)]) || "先看清目标，再动手。";
    var box = $("#hint-box");
    box.textContent = "提示 " + (Math.min(lv, 2) + 1) + "/3：" + text;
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
      $("#kb-pill").className = "kb-pill " + (ok ? "online" : "offline");
      $("#kb-text").textContent = ok ? "靶机在线 · SSH 就绪" : (j.vm && j.vm.state === "running" ? "SSH 未就绪" : "靶机未启动");
    } catch (e) {
      $("#kb-pill").className = "kb-pill offline";
      $("#kb-text").textContent = "服务未连接";
    }
  }

  function resetVM() {
    $("#modal-title").textContent = "重置靶机";
    $("#modal-body").innerHTML = '<p>重置会丢失当前靶机上的改动，并把任务文件恢复到初始状态。确定？</p>' +
      '<p><button id="confirm-reset" class="action" style="max-width:180px">确认重置</button> ' +
      '<button id="cancel-reset" class="ghost-btn">取消</button></p>';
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
    btn.textContent = "重置中…";
    try {
      var r = await fetch("/api/vm/reset", { method: "POST" });
      var j = await r.json();
      if (j.ok) {
        toast("靶机已重置到初始状态");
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
      btn.textContent = "重置靶机";
      pollHealth();
    }
  }

  function showHelp() {
    $("#modal-title").textContent = "帮助";
    $("#modal-body").innerHTML =
      '<h4>怎么玩</h4><p>左侧选任务 → 中间真实终端里操作 → 目标会自动打勾 → 提交 flag 通关。</p>' +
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
    $("#btn-help").addEventListener("click", showHelp);
    $("#modal-close").addEventListener("click", function () { $("#modal").classList.add("hidden"); });
    $("#modal").addEventListener("click", function (e) { if (e.target.id === "modal") $("#modal").classList.add("hidden"); });
  }

  window.ZERODAY = { state: state, evaluate: evaluate, enterMission: enterMission, showGraduation: showGraduation, insertText: insertText, handleTab: handleTab, historyPrev: historyPrev, historyNext: historyNext };

  document.addEventListener("DOMContentLoaded", boot);
})();
