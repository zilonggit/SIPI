"""Manage one local SIPI framework and explicitly linked, data-only projects."""
import argparse
import csv
from io import StringIO
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from audit import audit, read, delivery_checks
from build import bundle, FRAMEWORK, live, render, require, VERSION

ROOT = Path(__file__).resolve().parent
REGISTRY = ROOT / "private" / "projects.json"


def save(target, body):
    """Use a sibling temporary file. Readers see either complete version."""
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = None
    try:
        with NamedTemporaryFile("w", encoding="utf-8", newline="\n", dir=target.parent, delete=False) as f:
            tmp = Path(f.name)
            f.write(body)
        os.replace(tmp, target)
    finally:
        if tmp:
            tmp.unlink(missing_ok=True)


def publish():
    script = bundle()
    require("__DATA__" not in script and "/*JS*/" not in script, "共享框架残留插槽")
    save(FRAMEWORK, script)
    print(f"SIPI v{VERSION} · {FRAMEWORK}")


def registered():
    paths = read(REGISTRY) if REGISTRY.exists() else []
    require(isinstance(paths, list) and all(isinstance(x, str) and Path(x).is_absolute() for x in paths),
            "项目登记损坏，请核查 private/projects.json")
    return list(dict.fromkeys(Path(x).resolve() for x in paths))


def index_gaps(d, gaps):
    buf = StringIO()
    out = csv.writer(buf)
    out.writerow(["状态","待复核项","记录","工况","物理通路","功能","信号","发送端","接收端","对象"])
    records = {}
    for r in d["rows"]:
        p, c = d["paths"][r["path"]], d["cases"][r["case"]]
        a,b = p["a"], p["b"]
        if c.get("reverse", c["direction"] == "Read"):
            a,b = b,a
        for ref in {r["id"], r["path"], r.get("legEye"), r.get("eye")} - {None}:
            records.setdefault(ref, []).append([r["id"],r["case"],r["path"],r.get("role",p["kind"]),p["signal"],a,b])
    for name, ids in gaps.items():
        for key in ids:
            for record in records.get(key, [[""]*7]):
                cells = ["OPEN",name,*record,key]
                out.writerow([("'" if s.lstrip().startswith(("=","+","-","@")) else "")+s for s in cells])
    return "\ufeff"+buf.getvalue()


def link(directory, register=True):
    directory = directory.resolve()
    require(FRAMEWORK.is_file() and FRAMEWORK.read_text("utf-8") == bundle(), "请先执行 python sipi.py publish")
    projects = registered() if register else []
    report = read(directory / "report.json")
    gaps = {}
    checks = None
    if report["meta"]["profile"] == "DDR":
        plan = read(directory / "coverage.json")
        require("routes" in plan and "drives" in plan, "接入前请按网表填写 coverage.json 的 routes 和 drives")
        gaps = audit(report, plan)
        checks = delivery_checks(plan,gaps)
        if gaps:
            require(report["meta"]["mode"] != "review" or
                    any(r["status"] in ("OPEN", "FAIL") for r in report["review"]),
                    "存在逐线缺口，请将报告列为 OPEN 或 FAIL 并写明依据")
    index = directory / "index.html"
    offline = directory / "offline.html"
    entry = directory / "review.html"
    for page in ([index,offline,entry] if checks is not None else [index,offline]):
        if page.exists():
            with page.open(encoding="utf-8-sig") as file:
                header = file.read(2048)
            require("<title>SIPI · " in header, "拒绝覆盖其他网页 "+str(page))
    html = live(report, index, FRAMEWORK, checks)
    snapshot = render(report, checks)
    save(offline, snapshot)
    save(directory/"open.csv", index_gaps(report, gaps))
    save(index, html)
    if checks is not None:
        save(entry,'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>SIPI · DDR 仿真审核</title>
<meta http-equiv="refresh" content="0;url=index.html#ddr-review"></head>
<body><a href="index.html#ddr-review">打开 DDR 仿真审核</a></body></html>
''')
    if register and directory not in projects:
        save(REGISTRY, json.dumps([str(p) for p in [*projects,directory]], ensure_ascii=False, indent=2)+"\n")
    print(f"{directory} · {len(report['rows'])} 条 · OPEN {sum(map(len,gaps.values()))} 项 · index.html / offline.html")
    return gaps


def init(directory):
    from examples.make_demo import demo
    directory = directory.resolve()
    require(not directory.exists() or not any(directory.iterdir()), "示例只能创建在新目录或空目录")
    save(directory/"report.json", json.dumps(demo(), ensure_ascii=False, separators=(",",":"))+"\n")
    save(directory/"coverage.json", (ROOT/"examples"/"coverage.json").read_text("utf-8"))
    if not FRAMEWORK.exists():
        publish()
    link(directory)


ERRORS = (ValueError, TypeError, OSError, KeyError, IndexError, AttributeError, OverflowError)


def main():
    parser = argparse.ArgumentParser(description="发布一次共享 UI，项目只维护数据和应测清单")
    sub = parser.add_subparsers(dest="action",required=True)
    for key,title in [("init","创建合成样例"),("link","校验并接入报告目录"),("unlink","仅取消批量导出登记，不删除文件"),
                      ("publish","更新本机共享界面，保留历史快照"),("refresh","重建已登记的共享入口及离线快照"),
                      ("list","列出本机已登记的项目")]:
        p = sub.add_parser(key,help=title)
        if key in ("init","link","unlink"):
            p.add_argument("directory",type=Path)
    args = parser.parse_args()
    try:
        if args.action == "publish":
            publish()
        elif args.action == "init":
            init(args.directory)
        elif args.action == "link":
            link(args.directory)
        elif args.action == "list":
            for d in registered():
                print(d)
        elif args.action == "unlink":
            paths = [str(p) for p in registered() if p != args.directory.resolve()]
            save(REGISTRY,json.dumps(paths,ensure_ascii=False,indent=2)+"\n")
        elif args.action == "refresh":
            failures = []
            for d in registered():
                try:
                    link(d,register=False)
                except ERRORS as exc:
                    failures.append(f"{d} · {exc}")
            require(not failures, "\n".join(failures))
    except ERRORS as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
