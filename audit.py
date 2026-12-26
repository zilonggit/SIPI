"""Compare an offline DDR delivery with an independent quantity plan and the current template."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path

from build import FRAMEWORK, bundle, live, render, require, unique, validate


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)


def coverage(d):
    """Summarize the report *as supplied*. This cannot derive expected nets from a design."""
    by_case = defaultdict(Counter)
    for row in d["rows"]:
        by_case[row["case"]][row.get("role", d["paths"][row["path"]]["kind"])] += 1
    return dict(paths=len(d["paths"]), groups=len(d.get("groups", [])),
                eyes=len(d.get("eyes", {})), rowsByCase=dict(by_case))


def route_plan(d):
    routes = {key: {**{k: p[k] for k in ("side", "group", "signal", "a", "b")}, "cases": {}}
              for key, p in d["paths"].items()}
    for r in d["rows"]:
        routes[r["path"]]["cases"][r["case"]] = r.get("role", d["paths"][r["path"]]["kind"])
    drives = {k: c.get("drive", "") + (":" + c["soloOf"] if "soloOf" in c else "")
              for k, c in d["cases"].items()}
    return dict(routes=routes, drives=drives)


def delivery_checks(plan, gaps):
    return dict(expected=sum(sum(v.values()) for v in plan["rowsByCase"].values()),paths=plan["paths"],
                groups=plan["groups"],eyes=plan["eyes"],byRole=plan["rowsByCase"],gaps=gaps)


def check_page(d, html, target=None, plan=None):
    checks = None
    if '"_sipiAudit":{' in html:
        if plan is None and target:
            plan=read(target.with_name("coverage.json"))
        require(plan and "routes" in plan and "drives" in plan, "需提供已绑定的逐线应测清单")
        checks=delivery_checks(plan,audit(d,plan))
    if target and '<script src=' in html:
        require(FRAMEWORK.read_text("utf-8") == bundle(), "共享框架与源码不一致，请先 publish")
        require(live(d, target, checks=checks) == html, "共享 HTML 与输入或框架路径不一致")
    else:
        require(render(d, checks) == html, "HTML 与当前模板或输入 JSON 不一致，请重新生成")


def audit(d, plan=None, html=None, target=None):
    if html is None:
        validate(d)
    else:
        check_page(d, html, target, plan)
    require(d["meta"]["profile"] == "DDR", "本检查用于 DDR 报告")
    observed = coverage(d)
    if plan is not None:
        require(set(plan) - {"tdrByCase", "drives", "routes"} == set(observed), "清单须含 paths、groups、eyes、rowsByCase，可增列 tdrByCase")
        if "routes" in plan or "drives" in plan:
            actual = route_plan(d)
            for field in ("drives", "routes"):
                expected = plan.get(field)
                require(isinstance(expected, dict) and expected, "应测清单缺少 " + field)
                wrong = [f"{k} 应为 {expected.get(k)}，收到 {actual[field].get(k)}"
                         for k in sorted(set(actual[field]) | set(expected))
                         if actual[field].get(k) != expected.get(k)]
                require(not wrong, f"{field} 与 rowsByCase 逐线清单不符 {len(wrong)} 项 " + " / ".join(wrong[:8]))
        for k, v in observed.items():
            require(plan[k] == v, f"{k} 与应测清单不符。预期 {plan[k]}，收到 {v}")
    gaps = defaultdict(list)
    def check(label, ok, key):
        if not ok:
            gaps[label].append(key)
    if plan is not None:
        check("缺少逐线应测路线及激励清单", "routes" in plan and "drives" in plan, "coverage.json")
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
    cases, eyes = d["cases"], d.get("eyes", {})
    keyed = {(r["path"], r["case"]): r for r in d["rows"]}
    solo = {(r["path"], cases[r["case"]]["soloOf"]): r for r in d["rows"] if "soloOf" in cases[r["case"]]}
    legs = defaultdict(list)
    for r in d["rows"]:
        rid, p, c = r["id"], d["paths"][r["path"]], cases[r["case"]]
        role, mode = r.get("role", p["kind"]), c.get("drive")
        t, s = r.get("tdr", {}), r.get("s21", {})
        check("缺少激励方式", mode, rid)
        check("缺少三维几何", p.get("points"), rid)
        check("缺少板级 TDR", "boardOhm" in t, rid)
        check("缺少 PCB S21", "db" in s, rid)
        check("缺少板级传播时间", p.get("delayPs"), rid)
        if r.get("passive"):
            check("仅无源，功能激励待确认", r.get("naReason") and role == "AUX", rid)
            continue
        check("缺少全链路 TDR", "linkOhm" in t, rid)
        check("缺少封装传播时间", p.get("packagePs"), rid)
        check("缺少发送边沿", c.get("rise20to80Ps"), rid)
        if role in ("DQ", "DM", "DBI", "DQS", "ECC"):
            check("缺少带载传输", "linkDb" in s, rid)
        if role in ("DQS", "CK"):
            check("缺少 P/N 单端眼图或差分指标", r.get("legEye") and r.get("metrics"), rid)
            legs[r["case"], role, r.get("pair"), r.get("eye")].append(r)
        elif role == "AUX":
            check("缺少辅助信号事件波形或指标", r.get("series") and r.get("metrics"), rid)
        else:
            check("缺少 "+role+" 单线眼图或指标", all(k in r for k in ("eye", "windowPs", "marginMv")), rid)
        if mode == "solo":
            check("缺少多线基线", (r["path"], c["soloOf"]) in keyed, rid)
        if mode != "multi":
            continue
        other = solo.get((r["path"], r["case"]))
        check("缺少同接收端单线或单对激励", other, rid)
        if not other:
            continue
        check("对照功能或极性不一致", other.get("role", p["kind"]) == role and other.get("leg") == r.get("leg"), rid)
        for field in ("eye", "legEye"):
            if field not in r or field not in other:
                continue
            a, b = eyes[r[field]], eyes[other[field]]
            check("对照时间、门限或量程不一致", all(a.get(k) == b.get(k) for k in
                  ("uiPs", "phasePs", "vrefMv", "decisionMv", "minMv", "maxMv", "intervals")), rid)
            check("双方波形逐点相同，需核对激励记录",
                  a.get("tracesMv", a.get("png")) != b.get("tracesMv", b.get("png")), rid)
    for pair in legs.values():
        complete = len(pair) == 2 and {r.get("leg") for r in pair} == {"P","N"}
        check("差分结果缺少配对 P/N", complete, pair[0]["id"])
        if complete and all(r.get("legEye") for r in pair):
            pos, neg = sorted(pair, key=lambda r:r["leg"], reverse=True)
            data = [eyes[key].get("tracesMv") for key in (pos["legEye"], neg["legEye"], pos["eye"])]
            if all(data):
                # Equal time grid, aligned traces, <= 1 mV rounding for each component.
                a, b, diff = data
                ok = (len(a) == len(b) == len(diff) and all(
                    len(x) == len(y) == len(z) and all(abs(u-v-w) <= 1.501 for u,v,w in zip(x,y,z))
                    for x,y,z in zip(a,b,diff)))
                check("单端 P、N 与差分轨迹不符", ok, pos["id"])
    dq = [r for r in d["rows"] if d["paths"][r["path"]]["kind"] == "DQ" and
          cases[r["case"]].get("drive") in ("multi", None)]
    if dq:
        check("缺少 DQ 工程初筛依据", "screen" in d["meta"], "meta.screen")
    directions = defaultdict(set)
    for r in dq:
        rid, path, c = r["id"], d["paths"][r["path"]], d["cases"][r["case"]]
        directions[r["path"]].add(c["direction"])
        check("缺少 DQ 组叠加", rid in grouped, rid)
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
    p.add_argument("--strict", action="store_true", help="有缺口时返回 1，供完整逐线对照交付检查")
    a = p.parse_args()
    try:
        d = read(a.input)
        gaps = audit(d, read(a.plan), a.html.read_text(encoding="utf-8"), a.html)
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
