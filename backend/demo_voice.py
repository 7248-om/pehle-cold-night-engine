"""Generate a small offline voice pack for the simulated farmer phone."""
import argparse
import wave
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))
from pehle_engine.field_plan import captures, build_field_plan
from pehle_engine.fields import load_field_fixture
from pehle_engine.hindi import STAGES, demo_alert, task_hi
from pehle_engine.night_flow import build_alert, check_fields
from pehle_engine.timing import timestamp

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"


def farm_message():
    """Sita's farm alert, exactly as the 21:00 check writes it."""
    farm, capture = load_field_fixture(), captures()[0]
    rows = check_fields(farm["fields"], farm["rules"], farm["pooling"], capture["models"])
    return build_alert(rows, timestamp(capture["fetched_at"]), "A07")["text_hi"]


def schedule_messages():
    scripts = set()
    for capture in captures():
        for safe in (False, True):
            data = build_field_plan(load_field_fixture(), [capture], capture["fetched_at"], safe)
            for field in data["fields"]:
                if field["run"]:
                    scripts.add(task_hi(field["crop"], field["cover_by"]))
                    scripts.add(task_hi(field["crop"], field["run"]["start"], field["run"]["stop"]))
    return sorted(scripts)


def messages():
    return [demo_alert(crop, stage, f"2026-01-15T{hour:02}:00:00+05:30")
            for crop, stage in STAGES for hour in (1, 3)] + [farm_message()] + schedule_messages()


def render(provider, text, path):
    if provider == "polly":
        subprocess.run(["aws", "--profile", "pehle",
                        "polly", "synthesize-speech", "--engine", "neural",
                        "--voice-id", "Kajal", "--language-code", "hi-IN",
                        "--output-format", "mp3", "--text", text, str(path)], check=True)
    else:
        raw = path.with_suffix(".aiff")
        subprocess.run(["say", "-v", "Lekha", "-o", str(raw), text], check=True)
        subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16", str(raw), str(path)], check=True)


def valid(path):
    if not path.exists() or path.stat().st_size < 16000:
        return False
    if path.suffix == ".mp3":
        return path.read_bytes()[:3] == b"ID3" or path.read_bytes()[0] == 255
    try:
        with wave.open(str(path)) as sound:
            frames = sound.readframes(sound.getnframes())
            return (len(frames) >= 5 * sound.getframerate() * sound.getsampwidth()
                    and any(abs(v) > 500 for v in memoryview(frames).cast("h")))
    except (wave.Error, EOFError):
        return False


def generate(provider, root=FRONTEND):
    folder = root / "public" / "pehle-voice"
    folder.mkdir(parents=True, exist_ok=True)
    manifest = {}
    extension = "mp3" if provider == "polly" else "wav"
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        for text in messages():
            digest = hashlib.sha256(text.encode()).hexdigest()
            target = folder / f"{provider}-{digest}.{extension}"
            if not valid(target):
                clip = Path(temp) / target.name
                render(provider, text, clip)
                if not valid(clip):
                    raise ValueError("Incomplete voice clip")
                clip.replace(target)
            manifest[text] = "/pehle-voice/" + target.name
        index = Path(temp) / "index.json"
        index.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
        index.replace(root / "src" / "pehle-voice.json")
    print(f"{len(manifest)} {provider} clips ready")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("provider", choices=["mac", "polly"])
    generate(parser.parse_args().provider)
