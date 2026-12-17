# Hindi alerts for the simulated night

Both API adapters and the private voice function use [the same scripts](../backend/src/pehle_engine/hindi.py). The 03:00 IST deadline belongs to the January replay. It is a reminder to review local advice, not a prediction of when frost starts.

| Preset | Stage | Hindi phrase |
| --- | --- | --- |
| potato | green foliage | आलू की हरी पत्तियों |
| mustard | pod filling | सरसों की फलियों में भरते दानों |
| wheat | flowering | गेहूँ के फूलों |

Example for Sita (F07)

> यह एक अभ्यास है। पाले से आलू की हरी पत्तियों को नुकसान हो सकता है। सुबह तीन बजे से पहले स्थानीय कृषि विभाग की सलाह देखें। काम पूरा होने पर ही हो गया दबाएँ।

## Free playback check

Open Farmer Phone and select **हिंदी में सुनें**. Check the crop, stage and deadline. Stop playback and switch to F08 on the cost-loss screen. Return to the phone and check that the message mentions mustard. The browser uses an installed local Hindi voice. Devices without one display the text.

## Private audio check (pending AWS access, may consume credits)

Invoke VoiceFunction with each preset, for example `{"preset":"test"}`. Repeat each invocation and check that the same private S3 key returns with `cached: true`. Listen to the downloaded MP3s. The test clip alone uses a sample temperature and range.

> यह एक परीक्षण है। सुबह तीन बजे से पाँच बजे के बीच तापमान दो डिग्री सेल्सियस हो सकता है।

Verify three to five in the morning and two degrees Celsius. Record any pronunciation changes before marking Task 19 complete. The function returns a private key. The demo does not issue signed audio URLs.
