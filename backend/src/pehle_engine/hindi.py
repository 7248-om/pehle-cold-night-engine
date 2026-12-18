"""Reviewed scripts for the simulated night only."""

STAGES = {
    ("potato", "green_foliage"): "आलू की हरी पत्तियों",
    ("mustard", "pod_filling"): "सरसों की फलियों में भरते दानों",
    ("wheat", "flowering"): "गेहूँ के फूलों",
}


def demo_alert(crop, stage, deadline=None):
    subject = STAGES.get((crop, stage), "फसल")
    when = "सुबह तीन बजे"
    if deadline:
        from .timing import timestamp
        at = timestamp(deadline)
        when = {1: "रात एक बजे", 3: "सुबह तीन बजे"}.get(at.hour, at.strftime("%H:%M")) if not at.minute else at.strftime("%H:%M")
    return (f"यह एक अभ्यास है। पाले से {subject} को नुकसान हो सकता है। "
            f"{when} से पहले स्थानीय कृषि विभाग की सलाह देखें। "
            "काम पूरा होने पर ही हो गया दबाएँ।")



# Draft Hindi for the farm alert. Not yet checked by a fluent speaker.
CROPS = {"potato": "आलू", "mustard": "सरसों", "wheat": "गेहूँ"}
HOURS = ("बारह", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ", "दस", "ग्यारह")


def farm_alert_parts(crops, deadline):
    """The crops and the deadline. Whole hours only, as words so every voice reads them the same way."""
    names = [CROPS[c] for c in crops]
    listed = " और ".join(filter(None, [", ".join(names[:-1]), names[-1]]))
    when = "अभी"
    if deadline:
        part = "सुबह" if 4 <= deadline.hour < 12 else "रात"
        when = f"{part} {HOURS[deadline.hour % 12]} बजे से पहले"
    return listed, when


def farm_alert_hi(crops, deadline):
    listed, when = farm_alert_parts(crops, deadline)
    return f"यह एक अभ्यास है। आज रात आपके {listed} के खेत में पाला लग सकता है। {when} देखें कि क्या करना है।"


def farm_alert_en(crops, deadline):
    listed = " and ".join(filter(None, [", ".join(crops[:-1]), crops[-1]]))
    when = f"before {deadline.strftime('%I:%M %p').lstrip('0')}" if deadline else "now"
    return f"This is a practice alert. Frost may hurt your {listed} tonight. See what to do {when}."


SCRIPTS = {crop: demo_alert(crop, stage) for crop, stage in STAGES}
SCRIPTS["test"] = ("यह एक परीक्षण है। सुबह तीन बजे से पाँच बजे के बीच "
                   "तापमान दो डिग्री सेल्सियस हो सकता है।")


def task_hi(crop, by, stop=None):
    """Spoken times for Sita's whole-hour replay tasks only."""
    from .timing import timestamp

    def clock(value):
        h = timestamp(value).hour
        return ("सुबह " if 4 <= h <= 8 else "रात ") + HOURS[h % 12] + " बजे"

    action = (f"{clock(by)} से {clock(stop)} तक पंप चलाने" if stop
              else f"{clock(by)} तक फसल ढकने")
    return (f"सीता जी, यह एक अभ्यास है। {CROPS[crop]} के खेत में {action} की योजना है। "
            "असली खेत के लिए स्थानीय कृषि विशेषज्ञ से सलाह लें।")
