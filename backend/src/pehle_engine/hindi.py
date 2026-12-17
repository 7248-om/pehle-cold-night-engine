"""Reviewed scripts for the simulated night only."""

STAGES = {
    ("potato", "green_foliage"): "आलू की हरी पत्तियों",
    ("mustard", "pod_filling"): "सरसों की फलियों में भरते दानों",
    ("wheat", "flowering"): "गेहूँ के फूलों",
}


def demo_alert(crop, stage):
    subject = STAGES.get((crop, stage), "फसल")
    return (f"यह एक अभ्यास है। पाले से {subject} को नुकसान हो सकता है। "
            "सुबह तीन बजे से पहले स्थानीय कृषि विभाग की सलाह देखें। "
            "काम पूरा होने पर ही हो गया दबाएँ।")


SCRIPTS = {crop: demo_alert(crop, stage) for crop, stage in STAGES}
SCRIPTS["test"] = ("यह एक परीक्षण है। सुबह तीन बजे से पाँच बजे के बीच "
                   "तापमान दो डिग्री सेल्सियस हो सकता है।")
