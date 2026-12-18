import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from pehle_engine.fields import DATA, load_field_fixture


class FixtureTests(unittest.TestCase):
    def test_farm(self):
        farm = load_field_fixture()
        self.assertEqual([f.crop for f in farm["fields"]], ["potato", "mustard", "wheat"])
        self.assertTrue(farm["simulated"])

    def test_invalid(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "fields.json"
            for key, value in [("crop", "unknown"), ("depression", 2), ("value_inr", 1.5)]:
                data = json.loads((DATA / "fields.demo.json").read_text())
                data["fields"][0][key] = value
                path.write_text(json.dumps(data))
                with self.assertRaises(ValueError):
                    load_field_fixture(path)
