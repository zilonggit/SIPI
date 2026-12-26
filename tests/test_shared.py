"""Regression gates for non-DQ wires and the shared publishing contract."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import sipi
from audit import audit, check_page, read
from build import bundle, FRAMEWORK, validate
from examples.make_demo import demo


class SharedTests(unittest.TestCase):
    def setUp(self):
        self.d = demo()
        self.plan = read(Path("examples/coverage.json"))

    def find(self, kind, mode):
        return next(r for r in self.d["rows"] if
                    r.get("role", self.d["paths"][r["path"]]["kind"]) == kind and
                    self.d["cases"][r["case"]]["drive"] == mode)

    def test_unpaired_nondata(self):
        for k in ("DM","DBI","ADDR","CMD"):
            r = self.find(k,"solo")
            self.d["rows"].remove(r)
            del self.d["eyes"][r["eye"]]
        gaps = audit(self.d)
        self.assertEqual(len(gaps["缺少同接收端单线或单对激励"]),4)
        with self.assertRaisesRegex(ValueError,"routes"):
            audit(self.d,self.plan)

    def test_swapped_endpoint_with_same_count(self):
        r = self.find("ADDR","multi")
        self.d["paths"][r["path"]]["b"] = "MEM1.WrongBall"
        with self.assertRaisesRegex(ValueError,"WrongBall"):
            audit(self.d,self.plan)

    def test_missing_leg(self):
        r = self.find("CK","solo")
        del self.d["eyes"][r.pop("legEye")]
        self.assertIn("缺少 P/N 单端眼图或差分指标",audit(self.d))

    def test_wrong_leg_data(self):
        r = self.find("DQS","multi")
        self.d["eyes"][r["legEye"]]["tracesMv"][0][0] += 15
        self.assertIn("单端 P、N 与差分轨迹不符",audit(self.d,self.plan))

    def test_mismatched_conditions(self):
        self.d["cases"]["CASolo"]["conditions"] += " revised"
        with self.assertRaisesRegex(ValueError,"同参考条件"):
            validate(self.d)

    def test_duplicate_trace(self):
        r, s = (self.find("DM",k) for k in ("multi","solo"))
        self.d["eyes"][s["eye"]] = self.d["eyes"][r["eye"]]
        self.assertIn("双方波形逐点相同，需核对激励记录", audit(self.d,self.plan))

    def test_crossings_must_match_samples(self):
        r = self.find("CK","multi")
        x = self.d["eyes"][r["eye"]]["crossing"]
        x["offsetPs"][0] += .5
        with self.assertRaisesRegex(ValueError,"过零位置"):
            validate(self.d)

    def test_crossing_count_must_match_intervals(self):
        r = self.find("DQS","multi")
        del self.d["eyes"][r["eye"]]["crossing"]["mv"][0]
        with self.assertRaisesRegex(ValueError,"边沿数量"):
            validate(self.d)

    def test_undeclared_passive(self):
        r = self.find("AUX","passive")
        del r["naReason"]
        self.assertIn("仅无源，功能激励待确认", audit(self.d,self.plan))

    def test_published_bundle(self):
        self.assertEqual(bundle(), FRAMEWORK.read_text("utf-8"))

    def test_shared_entry_not_editable_and_registry_private(self):
        with TemporaryDirectory() as tmp, patch.object(sipi,"REGISTRY",Path(tmp)/"registry.json"):
            d = Path(tmp)/"demo"
            sipi.init(d)
            self.assertEqual(sipi.registered(),[d.resolve()])
            src = read(d/"report.json")
            for name in ["index.html","offline.html"]:
                f = d/name
                html = f.read_text(encoding="utf-8")
                check_page(src,html,f)
                with self.assertRaisesRegex(ValueError,"HTML"):
                    check_page(src,html+"<!--patch-->",f)
            self.assertNotIn(str(d),bundle())
            self.assertNotIn(src["meta"]["title"],bundle())
