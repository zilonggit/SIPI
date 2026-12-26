"""The file contract, independent coverage and the final HTML are distinct checks."""
import unittest
from pathlib import Path

from audit import audit, read
from build import render, validate
from examples.make_demo import demo


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.d = demo()
        self.plan = read(Path("examples/coverage.json"))
        self.r = self.d["rows"][0]

    def test_complete_demo(self):
        self.assertEqual({}, audit(self.d, self.plan, render(self.d)))

    def test_stale_html(self):
        page = render(self.d)
        self.d["meta"]["revision"] += " next"
        with self.assertRaisesRegex(ValueError, "HTML"):
            audit(self.d, self.plan, page)

    def test_plan_checks_actual_functions(self):
        # Same totals, but moving DM to a different function must be detected.
        row = next(r for r in self.d["rows"] if self.d["paths"][r["path"]]["kind"] == "DM")
        row["role"] = "DBI"
        with self.assertRaisesRegex(ValueError, "rowsByCase"):
            audit(self.d, self.plan)

    def test_missing_curves_are_reported_not_invented(self):
        del self.d["meta"]["screen"], self.r["tdr"]["linkOhm"], self.r["s21"]["linkDb"]
        c = self.d["cases"][self.r["case"]]
        for case in (c, self.d["cases"]["WriteSolo"]):
            del case["rise20to80Ps"], case["edgeSource"]
        gaps = audit(self.d, self.plan)
        self.assertEqual(len(gaps), 4)
        self.assertEqual(gaps["缺少全链路 TDR"], [self.r["id"]])

    def test_decimation_warning(self):
        e = self.d["eyes"][self.r["eye"]]
        e["tracesMv"] = e["tracesMv"][::8]
        self.assertEqual(audit(self.d)["显示轨迹少于统计 UI"], [self.r["eye"]])

    def test_tdr_coverage_and_distinct_curves(self):
        self.plan["tdrByCase"] = {"Write": {"board": 44, "link": 44}}
        self.assertEqual({}, audit(self.d, self.plan))
        self.r["tdr"]["linkOhm"] = self.r["tdr"]["boardOhm"]
        self.assertIn("TDR 双曲线逐点相同，需核查参考面", audit(self.d, self.plan))
        del self.r["tdr"]["linkOhm"]
        with self.assertRaisesRegex(ValueError, "tdrByCase"):
            audit(self.d, self.plan)

    def test_tdr_fields_and_extent(self):
        t = self.r["tdr"]
        t["multiDrop"] = 1
        with self.assertRaisesRegex(ValueError, "multiDrop"):
            validate(self.d)
        t.update(multiDrop=True, load="示例接收 40 Ω")
        self.d["paths"][self.r["path"]]["packagePs"] = [1000, 1000]
        self.assertIn("TDR 时间范围未覆盖封装末端", audit(self.d))

    def test_decision_thresholds_must_bracket_reference(self):
        self.d["eyes"][self.r["eye"]].update(decisionMv=[400, 500], decisionSource="错误输入")
        with self.assertRaisesRegex(ValueError, "双门限"):
            validate(self.d)

    def test_active_eye_cannot_be_passive(self):
        self.r.update(passive=True, note="无激励")
        with self.assertRaisesRegex(ValueError, "无源"):
            validate(self.d)

    def test_read_dm(self):
        row = next(r for r in self.d["rows"] if self.d["paths"][r["path"]]["kind"] == "DM")
        row.update(role="DM", case="Read")
        with self.assertRaisesRegex(ValueError, "DM"):
            validate(self.d)

    def test_cannot_relabel_dq(self):
        self.r.update(role="DBI")
        with self.assertRaisesRegex(ValueError, "role"):
            validate(self.d)
