#!/usr/bin/env python3
"""按课程要求生成提交 ZIP。只使用 Python 标准库。"""

from __future__ import annotations

import argparse
import fnmatch
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

INCLUDE_PATHS = [
    "README.md",
    "AGENTS.md",
    "CONTRIBUTING.md",
    "CHANGELOG.md",
    "DESIGN.md",
    "TASK.md",
    "质量评分卡.md",
    "package.json",
    "package-lock.json",
    ".env.example",
    ".gitignore",
    ".github",
    "backend",
    "frontend",
    "docs",
    "report",
    "scripts",
]

EXCLUDE_DIRS = {
    "node_modules",
    "dist",
    ".git",
    ".workbuddy",
    "data",
    "__pycache__",
    ".submission",
    "submission",
}

EXCLUDE_PATTERNS = [
    ".env",
    "*.db",
    "*.db-*",
    "*.key",
    "*.pem",
    "*.p12",
    "*.pyc",
    "*.log",
    "*实验素材*",
    "*原卷*",
    "*答案*",
]

MAX_FILE_BYTES = 200 * 1024 * 1024


def excluded(relative: Path) -> bool:
    parts = relative.parts
    if any(part in EXCLUDE_DIRS for part in parts):
        return True
    name = relative.name
    return any(fnmatch.fnmatch(name, pattern) for pattern in EXCLUDE_PATTERNS)


def collect_files() -> list[Path]:
    found: set[Path] = set()
    for item in INCLUDE_PATHS:
        path = ROOT / item
        if path.is_file() and not excluded(Path(item)):
            found.add(Path(item))
            continue
        if not path.is_dir():
            continue
        for child in path.rglob("*"):
            if not child.is_file():
                continue
            relative = child.relative_to(ROOT)
            if not excluded(relative):
                found.add(relative)
    return sorted(found, key=lambda item: item.as_posix())


def main() -> int:
    parser = argparse.ArgumentParser(description="生成课程提交 ZIP")
    parser.add_argument("--name", required=True, help="包Basename，例如 20270001_张三_期末项目")
    parser.add_argument("--out", default=str(ROOT.parent / "submission"), help="输出目录")
    parser.add_argument("--manifest", default="docs/demo/demo-run/pack-manifest.txt", help="清单相对路径")
    args = parser.parse_args()

    base = args.name.strip()
    if not re.fullmatch(r"[\w\u4e00-\u9fff\-]+", base, flags=re.UNICODE):
        print("错误：--name 只允许中文、字母、数字、下划线、连字符", file=sys.stderr)
        return 2
    if not base.endswith("_期末项目"):
        base = f"{base}_期末项目"

    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    archive = out_dir / f"{base}.zip"

    files = collect_files()
    if not files:
        print("错误：没有可打包的文件", file=sys.stderr)
        return 2

    oversized = [(item.as_posix(), (ROOT / item).stat().st_size) for item in files
                 if (ROOT / item).stat().st_size > MAX_FILE_BYTES]
    if oversized:
        print("错误：以下文件超过 200 MB，需按课程要求单独上传或提供链接：", file=sys.stderr)
        for name, size in oversized:
            print(f"  {name}: {size} bytes", file=sys.stderr)
        return 2

    manifest_lines = [
        f"包：{archive.name}",
        f"文件数：{len(files)}",
        f"排除规则：目录 {sorted(EXCLUDE_DIRS)}；模式 {EXCLUDE_PATTERNS}",
        "",
    ]
    total_raw = 0
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as bundle:
        for item in files:
            source = ROOT / item
            size = source.stat().st_size
            total_raw += size
            bundle.write(source, item.as_posix())
            manifest_lines.append(f"{size:>12}  {item.as_posix()}")

    zip_size = archive.stat().st_size
    summary = {
        "archive": str(archive),
        "files": len(files),
        "uncompressedBytes": total_raw,
        "zipBytes": zip_size,
        "maxFileBytes": max((ROOT / item).stat().st_size for item in files),
    }
    manifest_lines.insert(2, f"原始体积：{total_raw} bytes；ZIP 体积：{zip_size} bytes")
    manifest_path = ROOT / args.manifest
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text("\n".join(manifest_lines) + "\n", encoding="utf-8")

    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
