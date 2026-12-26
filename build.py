"""Build a self-contained SIPI review. Python 3.10+, standard library only."""
import argparse
import base64
import json
import math
import os
import re
import struct
from urllib.parse import quote
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"
VERSION = "3.2"
FRAMEWORK = WEB.parent / "dist" / "sipi.js"
SCRIPTS = "core drive selection menu ruler crossing eyes board locator plot channels evaluate inspection runtime".split()
STYLES = "style filters bus shared sizing drive crossing inspection".split()
STATES = ("FAIL", "OPEN", "PASS", "NA")


def require(test, where):
    if not test:
        raise ValueError(where)


def number(v):
    return type(v) in (int, float) and math.isfinite(v)


def positive(v):
    return number(v) and v > 0


def text(v):
    return isinstance(v, str) and bool(v.strip())


def unique(items):
    result = {}
    for k, v in items:
        require(k not in result, f"JSON 重复键 {k}")
        result[k] = v
    return result


def check_strings(x):
    # Strings are labels, never HTML, code or paths to read.
    if isinstance(x, dict):
        for k, v in x.items():
            require(text(k) and k not in ("__proto__", "constructor", "prototype"), str(k))
            check_strings(k)
            check_strings(v)
    elif isinstance(x, list):
        for v in x:
            check_strings(v)
    elif isinstance(x, str):
        require(not re.search(r"""[<>"'&\x00-\x1f]""", x), f"仅接受纯文本标签 {x[:60]!r}")
    elif type(x) is float:
        require(number(x), "不支持 NaN 或 Infinity")


def fields(obj, keys, tag):
    require(isinstance(obj, dict), tag)
    for k in keys.split():
        require(text(obj.get(k)), f"{tag}.{k}")


def vector(xs, tag, size=None, ascending=False):
    require(isinstance(xs, list) and len(xs) >= 2 and all(map(number, xs)), tag)
    require(size is None or len(xs) == size, f"{tag} 点数不匹配")
    if ascending:
        require(all(b > a for a, b in zip(xs, xs[1:])), f"{tag} 需要严格递增")


def check_path(p, stack, tag):
    fields(p, "kind signal side group a b", tag)
    if "delayPs" in p:
        require(positive(p["delayPs"]), tag + ".delayPs")
    if "packagePs" in p:
        vector(p["packagePs"], tag + ".packagePs", 2)
        require(min(p["packagePs"]) >= 0 and "delayPs" in p, tag)
    if "points" not in p:
        require("vias" not in p, tag + " 有过孔但缺少路径")
        return
    pts = p["points"]
    layer_count = len(stack["depthMm"])
    require(len(pts) >= 2, tag)
    for q in pts:
        vector(q, tag + ".points", 4)
        require(type(q[2]) is int and 1 <= q[2] <= layer_count and q[3] >= 0, tag)
    changes = []
    for a, b in zip(pts, pts[1:]):
        if a[2] != b[2]:
            require(a[:2] == b[:2], tag + " 换层孔两端坐标不同")
            changes.append(sorted((a[2], b[2])))
        else:
            require(a[:2] != b[:2] and b[3] > 0, tag + " 平面段必须有长度和线宽")
    require(len(changes) == len(p.get("vias", [])), tag + " 换层与过孔数不符")
    for (lo, hi), via in zip(changes, p.get("vias", [])):
        if "span" in via:
            top, bot = via["span"]
            require(type(top) is type(bot) is int and 1 <= top <= lo < hi <= bot <= layer_count, tag)
        if "drillMil" in via:
            require(positive(via["drillMil"]), tag)
        require(len(via.get("gnd", [])) <= 2, tag + " 每个信号孔最多标两个邻近地孔")
        for g in via.get("gnd", []):
            require(len(g) == 3 and number(g[0]) and number(g[1]) and type(g[2]) is bool, tag + ".gnd")


