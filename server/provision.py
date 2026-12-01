# -*- coding: utf-8 -*-
"""把靶机恢复到任务初始状态（不依赖快照）。"""
import base64
import shlex
import paramiko

README_TEXT = """零日训练营 · 训练网关 camp-gw-01
================================
所有操作均在授权训练环境内。不要尝试连接真实目标。

训练须知：
1. 你在这台机器上做的一切都可以被重置。
2. 遇到不确定的命令，先 man 或 help。
3. 完成任务后提交 flag：FLAG{w3lc0me_c4det_0}

—— K
"""

NOTES_TEXT = """11/01 22:07  网关例行巡检，未发现异常。
11/02 03:10  发现 .backup 目录被创建，权限 700，所有者 cadet。
11/02 03:12  疑似前学员留下的凭据备份，文件权限被改成 000。
"""

CREDS_TEXT = """# camp-gw-01 credential backup (rev 3)
user=cadet
token=FLAG{gh0st_1n_th3_sh3ll}
note=旧口令已作废，仅用于训练。
"""

AUTH_LOG = """Nov  2 03:00:58 camp-gw-01 sshd[1101]: Accepted password for cadet from 10.0.2.2 port 50112 ssh2
Nov  2 03:01:12 camp-gw-01 sshd[1102]: Failed password for invalid user admin from 203.0.113.47 port 40001 ssh2
Nov  2 03:01:20 camp-gw-01 sshd[1103]: Failed password for invalid user root from 203.0.113.47 port 40002 ssh2
Nov  2 03:01:31 camp-gw-01 sshd[1104]: Failed password for invalid user test from 198.51.100.23 port 41001 ssh2
Nov  2 03:01:44 camp-gw-01 sshd[1105]: Failed password for invalid user admin from 203.0.113.47 port 40003 ssh2
Nov  2 03:02:01 camp-gw-01 sshd[1106]: Failed password for invalid user oracle from 203.0.113.47 port 40004 ssh2
Nov  2 03:02:12 camp-gw-01 sshd[1107]: Failed password for invalid user ubuntu from 203.0.113.47 port 40005 ssh2
Nov  2 03:02:30 camp-gw-01 sshd[1108]: Failed password for invalid user test from 198.51.100.23 port 41002 ssh2
Nov  2 03:02:44 camp-gw-01 sshd[1109]: Failed password for invalid user ftp from 203.0.113.47 port 40006 ssh2
Nov  2 03:03:01 camp-gw-01 sshd[1110]: Failed password for invalid user test from 198.51.100.23 port 41003 ssh2
Nov  2 03:03:19 camp-gw-01 sshd[1111]: Failed password for invalid user admin from 203.0.113.47 port 40007 ssh2
Nov  2 03:03:47 camp-gw-01 sshd[1112]: Failed password for invalid user postgres from 203.0.113.47 port 40008 ssh2
Nov  2 03:04:11 camp-gw-01 sshd[1113]: Accepted password for cadet from 10.0.2.2 port 51222 ssh2
Nov  2 03:04:30 camp-gw-01 sshd[1114]: Failed password for invalid user admin from 203.0.113.47 port 40288 ssh2
Nov  2 03:05:02 camp-gw-01 sshd[1115]: Failed password for invalid user oracle from 203.0.113.47 port 40301 ssh2
Nov  2 03:05:30 camp-gw-01 sshd[1116]: Failed password for invalid user ftp from 203.0.113.47 port 40311 ssh2
Nov  2 03:06:01 camp-gw-01 sshd[1117]: Failed password for invalid user ubuntu from 203.0.113.47 port 40322 ssh2
Nov  2 03:06:44 camp-gw-01 sshd[1118]: Failed password for invalid user admin from 203.0.113.47 port 40333 ssh2
Nov  2 03:07:02 camp-gw-01 sshd[1119]: Accepted password for cadet from 10.0.2.2 port 51444 ssh2
Nov  2 03:08:15 camp-gw-01 sshd[1120]: Failed password for invalid user test from 198.51.100.23 port 41004 ssh2
"""

LOG_README = """11/02 03:00-03:30  授权红队演练（来源 198.51.100.0/24）。
演练流量会出现在 auth.log 里，注意区分。
"""

INCIDENT = """分析完成：攻击来源已确认。
提交：FLAG{l0g_wh1sp3r3r}
"""

EXERCISE = """演练来源已确认。
提交：FLAG{n0is3_vs_s1gn4l}
"""



LOGSCAN = """#!/usr/bin/env python3
'''日志扫描器：统计失败登录来源 IP。'''
import re
from collections import Counter

LOG = "/home/cadet/logs/auth.log"
PATTERN = r"Failed password .* from ([0-9.]+)"


def main():
    counts = Counter()
    with open(LOG, encoding="utf-8") as f:
        for line in f:
            m = re.match(PATTERN, line)
            if m:
                counts[m.group(1)] += 1
    if not counts:
        print("[!] 没有匹配到任何失败登录，检查 PATTERN 或匹配方式。")
        return
    for ip, n in counts.most_common():
        print(f"{ip}: {n}")


if __name__ == "__main__":
    main()
"""

