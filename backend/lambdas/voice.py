"""Manually warm private MP3s for approved demo scripts only."""

from hashlib import sha256
import os

from pehle_engine.hindi import SCRIPTS


def handler(event, _context=None):
    import boto3

    preset = event.get("preset", "test")
    if not isinstance(preset, str) or preset not in SCRIPTS:
        raise ValueError("Unknown Hindi demo preset")
    text = SCRIPTS[preset]
    engine = os.environ["POLLY_ENGINE"]
    voice = os.environ["POLLY_HINDI_VOICE_ID"]
    bucket = os.environ["PEHLE_S3_BUCKET"]
    digest = sha256(f"hi-IN:mp3:{engine}:{voice}:{text}".encode()).hexdigest()
    key = f"audio/demo/{digest}.mp3"
    s3 = boto3.client("s3")
    listing = s3.list_objects_v2(Bucket=bucket, Prefix=key, MaxKeys=1)
    cached = any(obj["Key"] == key and obj["Size"] > 0 for obj in listing.get("Contents", []))
    if not cached:
        response = boto3.client("polly").synthesize_speech(
            Engine=engine, VoiceId=voice, LanguageCode="hi-IN", OutputFormat="mp3", Text=text,
        )
        with response["AudioStream"] as stream:
            audio = stream.read()
        if not audio:
            raise ValueError("Empty Polly response")
        s3.put_object(Bucket=bucket, Key=key, Body=audio, ContentType="audio/mpeg")
    return {"audio_key": key, "cached": cached, "simulated": True}