def check_crossing(x, n, tag):
    """Check exported, pre-alignment crossings against the raw differential brackets."""
    fields(x, "ref edges", tag)
    require(x["edges"] in ("both","rise","fall") and positive(x["stepPs"]), tag)
    for name in ("offsetPs","startPs"):
        vector(x[name],tag+"."+name,n)
    require(len(x["mv"])==n,tag+" 边沿数量不符")
    kinds = set()
    for offset, start, trace in zip(x["offsetPs"], x["startPs"], x["mv"]):
        vector(trace, tag+".mv")
        index = (offset-start)/x["stepPs"]
        require(0 <= index <= len(trace)-1,tag+" 过零时间超出采样区")
        j = min(int(index),len(trace)-2)
        a,b = trace[j:j+2]
        require(a != b and abs(a+(index-j)*(b-a)) < .001,tag+" 过零位置与差分采样不符")
        kinds.add("rise" if b>a else "fall")
    require(kinds==({"rise","fall"} if x["edges"]=="both" else {x["edges"]}),tag+" 过零沿方向不一致")


def check_eye(e, tag):
    fields(e, "ref", tag)
    require(positive(e["uiPs"]) and type(e["intervals"]) is int and e["intervals"] > 0, tag)
    require(all(number(e[k]) for k in ("minMv", "maxMv", "vrefMv", "phasePs")), tag)
    require(e["minMv"] < e["vrefMv"] < e["maxMv"] and abs(e["phasePs"]) <= .75 * e["uiPs"], tag)
    if "crossing" in e:
        require(e["vrefMv"] == 0,tag+" 差分过零参考须为 0 mV")
        check_crossing(e["crossing"],e["intervals"],tag+".crossing")
        require(type(e["crossing"].get("consecutive", False)) is bool, tag+" 连续沿标志")
    if "decisionMv" in e:
        vector(e["decisionMv"], tag + ".decisionMv", 2, ascending=True)
        low, high = e["decisionMv"]
        require(e["minMv"] < low < e["vrefMv"] < high < e["maxMv"], tag + " 双门限与坐标范围不符")
        fields(e, "decisionSource", tag)
    require(("png" in e) != ("tracesMv" in e), tag + " 每张眼图只允许一种输入")
    if "png" in e:
        image = base64.b64decode(e["png"], validate=True)
        require(image.startswith(b"\x89PNG\r\n\x1a\n") and len(image) >= 24 and
                struct.unpack(">II", image[16:24]) == (880, 386), tag + " 需要 880×386 PNG")
    else:
        require(len(e["tracesMv"]) > 0, tag)
        for trace in e["tracesMv"]:
            vector(trace, tag)
            require(min(trace) >= e["minMv"] and max(trace) <= e["maxMv"], tag + " 纵轴截断波形")


def check_review(x, tag):
    fields(x, "item status source", tag)
    require(x["status"] in STATES, tag)
    if x["status"] != "PASS":
        fields(x, "action", tag)
    if x["status"] in ("PASS", "FAIL"):
        fields(x, "limit evidence", tag)


