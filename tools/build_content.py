# -*- coding: utf-8 -*-
"""把 content/packs/<pack>/ 下的 JSON 内容包校验并打包成 prototype/content.js。

    python tools/build_content.py            # 校验 + 打包
    python tools/build_content.py --check    # 只校验
    python tools/build_content.py --pack main
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content" / "packs"
OUT = ROOT / "prototype" / "content.js"

CHECK_TYPES = {
    "output_match", "file_read", "file_state", "file_exists",
    "command_used", "answer", "choice", "evidence_report", "file_content",
}
REQUIRED_MISSION = {"id", "chapter", "order", "title", "brief", "objective", "setup", "steps", "debrief"}
REQUIRED_KNOWLEDGE = {"id", "title", "module", "difficulty", "summary", "body", "citations", "misconceptions", "checkpoint"}


class Problem(Exception):
    pass


def load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise Problem(f"{path.name}: JSON 解析失败：{e}") from e


def validate(pack_dir: Path):
    errors: list[str] = []
    warnings: list[str] = []

    def err(msg: str):
        errors.append(msg)

    def warn(msg: str):
        warnings.append(msg)

    manifest_path = pack_dir / "manifest.json"
    if not manifest_path.exists():
        raise Problem(f"缺少 manifest.json：{pack_dir}")
    manifest = load_json(manifest_path)

    if manifest.get("schemaVersion") != 1:
        err("manifest.schemaVersion 必须是 1")
    chapters = manifest.get("chapters") or []
    if not chapters:
        err("manifest.chapters 为空")

    knowledge = {}
    kdir = pack_dir / "knowledge"
    if kdir.exists():
        for p in sorted(kdir.glob("*.json")):
            card = load_json(p)
            missing = REQUIRED_KNOWLEDGE - set(card)
            if missing:
                err(f"{p.name}: 缺字段 {sorted(missing)}")
                continue
            kid = card["id"]
            if kid in knowledge:
                err(f"知识卡 id 重复：{kid}")
            knowledge[kid] = card
            for i, c in enumerate(card.get("citations") or []):
                kind = c.get("kind")
                if kind == "kb":
                    for f in ("isbn", "pageLabel", "quote"):
                        if not c.get(f):
                            err(f"{p.name}: citations[{i}] kind=kb 缺 {f}")
                    if len(str(c.get("quote", ""))) > 50:
                        err(f"{p.name}: citations[{i}] 引文超过 50 字")
                    if not c.get("verified"):
                        err(f"{p.name}: citations[{i}] kind=kb 必须 verified=true")
                elif kind == "book":
                    if not c.get("title"):
                        err(f"{p.name}: citations[{i}] kind=book 缺 title")
                    if not c.get("url") and c.get("license") not in {"official-free-online", "public-domain"}:
                        warn(f"{p.name}: citations[{i}] kind=book 建议给 url 或官方免费 license")
                else:
                    err(f"{p.name}: citations[{i}] kind 非法：{kind}")
            cps = card.get("checkpoint") or []
            if not cps:
                warn(f"{p.name}: 没有 checkpoint")
            for j, cp in enumerate(cps):
                opts = cp.get("options") or []
                if not (2 <= len(opts) <= 4):
                    err(f"{p.name}: checkpoint[{j}] options 数量应为 2-4")
                if not isinstance(cp.get("answer"), int) or not (0 <= cp["answer"] < len(opts)):
                    err(f"{p.name}: checkpoint[{j}] answer 越界")
            if not card.get("misconceptions"):
                warn(f"{p.name}: 没有 misconceptions")

    missions = {}
    mdir = pack_dir / "missions"
    if mdir.exists():
        for p in sorted(mdir.glob("*.json")):
            m = load_json(p)
            missing = REQUIRED_MISSION - set(m)
            if missing:
                err(f"{p.name}: 缺字段 {sorted(missing)}")
                continue
            mid = m["id"]
            if mid in missions:
                err(f"任务 id 重复：{mid}")
            missions[mid] = m
            if not m.get("brief"):
                err(f"{p.name}: brief 为空")
            for kid in m.get("knowledge") or []:
                if kid not in knowledge:
                    err(f"{p.name}: 引用了不存在的知识卡 {kid}")
            setup = m.get("setup") or {}
            fs = setup.get("fs") or []
            if not fs:
                warn(f"{p.name}: setup.fs 为空")
            for node in fs:
                if not str(node.get("path", "")).startswith("/"):
                    err(f"{p.name}: fs 路径必须以 / 开头：{node.get('path')}")
                if node.get("type") not in {"file", "dir"}:
                    err(f"{p.name}: fs 节点 type 非法：{node.get('type')}")
                mode = str(node.get("mode", ""))
                if mode and (len(mode) != 3 or any(ch not in "01234567" for ch in mode)):
                    err(f"{p.name}: mode 非法：{mode}")
            steps = m.get("steps") or []
            if not steps:
                err(f"{p.name}: steps 为空")
            for si, step in enumerate(steps):
                if not step.get("id") or not step.get("title"):
                    err(f"{p.name}: steps[{si}] 缺 id/title")
                check = step.get("check") or {}
                if check.get("type") not in CHECK_TYPES:
                    err(f"{p.name}: steps[{si}] check.type 非法：{check.get('type')}")
                hints = step.get("hint") or []
                if len(hints) != 3:
                    err(f"{p.name}: steps[{si}] hint 必须恰好 3 条（当前 {len(hints)}）")
                if check.get("type") == "output_match" and not check.get("regex"):
                    err(f"{p.name}: steps[{si}] output_match 缺 regex")
                if check.get("type") == "file_read" and not check.get("path"):
                    err(f"{p.name}: steps[{si}] file_read 缺 path")
                if check.get("type") == "file_content":
                    if not check.get("path") or not check.get("regex"):
                        err(f"{p.name}: steps[{si}] file_content 缺 path/regex")
            ev = m.get("evidence")
            if ev:
                for f in ("claim", "kbProfile", "required", "verdict", "mock"):
                    if f not in ev:
                        err(f"{p.name}: evidence 缺 {f}")
                req = ev.get("required") or {}
                for f in ("isbn", "pageLabel", "quote"):
                    if not req.get(f):
                        err(f"{p.name}: evidence.required 缺 {f}")
                if ev.get("verdict") not in {"ok", "fail"}:
                    err(f"{p.name}: evidence.verdict 必须是 ok/fail")
                mock = ev.get("mock") or {}
                if not mock.get("search"):
                    err(f"{p.name}: evidence.mock.search 为空")
                if not mock.get("page"):
                    err(f"{p.name}: evidence.mock.page 为空")
                if not any(s.get("check", {}).get("type") == "evidence_report" for s in steps):
                    warn(f"{p.name}: evidence 任务没有 evidence_report 步骤")
            flag = m.get("flag")
            if flag and not (flag.startswith("FLAG{") and flag.endswith("}")):
                err(f"{p.name}: flag 必须形如 FLAG{...}")

    # manifest 引用完整性
    seen = set()
    for ch in chapters:
        for mid in ch.get("missions") or []:
            if mid not in missions:
                err(f"manifest 章节 {ch.get('id')} 引用了不存在的任务 {mid}")
            if mid in seen:
                err(f"任务 {mid} 在 manifest 中重复出现")
            seen.add(mid)
    for mid in missions:
        if mid not in seen:
            warn(f"任务 {mid} 未出现在 manifest 中（不会解锁）")

    return manifest, knowledge, missions, errors, warnings


def build(pack_dir: Path, check_only: bool):
    manifest, knowledge, missions, errors, warnings = validate(pack_dir)
    if errors:
        print("✗ 校验失败：", file=sys.stderr)
        for e in errors:
            print("  - " + e, file=sys.stderr)
        for w in warnings:
            print("  ! " + w, file=sys.stderr)
        return 1
    for w in warnings:
        print("! " + w)
    print(f"✓ 校验通过：{len(manifest.get('chapters', []))} 章 / {len(missions)} 任务 / {len(knowledge)} 知识卡")
    if check_only:
        return 0

    kb_mock = {"searches": [], "pages": {}}
    for m in missions.values():
        ev = m.get("evidence")
        if not ev:
            continue
        mock = ev.get("mock") or {}
        for hit in mock.get("search") or []:
            kb_mock["searches"].append({"query": " ".join(ev.get("queries") or []), "hit": hit})
        page = mock.get("page") or {}
        key = f"{page.get('isbn')}::{page.get('page_label')}"
        if key != "None::None":
            kb_mock["pages"][key] = page
        if page.get("pdf_page") is not None:
            kb_mock["pages"][f"{page.get('isbn')}::pdf:{page.get('pdf_page')}"] = page

    bundle = {
        "schemaVersion": 1,
        "manifest": manifest,
        "knowledge": knowledge,
        "missions": missions,
        "kbMock": kb_mock,
    }
    js = (
        "/* 由 tools/build_content.py 自动生成，不要手改。源文件：content/packs/main/ */\n"
        "window.ZERODAY_CONTENT = "
        + json.dumps(bundle, ensure_ascii=False, indent=2)
        + ";\n"
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(js, encoding="utf-8")
    print(f"✓ 已生成 {OUT.relative_to(ROOT)}（{len(js):,} 字符）")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default="main")
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    pack_dir = CONTENT / args.pack
    if not pack_dir.exists():
        print(f"内容包不存在：{pack_dir}", file=sys.stderr)
        return 2
    return build(pack_dir, args.check)


if __name__ == "__main__":
    raise SystemExit(main())