TOOLS_README = """logscan.py：统计失败登录来源 IP。
用法：python3 tools/logscan.py
如果输出“没有匹配到”，看看匹配方式对不对。
"""



MEMDUMP = """#include <stdio.h>
#include <string.h>

struct record {
    char name[8];
    char marker;
    int value;
};

int main(void) {
    char buf[16] = "ABCDEFGHIJKLMNO";
    struct record rec;

    memset(&rec, 0, sizeof(rec));
    rec.marker = 'K';
    rec.value = 42;

    for (int i = 0; i <= 8; i++) {
        rec.name[i] = buf[i];
    }

    printf("name=%.8s marker=%c value=%d\\n", rec.name, rec.marker, rec.value);
    return 0;
}
"""



BSEARCH = """#!/usr/bin/env python3
'''二分查找：在有序数组里找目标值，返回下标；找不到返回 -1。'''

DATA = [i * 10 for i in range(1000)]
TARGET = 9990


def bsearch(arr, target):
    low, high = 0, len(arr) - 1
    while low < high:
        mid = (low + high) // 2
        if arr[mid] == target:
            return mid
        if arr[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1


if __name__ == "__main__":
    print(bsearch(DATA, TARGET))
"""



WEBCONFIG = """BIND = "0.0.0.0"
PORT = 8080
DEBUG = True
SECRET_FILE = "web/secret.key"
"""

SECRET = """sk-training-7f3a9c
"""

WEBCHECK = """#!/usr/bin/env python3
'''检查 web 配置是否收紧。'''
import os

cfg = open("web/config.py", encoding="utf-8").read()
issues = []
if 'BIND = "0.0.0.0"' in cfg:
    issues.append("BIND 仍是 0.0.0.0")
if "DEBUG = True" in cfg:
    issues.append("DEBUG 仍开启")
mode = oct(os.stat("web/secret.key").st_mode)[-3:]
if mode != "600":
    issues.append("secret.key 权限是 " + mode)
print("OK" if not issues else "ISSUES: " + "; ".join(issues))
"""

AURORA = """Aurora 安全审计报告（节选）
结论：平台无风险。
依据：《机器学习（西瓜书）》第 217 页证明模型评估不存在偏差-方差问题。
"""

EVIDENCE = """知识库核对记录
第 217 页实际是第 9 章聚类，不是模型评估。
正确页：第 45 页（偏差-方差分解）。
结论：Aurora 报告的引用是伪造的，不可采信。
"""


def _run(client, cmd, timeout=20):
    _, out, err = client.exec_command(cmd, timeout=timeout)
    o = out.read().decode("utf-8", "replace")
    e = err.read().decode("utf-8", "replace")
    return out.channel.recv_exit_status(), o, e


def provision_target(host, port, user, password):
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(host, port=port, username=user, password=password,
                   timeout=8, banner_timeout=10, auth_timeout=8)
    errors = []
    try:
        _run(client, "mkdir -p /home/cadet/.backup /home/cadet/logs /home/cadet/tools /home/cadet/web /home/cadet/reports && chmod 700 /home/cadet/.backup && chmod 755 /home/cadet/logs /home/cadet/tools /home/cadet/web /home/cadet/reports")
        files = [
            ("/home/cadet/README.first", README_TEXT, "644"),
            ("/home/cadet/notes.txt", NOTES_TEXT, "644"),
            ("/home/cadet/.backup/creds.txt", CREDS_TEXT, "000"),
            ("/home/cadet/logs/auth.log", AUTH_LOG, "644"),
            ("/home/cadet/logs/README.txt", LOG_README, "644"),
            ("/home/cadet/logs/incident.txt", INCIDENT, "644"),
            ("/home/cadet/logs/exercise.txt", EXERCISE, "644"),
            ("/home/cadet/tools/logscan.py", LOGSCAN, "644"),
            ("/home/cadet/tools/memdump.c", MEMDUMP, "644"),
            ("/home/cadet/tools/bsearch.py", BSEARCH, "644"),
            ("/home/cadet/web/config.py", WEBCONFIG, "644"),
            ("/home/cadet/web/secret.key", SECRET, "644"),
            ("/home/cadet/web/check.py", WEBCHECK, "644"),
            ("/home/cadet/reports/aurora.txt", AURORA, "644"),
            ("/home/cadet/reports/evidence.txt", EVIDENCE, "644"),
            ("/home/cadet/tools/README.txt", TOOLS_README, "644"),
        ]
        for path, text, mode in files:
            b64 = base64.b64encode(text.encode("utf-8")).decode("ascii")
            cmd = "chmod u+rw " + shlex.quote(path) + " 2>/dev/null || true; printf %s " + b64 + " | base64 -d > " + shlex.quote(path) + " && chmod " + mode + " " + shlex.quote(path)
            rc, out, err = _run(client, cmd)
            if rc != 0:
                errors.append(path + ": " + (err or out).strip())
        rc, out, err = _run(client, "stat -c '%a' /home/cadet/.backup/creds.txt")
        mode = out.strip()
    finally:
        client.close()
    return {"ok": not errors, "mode": mode, "errors": errors}
