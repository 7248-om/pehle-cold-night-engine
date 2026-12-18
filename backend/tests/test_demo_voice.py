import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("demo_voice", Path(__file__).parents[1] / "demo_voice.py")
voice = importlib.util.module_from_spec(spec)
spec.loader.exec_module(voice)


class VoicePackTest(unittest.TestCase):
    def test_exact_messages_and_cache(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "src").mkdir()
            def fake(provider, text, path):
                path.write_bytes(b"ID3" + b"x" * 20000)
            with patch.object(voice, "render", side_effect=fake) as render:
                voice.generate("polly", root)
                voice.generate("polly", root)
                self.assertEqual(render.call_count, 7 + len(voice.schedule_messages()))
            index = json.loads((root / "src/pehle-voice.json").read_text())
            self.assertEqual(len(set(index.values())), 7 + len(voice.schedule_messages()))
            self.assertIn(voice.farm_message(), index)
            self.assertTrue(any("सीता जी" in text and "पंप" in text for text in index))
            self.assertNotIn(voice.demo_alert("potato", "green_foliage",
                                              "2026-01-15T02:00:00+05:30"), index)

    def test_empty_clip_never_published(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(voice, "render"):
            with self.assertRaises(ValueError):
                voice.generate("mac", Path(tmp))
            self.assertFalse((Path(tmp) / "src/pehle-voice.json").exists())
