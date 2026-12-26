"""Create deterministic UI fixtures. No measurement, board file or solver is used."""
import copy
import json
import math
import random
import sys
from pathlib import Path


def demo():
    ui = 1e6 / 2400
    d = {
        "schema": 1,
        "meta": {
            "profile": "DDR", "title": "双侧 DDR4-2400 通路评审", "revision": "DEMO · R1",
            "mode": "demo", "rateMTs": 2400, "tool": "合成数据 · 仅演示界面",
            "notice": "虚构通路与波形，仅供交互演示",
            "screen": {"ui": .8, "mv": 240, "source": "示例工程初筛建议，非器件限值"},
            "limitations": ["示意图与数值均为界面测试数据，未经求解。", "未覆盖实物材料、训练、PVT、噪声或眼罩。"]
        },
        "stack": {"depthMm": [0, .12, .28, .46, .69, .91, 1.14, 1.32, 1.48, 1.6],
                  "planes": [2, 4, 7, 9], "z0Ohm": {"1": 41, "3": 38, "8": 42},
                  "targetOhm": [36, 44], "targetSource": "示例制板要求"},
        "cases": {}, "paths": {}, "eyes": {}, "rows": [], "groups": [],
        "review": [{"item": name, "source": "DEMO", "status": "OPEN", "action": action} for name, action in [
            ("仿真覆盖", "示例不用于签核，实际报告核对全部适用工况"),
            ("接收时序", "补齐双沿建立、保持和参考电压依据"),
            ("电气通道", "带入已核对的叠层与端口，复核频带、串扰和收敛")]]
    }
    for mode in ("Read", "Write", "CA", "Clock", "Static"):
        c = {"direction": mode, "settings": "示例假设 · 典型条件", "evidence": "DEMO-" + mode}
        if mode != "Static":
            c.update(settings="示例接收端 40 Ω · 典型条件", rise20to80Ps=72 if mode == "Read" else 90,
                     edgeSource="示例发送端 · 20%–80% 上升沿")
        c.update(drive="passive" if mode == "Static" else "multi", conditions="DEMO-"+mode)
        d["cases"][mode] = c
        if mode != "Static":
            d["cases"][mode+"Solo"] = dict(c, drive="solo", soloOf=mode, evidence="DEMO-Independent-"+mode)

    def path(side, group, kind, name, idx, chip):
        k = f"{group}-{name}-{chip}"
        l = 3 if idx % 2 == 0 else 8
        x, y = 19 + (idx * 3.41) % 14, idx * .55
        pts = [[0, y-1, 1, 0], [1, y, 1, 7], [1, y, l, 0], [3, y+2, l, 6]]
        for i in range(4):
            u = 4+i*2.5
            pts.extend([[u, y+2, l, 6], [u+.5, y+2.5, l, 6], [u+.5, y+4, l, 6],
                        [u+1, y+4.5, l, 6], [u+1.5, y+4, l, 6], [u+1.5, y+2.5, l, 6],
                        [u+2, y+2, l, 6]])
        pts.extend([[x-2, y+2, l, 6], [x, y, l, 6], [x, y, 1, 0], [x+1, y-1, 1, 7]])
        vias = [{"span": [1, 10], "drillMil": 8, "gnd": [[u+.8, y+.2, True], [u-.4, y-.9, False]]}
                for u in (1, x)]
        d["paths"][k] = dict(side=side, group=group, signal=name, kind=kind, a=f"TX.{side}{idx+1}",
                            b=f"{chip}.P{idx+1}", delayPs=145+idx % 9*9, packagePs=[65, 27], points=pts, vias=vias)
        return k

    def eye(key, seed, kind, win, mv):
        diff = kind in ("DQS", "CK")
        ca = kind in ("ADDR", "CMD")
        ref = 0 if diff else 600 if ca else 780
        per = 2*ui if ca else ui
        rng = random.Random(seed)
        traces = []
        for j in range(32):
            sig = 1 if j % 2 else -1
            amp = (mv+22+rng.random()*52) * sig
            skew = (.5-win/(2*per))*rng.uniform(-1, 1)
            phase = rng.random()*math.tau
            curve = []
            for i in range(81):
                t = (i-40)*1.5/80
                alt = abs(t-skew)
                val = math.tanh((.5-alt)*13) if diff or j % 4 < 2 else 1
                curve.append(round(ref+amp*val+13*math.cos(20*t+phase)))
            traces.append(curve)
        d["eyes"][key] = dict(ref="P − N" if diff else "本地 CK" if ca else "DQS 采样",
                             uiPs=per, phasePs=0, vrefMv=ref, minMv=-900 if diff else 0,
                             maxMv=900 if diff else 1450, intervals=len(traces), tracesMv=traces)
        return key

    def observe(k, mode, seed, pair=None):
        p = d["paths"][k]
        rid = mode+"-"+k
        r = {"id": rid, "path": k, "case": mode}
        d["rows"].append(r)
        base = mode.removesuffix("Solo")
        if p["kind"] == "DM":
            r["role"] = "DM" if base == "Write" else "DBI"
        diff = p["kind"] in ("DQS", "CK")
        ca = base == "CA"
        win = (660 if ca else 298)+seed*13 % 85
        mv = (420 if diff else 120 if ca else 190)+seed*29 % 95
        r.update(windowPs=win, marginMv=mv)
        if pair:
            del r["windowPs"], r["marginMv"]
            r["pair"] = pair
            r["leg"] = p["signal"][-1]
            r["legEye"] = rid+"-leg"
            r["metrics"] = [dict(label="过零峰峰值", unit="ps", value=round(2+seed*.05, 2),
                                 reference="待确认", source="示例，无正式限值")]
        key = mode+"-"+pair if pair else rid
        r["eye"] = eye(key, seed, p["kind"], win, mv)
        if ca:
            d["eyes"][key].update(decisionMv=[520, 680], decisionSource="演示双门限")
        if pair:
            # Synthetic pre-alignment event records for display and validation tests.
            pp = 0 if mode.endswith("Solo") else r["metrics"][0]["value"]
            r["metrics"][0]["value"] = pp
            offs = [pp*.5*math.sin(i*math.pi/8) for i in range(32)]
            d["eyes"][key]["crossing"] = dict(ref="单对激励平均过零",edges="rise" if p["kind"]=="CK" else "both",
                stepPs=1, offsetPs=offs, startPs=[-16]*32,
                mv=[[round((j-t)*9*(1 if i%2==0 or p["kind"]=="CK" else -1),5)
                     for j in range(-16,17)] for i,t in enumerate(offs)])
            sign = 1 if r["leg"] == "P" else -1
            e = d["eyes"][key]
            traces = [[round(600+sign*v*.5, 1) for v in curve] for curve in e["tracesMv"]]
            d["eyes"][r["legEye"]] = dict(e, tracesMv=traces, ref="示例单端 "+r["leg"], vrefMv=600, minMv=0, maxMv=1450)
            del d["eyes"][r["legEye"]]["crossing"]
        if base == "Static":
            d["eyes"].pop(key)
            for field in ("eye", "windowPs", "marginMv"):
                del r[field]
            r.update(passive=True, note="示例仅观察静态线无源特性。", naReason="演示方案指定该脚固定电平，无功能切换")
        seed %= 1000
        tau = p["delayPs"]
        time = list(range(-250, 1601, 10))
        def pulse(t, center, width):
            return math.exp(-((t-center)/width)**2)
        board = [round(40+3*pulse(t, 55, 50)+5*pulse(t, 2*tau, 65)+math.sin(t/72+seed), 3) for t in time]
        link = [round(40-(11+seed % 8)*pulse(t, 40, 74)+4*pulse(t, 2*tau+125, 80)+2*math.sin(t/80), 3) for t in time]
        r["tdr"] = dict(timePs=time, boardOhm=board, linkOhm=link, refOhm=40, stepPs=105, load="示例接收 40 Ω")
        ghz = [i/10 for i in range(81)]
        db = [round(-.45*x-1.8*pulse(x, 5+seed % 3, .6)-.15*math.sin(x*seed*.14)**2, 3) for x in ghz]
        r["s21"] = dict(ghz=ghz, db=db, ports="示例 40 Ω → 40 Ω",
                        linkDb=[round(v-.12*x, 3) for x, v in zip(ghz, db)])
        r["series"] = dict(title="反射 Sii", xUnit="GHz", yUnit="dB", x=ghz,
                           y=[round(-18+4*math.sin(x+seed), 3) for x in ghz])
        return r

    for i in range(4):
        side = "AB"[i//2]
        g, chip = side+str(i % 2), f"MEM{i+1}"
        dq = [path(side, g, "DQ", "DQ"+str(j+(i % 2)*8), i*8+j, chip) for j in range(8)]
        for shift, mode in enumerate(("Write", "Read")):
            rows = [observe(k, mode, i*8+j+shift*37) for j, k in enumerate(dq)]
            weak = min(rows, key=lambda r:r["marginMv"])
            left, right = sorted(rows, key=lambda r:r["windowPs"])[:2]
            key = g+"-"+mode
            images = [d["eyes"][r["eye"]] for r in rows]
            traces = [t for e in images for t in e["tracesMv"]]
            d["eyes"][key] = dict(images[0], tracesMv=traces)
            d["groups"].append(dict(id=key, members=[r["id"] for r in rows], left=[left["id"]],
                              right=[right["id"]], weak=weak["id"], eye=key,
                              windowPs=left["windowPs"]-7, marginMv=weak["marginMv"]))
        shared = path(side, g, "DM", "DM"+g[-1], 40+i, chip)
        observe(shared, "Write", 46+i)
        observe(shared, "Read", 66+i)
        for kind, modes in (("DQS", ["Write", "Read"]), ("CK", ["Clock"])):
            for leg in ("P", "N"):
                k = path(side, g, kind, kind+"_"+leg, 60+i*4+(leg=="N")+2*(kind=="CK"), chip)
                for mode in modes:
                    observe(k, mode, 52+i+9*(mode=="Read"), g+"-"+kind)
        for j, (kind, name) in enumerate((("ADDR", "A3" if i%2 == 0 else "A13"), ("CMD", "ACT_N"), ("AUX", "RESET_N"))):
            k = path(side, g, kind, name, 84+j, chip)
            if name == "A13":
                d["paths"][k]["a"] = "TX.BA38"
            observe(k, "Static" if kind=="AUX" else "CA", 90+i*3+j)
    for row in list(d["rows"]):
        if row.get("passive"):
            continue
        key = row["case"]+"-"+row.get("pair", row["path"])
        seed = 1000+sum((i+1)*ord(c) for i,c in enumerate(key)) % 980
        obs = observe(row["path"], row["case"]+"Solo", seed, row.get("pair"))
        for field in ("tdr","s21","series"):
            if field in row:
                obs[field] = copy.deepcopy(row[field])
    return d


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name("demo.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(demo(), ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(target)
