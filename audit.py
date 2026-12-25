"""Compare an offline DDR delivery with an independent quantity plan and the current template."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path

from build import render, require, unique, validate


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)


def coverage(d):
    """Summarize the report *as supplied*. This cannot derive expected nets from a design."""
    by_case = defaultdict(Counter)
    for row in d["rows"]:
        by_case[row["case"]][row.get("role", d["paths"][row["path"]]["kind"])] += 1
    return dict(paths=len(d["paths"]), groups=len(d.get("groups", [])),
                eyes=len(d.get("eyes", {})), rowsByCase=dict(by_case))


def audit(d, plan=None, html=None):
    if html is None:
        validate(d)
    else:
        require(render(d) == html, "HTML 与当前模板或输入 JSON 不一致，请重新生成")
    require(d["meta"]["profile"] == "DDR", "本检查用于 DDR 报告")
    observed = coverage(d)
    if plan is not None:
        require(set(plan) - {"tdrByCase"} == set(observed), "清单须含 paths、groups、eyes、rowsByCase，可增列 tdrByCase")
        for k, v in observed.items():
            require(plan[k] == v, f"{k} 与应测清单不符。预期 {plan[k]}，收到 {v}")
    gaps = defaultdict(list)
    def check(label, ok, key):
        if not ok:
            gaps[label].append(key)
    grouped = {mid for g in d.get("groups", []) if g.get("eye") for mid in g["members"]}
    expected = (plan or {}).get("tdrByCase", {})
    require(isinstance(expected, dict), "tdrByCase 需要工况及预期覆盖")
    for case, counts in expected.items():
        rows = [r.get("tdr", {}) for r in d["rows"] if r["case"] == case]
        require(rows and isinstance(counts, dict) and set(counts) == {"board", "link"}
                and all(type(v) is int and 0 <= v <= len(rows) for v in counts.values()),
                "tdrByCase 工况或数量不合法 " + case)
        for name, n in counts.items():
            actual = sum(name + "Ohm" in t for t in rows)
            require(n == actual, f"tdrByCase {case} {name} 预期 {n}，收到 {actual}")
    for row in d["rows"]:
        t = row.get("tdr", {})
        if "linkOhm" in t and "boardOhm" in t:
            check("TDR 双曲线逐点相同，需核查参考面", t["linkOhm"] != t["boardOhm"], row["id"])
            p = d["paths"][row["path"]]
            if p.get("packagePs") and p.get("delayPs"):
                check("TDR 时间范围未覆盖封装末端", t["timePs"][-1] >= 2*(sum(p["packagePs"])+p["delayPs"]), row["id"])
    dq = [r for r in d["rows"] if d["paths"][r["path"]]["kind"] == "DQ"]
    if dq:
        check("缺少 DQ 工程初筛依据", "screen" in d["meta"], "meta.screen")
    directions = defaultdict(set)
    for r in dq:
        rid, path, c = r["id"], d["paths"][r["path"]], d["cases"][r["case"]]
        directions[r["path"]].add(c["direction"])
        t, s = r.get("tdr", {}), r.get("s21", {})
        check("缺少 DQ 单线眼图或指标", all(k in r for k in ("eye", "windowPs", "marginMv")), rid)
        check("缺少 DQ 组叠加", rid in grouped, rid)
        check("缺少三维几何", path.get("points"), rid)
        check("缺少板级 TDR", "boardOhm" in t, rid)
        check("缺少全链路 TDR", "linkOhm" in t, rid)
        check("缺少封装传播时间", path.get("packagePs"), rid)
        check("缺少板级传播时间", path.get("delayPs"), rid)
        check("缺少 PCB S21", "db" in s, rid)
        check("缺少带载传输", "linkDb" in s, rid)
        check("缺少发送边沿", c.get("rise20to80Ps") and not r.get("passive"), rid)
    for pid, seen in directions.items():
        check("DQ 缺少读或写方向", seen == {"Read", "Write"}, pid)
    for key, eye in d.get("eyes", {}).items():
        if "tracesMv" in eye:
            check("显示轨迹少于统计 UI", len(eye["tracesMv"]) >= eye["intervals"], key)
    return dict(gaps)


def main():
    p = argparse.ArgumentParser(description="离线复核 DDR 应测数量、页面版本及数据缺口")
    p.add_argument("input", type=Path)
    p.add_argument("--plan", type=Path, required=True)
    p.add_argument("--html", type=Path, required=True)
    p.add_argument("--strict", action="store_true", help="有缺口时返回 1，供完整 DQ 对照交付检查")
    a = p.parse_args()
    try:
        d = read(a.input)
        gaps = audit(d, read(a.plan), a.html.read_text(encoding="utf-8"))
        print(f"数量与模板一致 · {len(d['rows'])} 条记录 · {len(d.get('eyes', {}))} 张眼图")
        for label, ids in gaps.items():
            print(f"OPEN · {label} · {len(ids)} 项 · " + "、".join(ids[:4]))
        print("检查范围仅为数据和页面一致性，电气结论以复核证据为准。")
        if gaps and a.strict:
            raise SystemExit(1)
    except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError, OverflowError) as err:
        p.error(str(err))


if __name__ == "__main__":
    main()
