"""Offline contract and reproducibility checks. Run from the repository root."""
import json
import unittest
from pathlib import Path

from build import render, unique, validate
from examples.make_demo import demo


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.data = demo()

    def rejects(self, change):
        change(self.data)
        with self.assertRaises((KeyError, ValueError)):
            validate(self.data)

    def test_starter(self):
        d = json.loads(Path("templates/report.json").read_text("utf-8"))
        self.assertIn("未仿真", render(d))

    def test_review_observations(self):
        r=self.data["rows"][0]
        self.data["observations"]={"rows":{r["id"]:{"leftPs":0,"rightPs":r["windowPs"]}}}
        validate(self.data)
        self.rejects(lambda d:d["observations"]["rows"][r["id"]].update(leftPs=5))

    def test_cannot_supply_own_plan_check(self):
        self.rejects(lambda d:d.update(_sipiAudit={"expected":len(d["rows"]),"gaps":{}}))

    def test_review_reject_unknown_object(self):
        self.rejects(lambda d:d.update(requirements=[dict(standard="DDR-008",record="unknown",
            metric="V",unit="mV",lower=0,value=1,source="test",evidence="sample")]))

    def test_review_reject_duplicate_condition(self):
        v=dict(condition="run",windowPs=5,marginMv=2)
        self.rejects(lambda d:d.update(observations={"changes":{d["rows"][0]["id"]:[v,v]}}))

    def test_review_reject_negative_uncertainty(self):
        self.rejects(lambda d:d.update(requirements=[dict(standard="DDR-001",record=d["rows"][0]["id"],
            metric="V",unit="mV",lower=0,value=1,source="test",evidence="sample",uncertainty=-.1)]))

    def test_offline(self):
        html = render(self.data)
        for token in ("__DATA__", "/*JS*/", "/*CSS*/", "fetch(", "<script src=", "https://"):
            self.assertNotIn(token, html)
        self.assertIn("connect-src 'none'", html)
        self.assertEqual(html, render(self.data))

    def test_profile(self):
        d = json.loads(Path("templates/report.json").read_text("utf-8"))
        d["meta"].update(profile="自定义")
        del d["meta"]["rateMTs"]
        d["paths"]["P01"]["kind"] = "测试端口"
        d["rows"][0]["series"] = dict(title="示例曲线", xUnit="MHz", yUnit="mV", x=[1,2], y=[3,4])
        d["rows"][0]["metrics"] = [dict(label="示例", unit="mV", value=2.5,
                                        reference="待确认", source="合成数据")]
        self.assertIn("测试端口", render(d))

    def test_bad_series(self):
        self.rejects(lambda d: d["rows"][0].update(
            series=dict(title="示例", xUnit="ns", yUnit="W", x=[1, 2, 3], y=[5, 4])))

    def test_bad_direction(self):
        self.rejects(lambda d: d["cases"]["Read"].update(reverse=False))

    def test_duplicated_id(self):
        self.rejects(lambda d: d["rows"].append(d["rows"][0]))

    def test_no_hidden_json_overwrite(self):
        with self.assertRaises(ValueError):
            json.loads('{"rows":[],"rows":[]}', object_pairs_hook=unique)

    def test_injection(self):
        self.rejects(lambda d: d["meta"].update(title="</script><script>"))

    def test_nonfinite(self):
        self.rejects(lambda d: d["rows"][0].update(marginMv=float("nan")))

    def test_missing_eyes(self):
        self.rejects(lambda d: d["eyes"].clear())

    def test_shared_dq(self):
        self.rejects(lambda d: d["rows"][0].update(eye=d["rows"][1]["eye"]))

    def test_not_confirmed(self):
        self.rejects(lambda d: d["rows"][0].update(pinCheck="功能不同"))

    def test_broken_group(self):
        self.rejects(lambda d: d["groups"][0].update(windowPs=900))

    def test_bad_return_path(self):
        self.rejects(lambda d: next(iter(d["paths"].values()))["vias"].clear())

    def test_sampling_shape(self):
        self.rejects(lambda d: d["rows"][0]["tdr"]["boardOhm"].pop())

    def test_frequency_order(self):
        self.rejects(lambda d: d["rows"][0]["s21"]["ghz"].reverse())

    def test_verdict_evidence(self):
        self.rejects(lambda d: d["review"][0].update(status="PASS"))

    def test_review_missing_coverage(self):
        self.rejects(lambda d: d["review"].clear())


if __name__ == "__main__":
    unittest.main()