def check_observations(d, records):
    obs = d.get("observations", {})
    require(isinstance(obs, dict), "observations")
    for k in ("source", "verification", "plane"):
        if k in obs:
            require(text(obs[k]), "observations."+k)
    require(all(text(k) and text(v) for k,v in obs.get("changeNames",{}).items()),"专项工况名称")
    for key, entry in obs.get("rows", {}).items():
        require(key in records and isinstance(entry,dict) and all(map(number,entry.values())), "observations.rows "+key)
        record=records[key]
        eye=d.get("eyes",{}).get(record.get("eye"),{})
        if "highMv" in entry and "lowMv" in entry and eye and "marginMv" in record:
            lo,hi=eye.get("decisionMv",[eye["vrefMv"]]*2)
            require(abs(min(entry["highMv"]-hi,lo-entry["lowMv"])-record["marginMv"])<.001,key+" 单边裕量与原始明细不符")
        if "hits" in entry:
            require(0 <= entry["hits"] <= d["eyes"][records[key]["eye"]]["intervals"] and int(entry["hits"])==entry["hits"],key+" hits")
        if "leftPs" in entry and "rightPs" in entry:
            require(abs(entry["leftPs"]+entry["rightPs"]-records[key]["windowPs"])<.001,key+" 采样窗口与原始明细不符")
    if "railMv" in obs:
        require(positive(obs["railMv"]), "observations.railMv")
    groups = {g["id"] for g in d.get("groups",[])}
    seen=set()
    for scan in obs.get("scans", []):
        fields(scan,"group weak","observations.scans")
        key=(scan["group"],scan["phasePs"],scan["refMv"])
        require(key not in seen and key[0] in groups and all(number(scan[k]) for k in
                ("refMv","phasePs","windowPs","marginMv")),"参考电压扫描重复或无效")
        seen.add(key)
    for key, changes in obs.get("changes",{}).items():
        require(key in records and all(text(v["condition"]) and number(v["windowPs"]) and number(v["marginMv"])
                for v in changes),"专项对照 "+key)
        require(len(set(v["condition"] for v in changes))==len(changes),"重复专项对照 "+key)
    for req in d.get("requirements",[]):
        fields(req,"standard record metric unit source evidence","requirements")
        require(re.fullmatch(r"DDR-0(?:0[1-9]|1[0-4])",req["standard"]) and req["record"] in records, "审核编号或对象错误")
        require(number(req["value"]) and any(k in req for k in ("lower","upper")), "审核值和边界")
        for k in ("lower","upper","reserve","uncertainty"):
            if k in req:
                require(number(req[k]) and (k not in ("reserve","uncertainty") or req[k]>=0),"审核参数 "+k)
        if "lower" in req and "upper" in req:
            require(req["lower"]<=req["upper"],"审核边界倒置")
        for k in ("strictLower","strictUpper","approved","reserveRequired","alreadyIncluded"):
            if k in req:
                require(type(req[k]) is bool, "审核参数 "+k)
        require(not req.get("reserveRequired") or req.get("alreadyIncluded") or "reserve" in req, "须提供强制预留")
        require(not req.get("strictLower") or "lower" in req, "缺少严格下限")
        require(not req.get("strictUpper") or "upper" in req, "缺少严格上限")
    for r in d["review"]:
        if "standard" in r:
            require(re.fullmatch(r"DDR-0(?:0[1-9]|1[0-4])",r["standard"]) and
                    type(r.get("complete",False)) is bool,"复核编号或范围确认错误")


