"""Deterministic farmer-specific suggestions grounded in dated same-farm observations.

Does not diagnose frost damage and never modifies crop thresholds. With no prior
observations for the farm, explicitly returns the baseline plan state.
"""
from datetime import date

VALID_STATUSES = ("changes", "unsure", "clear", "unseen")


def _valid_night(value):
    if not isinstance(value, str):
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def build_farm_suggestions(farm_id, fields, history, current_night=None):
    """Surface the latest dated observation per field from the same farm and explain relevance."""
    crops = {f["field_id"]: f.get("crop", "") for f in fields}
    positions = {f["field_id"]: f.get("position", "") for f in fields}

    relevant = []
    for record in history or ():
        if record.get("farm_id") != farm_id:
            continue
        night = record.get("night")
        if not _valid_night(night):
            continue
        if current_night and _valid_night(current_night) and night >= current_night:
            continue
        obs = record.get("observations")
        if not isinstance(obs, dict):
            continue
        relevant.append(record)

    # Newest dated record first.
    relevant.sort(key=lambda r: (r["night"], r.get("observed_at") or ""), reverse=True)
    latest_by_field = {}
    for record in relevant:
        for fid, status in record["observations"].items():
            if fid not in crops or fid in latest_by_field:
                continue
            if status not in VALID_STATUSES or status == "unseen":
                continue
            latest_by_field[fid] = (record, status)

    suggestions = []
    for fid in sorted(latest_by_field):
        record, status = latest_by_field[fid]
        night = record["night"]
        crop = crops[fid]
        position = positions[fid]
        if status == "changes":
            en = (
                f"On {night}, visible changes were noted on field {fid} ({crop}, {position}). "
                f"Inspect this field closely under tonight's forecast and confirm action with local extension guidance. "
                f"Crop thresholds remain unchanged."
            )
            hi = (
                f"{night} को खेत {fid} ({crop}) में बदलाव दिखे थे। "
                f"आज रात के पूर्वानुमान के साथ इस खेत को ध्यान से जाँचें और स्थानीय कृषि सलाह से पुष्टि करें। "
                f"फसल की तापमान सीमा नहीं बदली गई है।"
            )
        elif status == "unsure":
            en = (
                f"On {night}, morning check for field {fid} ({crop}, {position}) was marked unsure. "
                f"Plan an early inspection if cold hours return. Crop thresholds remain unchanged."
            )
            hi = (
                f"{night} की सुबह खेत {fid} ({crop}) की जाँच में पक्का नहीं था। "
                f"ठंड होने पर इस खेत को पहले देख लें। फसल की तापमान सीमा नहीं बदली गई है।"
            )
        else:
            en = (
                f"On {night}, no visible changes were noted on field {fid} ({crop}, {position}). "
                f"Keep following tonight's forecast and baseline crop thresholds."
            )
            hi = (
                f"{night} को खेत {fid} ({crop}) में कोई बदलाव नहीं दिखा। "
                f"आज रात का पूर्वानुमान और मूल फसल सीमा लागू रहती है।"
            )
        suggestions.append(
            {
                "field_id": fid,
                "crop": crop,
                "night": night,
                "observed_at": record.get("observed_at"),
                "observation": status,
                "simulated": bool(record.get("simulated", False)),
                "text_en": en,
                "text_hi": hi,
            }
        )

    has_history = len(suggestions) > 0
    return {
        "farm_id": farm_id,
        "has_history": has_history,
        "thresholds_unchanged": True,
        "suggestions": suggestions,
        "baseline_note_en": (
            "Showing baseline plan with unchanged crop thresholds."
            if has_history
            else "No prior observations recorded for this farm. Showing the baseline plan with unchanged crop thresholds."
        ),
        "baseline_note_hi": (
            "मूल फसल सीमाओं के साथ योजना दिखाई जा रही है।"
            if has_history
            else "इस खेत के लिए पिछले कोई अवलोकन दर्ज नहीं हैं। बिना सीमा बदले मूल योजना दिखाई जा रही है।"
        ),
    }
