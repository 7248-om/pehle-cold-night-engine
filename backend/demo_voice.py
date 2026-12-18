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
from pehle_engine.hindi import STAGES, demo_alert

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"


def messages():
    return [demo_alert(crop, stage, f"2026-01-15T{hour:02}:00:00+05:30")
            for crop, stage in STAGES for hour in (1, 3)]


def render(provider, text, path):
    if provider == "polly":
        subprocess.run(["aws", "--profile", "pehle", "--region", "ap-south-1",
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