def validate(d):
    check_strings(d)
    require("_sipiAudit" not in d, "应测清单状态由交付校验生成")
    require(d["schema"] == 1, "数据版本应为 1")
    m = d["meta"]
    fields(m, "title revision tool profile notice", "meta")
    require(isinstance(m.get("limitations", []), list) and all(map(text, m.get("limitations", []))), "meta.limitations")
    require(m.get("mode") in ("demo", "screen", "review"), "meta.mode")
    if m["profile"] == "DDR" or "rateMTs" in m:
        require(positive(m["rateMTs"]), "meta.rateMTs")
    if "screen" in m:
        s = m["screen"]
        fields(s, "source", "meta.screen")
        require(positive(s["ui"]) and s["ui"] <= 1 and number(s["mv"]) and s["mv"] >= 0, "meta.screen")
    if "configuration" in m:
        fields(m["configuration"], "project revision confirmation", "meta.configuration")
    require(d["review"] and isinstance(d["review"], list), "需列复核项")
    for x in d["review"]:
        check_review(x, "review")
    stack = d.get("stack", {})
    if stack:
        vector(stack["depthMm"], "stack.depthMm", ascending=True)
        valid = range(1, len(stack["depthMm"]) + 1)
        require(all(type(v) is int and v in valid for v in stack.get("planes", [])), "stack.planes")
        for layer, z in stack.get("z0Ohm", {}).items():
            require(int(layer) in valid and positive(z), "stack.z0Ohm")
        if "targetOhm" in stack:
            vector(stack["targetOhm"], "targetOhm", 2, True)
            fields(stack, "targetSource", "stack")
    for key in ("paths", "cases", "eyes"):
        require(isinstance(d.get(key, {}), dict), key)
    for k, p in d["paths"].items():
        check_path(p, stack, k)
    for k, c in d["cases"].items():
        fields(c, "direction settings evidence", k)
        if "drive" in c:
            require(c["drive"] in ("solo", "multi", "variant", "passive"), k + ".drive")
        if c.get("drive") == "solo":
            fields(c, "soloOf conditions", k)
            ref = d["cases"].get(c["soloOf"], {})
            require(ref.get("drive") == "multi" and all(c.get(i)==ref.get(i)
                    for i in ("direction", "conditions", "rise20to80Ps"))
                    and c.get("reverse", c["direction"]=="Read")==ref.get("reverse", ref.get("direction")=="Read"),
                    k + " 两种激励须使用同方向、同参考条件的基线")
        else:
            require("soloOf" not in c, k + " 只有独立激励工况可填写 soloOf")
        if "reverse" in c:
            require(type(c["reverse"]) is bool, k)
            if c["direction"] in ("Read", "Write"):
                require(c["reverse"] == (c["direction"] == "Read"), k + " 读写方向不一致")
        if "rise20to80Ps" in c:
            require(positive(c["rise20to80Ps"]), k)
            fields(c, "edgeSource", k)
    for k, eye in d.get("eyes", {}).items():
        check_eye(eye, k)
    require(isinstance(d["rows"], list) and d["rows"], "无通路")
    rows, observed, eyes_used, grouped = {}, set(), {}, set()
    paired = set()
    legs, comparisons = set(), set()
    for r in d["rows"]:
        fields(r, "id path case", "rows")
        k = r["id"]
        require(k not in rows and (r["case"], r["path"]) not in observed, "重复记录 " + k)
        rows[k] = r
        observed.add((r["case"], r["path"]))
        p = d["paths"][r["path"]]
        c = d["cases"][r["case"]]
        if c.get("drive")=="passive":
            require(r.get("passive") is True, k+" 无源工况须注明 passive")
        if c.get("drive") in ("solo","multi"):
            require(not r.get("passive"), k+" 无源数据不能充当激励结果")
        if "soloOf" in c:
            key = (r["path"], c["soloOf"])
            require(key not in comparisons, k + " 单线对照重复")
            comparisons.add(key)
        if "legEye" in r or "leg" in r:
            require(p["kind"] in ("DQS","CK") and r.get("leg") in ("P","N") and
                    text(r.get("pair")) and "eye" in r, k+" 单端图需绑定差分对及 P/N")
            if "legEye" in r:
                leg = r["legEye"]
                require(leg in d.get("eyes",{}) and leg not in legs, k+" 单端图缺失或复用")
                legs.add(leg)
        if "role" in r:
            require(p["kind"] in ("DM", "DBI") and r["role"] in ("DM", "DBI"),
                    k + " role 只用于区分同一条线的 DM / DBI 功能")
            require(c["direction"] in ("Read", "Write") and
                    (r["role"] != "DM" or c["direction"] == "Write"), k + " DM 只适用于写")
        if "naReason" in r:
            require(r.get("passive") and p["kind"]=="AUX" and text(r["naReason"]), k+" NA 须有辅助线不适用依据")
        if "passive" in r:
            require(type(r["passive"]) is bool, k + ".passive")
            if r["passive"]:
                require(text(r.get("note")) and not any(x in r for x in ("eye", "windowPs", "marginMv")),
                        k + " 仅无源记录应注明原因，不得给出功能眼图或采样结果")
        if p["kind"] == "DQ":
            require(c["direction"] in ("Read", "Write"), k + " DQ 方向应为 Read 或 Write")
        if "series" in r:
            trace = r["series"]
            fields(trace, "title xUnit yUnit", k)
            vector(trace["x"], k + ".series.x", ascending=True)
            vector(trace["y"], k + ".series.y", len(trace["x"]))
        if "pinCheck" in r:
            require("configuration" in m and text(r["pinCheck"]), k + " 未确认工程，不能给出球位对比")
        if "tdr" in r:
            t = r["tdr"]
            vector(t["timePs"], k + ".timePs", ascending=True)
            require(positive(t["refOhm"]) and positive(t["stepPs"]), k + ".tdr")
            if "load" in t:
                require(text(t["load"]), k + ".tdr.load")
            if "method" in t:
                require(text(t["method"]), k + ".tdr.method")
            if "multiDrop" in t:
                require(isinstance(t["multiDrop"], bool), k + ".tdr.multiDrop")
            require(t["timePs"][0] <= 0 < t["timePs"][-1], k + " 缺少 TDR 入射起点")
            require("boardOhm" in t or "linkOhm" in t, k + ".tdr")
            for name in ("boardOhm", "linkOhm"):
                if name in t:
                    vector(t[name], k + "." + name, len(t["timePs"]))
        if "s21" in r:
            s = r["s21"]
            fields(s, "ports", k)
            if "linkLabel" in s:
                require("linkDb" in s and text(s["linkLabel"]), k + ".s21.linkLabel")
            if "markerGhz" in s:
                require(positive(s["markerGhz"]), k + ".s21.markerGhz")
            vector(s["ghz"], k + ".ghz", ascending=True)
            require(s["ghz"][0] >= 0, k + ".ghz")
            for name in (["db", "linkDb"] if "linkDb" in s else ["db"]):
                vector(s[name], k + "." + name, len(s["ghz"]))
        if "eye" in r:
            e = r["eye"]
            if e in eyes_used:
                require(e not in paired, k + " 差分图最多引用两次")
                paired.add(e)
                other = eyes_used[e]
                q = d["paths"][other["path"]]
                require(r["case"] == other["case"] and p["kind"] == q["kind"] and
                        p["kind"] in ("DQS","CK") and text(r.get("pair")) and r["pair"] == other.get("pair")
                        and (not (r.get("leg") or other.get("leg")) or {r.get("leg"),other.get("leg")}=={"P","N"})
                        and p["side"] == q["side"] and p["group"] == q["group"]
                        and p["b"].split(".")[0] == q["b"].split(".")[0], k + " 不允许复用其他通路眼图")
            eyes_used[e] = r
        for metric in r.get("metrics", []):
            fields(metric, "label unit reference source", k)
            require(number(metric["value"]), k + ".metrics")
    for g in d.get("groups", []):
        fields(g, "id", "groups")
        ids = g["members"]
        require(ids and not grouped.intersection(ids) and len(ids) == len(set(ids)), g["id"])
        require(d["cases"][rows[ids[0]]["case"]].get("drive") != "solo",g["id"]+" 独立激励不能合成同步组眼图")
        grouped.update(ids)
        require(g["id"] not in rows, g["id"])
        first = rows[ids[0]]
        ref = d["paths"][first["path"]]
        for mid in ids:
            r = rows[mid]
            p = d["paths"][r["path"]]
            require(r["case"] == first["case"] and p["kind"] == "DQ" and
                    (p["side"], p["group"]) == (ref["side"], ref["group"]), mid + " 跨组或跨工况")
        for field in ("left", "right"):
            require(g[field] and set(g[field]) <= set(ids), g["id"] + "." + field)
        require(g["weak"] in ids, g["id"] + ".weak")
        require(g["windowPs"] <= min(rows[i]["windowPs"] for i in ids) + .001, g["id"] + " 组窗口过大")
        require(abs(g["marginMv"] - min(rows[i]["marginMv"] for i in ids)) < .001 and
                abs(g["marginMv"] - rows[g["weak"]]["marginMv"]) < .001, g["id"] + " 组最差电压不一致")
        if "eye" in g:
            require(g["eye"] not in eyes_used, g["id"] + " 组图与单线图需分开")
            eyes_used[g["eye"]] = g
        rows[g["id"]] = g
    for k, r in rows.items():
        if "eye" in r:
            require(r["eye"] in d.get("eyes", {}), k + " 缺少眼图")
        if "windowPs" in r or "marginMv" in r:
            require(number(r["windowPs"]) and r["windowPs"] >= 0 and number(r["marginMv"]), k)
            require("eye" in r or text(r.get("note")), k + " 眼图缺失时请注明原因")
        if not any(r.get(name) for name in ("eye", "s21", "tdr", "metrics", "note", "series")):
            raise ValueError(k + " 请说明缺测原因")
    for key,eye in d.get("eyes",{}).items():
        if "crossing" in eye:
            require(eyes_used.get(key,{}).get("pair"), key+" 过零数据须绑定差分眼图")
    require(not legs.intersection(eyes_used), "单端图与差分图不能共用 ID")
    require(set(eyes_used) | legs == set(d.get("eyes", {})), "存在未被引用的眼图")
    for r in d["rows"]:
        if "legEye" in r:
            a,b=(d["eyes"][r[key]] for key in ("eye","legEye"))
            require(all(a[key]==b[key] for key in ("intervals","phasePs","uiPs")),r["id"]+" P/N 与差分参考时间不一致")
    check_observations(d,rows)
    require(set(d["paths"]) == {r["path"] for r in d["rows"]}, "每条路径需有结果或缺口记录")
    require(set(d["cases"]) == {r["case"] for r in d["rows"]}, "每个工况需有结果或缺口记录")
    return d


