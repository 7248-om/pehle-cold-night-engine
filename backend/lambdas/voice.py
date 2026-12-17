"""Private, fixed Hindi test clip. No user-controlled speech or object paths."""

import os


def handler(event, _context=None):
    import boto3

    response = boto3.client("polly").synthesize_speech(
        Engine=os.environ["POLLY_ENGINE"], VoiceId=os.environ["POLLY_HINDI_VOICE_ID"],
        LanguageCode="hi-IN", OutputFormat="mp3",
        Text="यह एक परीक्षण है। रात तीन बजे से सुबह पाँच बजे के बीच तापमान दो डिग्री सेल्सियस हो सकता है।",
    )
    key = "audio/demo/hindi-test.mp3"
    with response["AudioStream"] as stream:
        boto3.client("s3").put_object(Bucket=os.environ["PEHLE_S3_BUCKET"], Key=key,
                                      Body=stream.read(), ContentType="audio/mpeg")
    return {"audio_key": key, "simulated": True}