def components():
    def read(file):
        return (WEB / file).read_text(encoding="utf-8")
    css = "\n".join(read(name + ".css") for name in STYLES)
    js = "\n".join(read(name + ".js") for name in SCRIPTS)
    return read("shell.html").replace("__VERSION__",VERSION), css, "(()=>{\n'use strict';\n"+js+"\n})();"


def payload(d, checks=None):
    validate(d)
    if checks is not None:
        d = dict(d, _sipiAudit=checks)
    return json.dumps(d, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("<", "\\u003c")


def render(d, checks=None):
    shell,css,js=components()
    return shell.replace("/*CSS*/",css).replace("/*JS*/",js).replace("__DATA__",payload(d, checks))


def bundle():
    """Build the sole local UI asset from the same shell as the portable export."""
    shell,css,js=components()
    ui=shell.split('<body class="pinned">',1)[1].split('<script id="raw"',1)[0]
    require('id="summaryTable"' in ui and '__DATA__' not in ui,'共享页面插槽错误')
    return (f"// SIPI {VERSION} · generated by sipi.py publish · no project data\n"
            "(()=>{\n'use strict';\nconst style=document.createElement('style');\n"
            "style.textContent="+json.dumps(css,ensure_ascii=False)+";document.head.append(style);\n"
            "document.getElementById('loading').remove();document.body.className='pinned';\n"
            "document.body.insertAdjacentHTML('afterbegin',"+json.dumps(ui,ensure_ascii=False)+");\n"
            +js+"\n})();\n")


def live(d, target, framework=FRAMEWORK, checks=None):
    """No server or fetch. The project carries JSON and one local script reference."""
    try:
        src=quote(Path(os.path.relpath(framework.resolve(),target.resolve().parent)).as_posix(),safe="/.")
    except ValueError:  # Separate Windows drives.
        src=framework.resolve().as_uri()
    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src file:; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>SIPI · 本地共享评审</title></head><body>
<p id="loading">正在载入共享框架。如果无法载入，请打开同目录的 <a href="offline.html">离线快照</a>。</p>
<script id="raw" type="application/json">{payload(d, checks)}</script>
<script src="{src}"></script></body></html>
"""


def main():
    p = argparse.ArgumentParser(description="Build one offline SIPI HTML from explicit JSON")
    p.add_argument("input", type=Path)
    p.add_argument("-o", "--output", type=Path)
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    try:
        d = json.loads(a.input.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)
        if a.check:
            validate(d)
        else:
            target = a.output or a.input.with_suffix(".html")
            require(target.suffix.lower() == ".html" and a.input.resolve() != target.resolve(), "输出需为独立的 .html 文件")
            result = render(d)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(result, encoding="utf-8", newline="\n")
            print(target)
        print(f"OK · {len(d['rows'])} rows · {len(d.get('eyes', {}))} eyes")
    except (ValueError, TypeError, KeyError, OSError, IndexError, AttributeError, OverflowError) as err:
        p.error(str(err))


if __name__ == "__main__":
    main()
