"""Deterministic bilingual (EN/HI) explanations for skipped fields.

Every explanation is derived directly from the solver output and validated so
optional future text rewrites cannot alter numbers, flip decisions, or introduce
unsupported claims. No external LLM or Bedrock calls are made by default.
"""
from dataclasses import replace
import re

from .triage import solve_exact

MAX_EXTRA_HOURS = 6
ACTION_EN = {"irrigate": "pump", "cover": "cover"}
ACTION_HI = {"irrigate": "पंप", "cover": "ढकने"}

_NUMBER_RE = re.compile(r"\d+(?:,\d+)*(?:\.\d+)?")
_FORBIDDEN_CLAIM_RE = re.compile(
    r"\b(probability|guaranteed|crops saved|lives saved|ai-powered|validated outcome|deployed)\b",
    re.IGNORECASE,
)


def _norm_num(token):
    return token.replace(",", "")


def _extract_numbers(text):
    return {_norm_num(m.group(0)) for m in _NUMBER_RE.finditer(text or "")}


def _money(amount):
    return f"₹{amount:,}"


def _smallest_change_for_field(field_id, fields, options, resources, feasible, current_chosen, current_total):
    """Find the smallest (extra_crew_h, extra_pump_h) that lets `field_id` enter the exact plan."""
    cache = {}

    def solve(extra_crew, extra_pump):
        key = (extra_crew, extra_pump)
        if key not in cache:
            bigger = replace(
                resources,
                crew_hours=resources.crew_hours + extra_crew,
                pump_hours=resources.pump_hours + extra_pump,
            )
            cache[key] = solve_exact(fields, options, bigger, feasible)
        return cache[key]

    def has_field(plan):
        return next((o for o in plan.chosen if o.field_id == field_id), None)

    found = None
    for total in range(1, 2 * MAX_EXTRA_HOURS + 1):
        for crew in range(0, min(total, MAX_EXTRA_HOURS) + 1):
            pump = total - crew
            if pump > MAX_EXTRA_HOURS:
                continue
            plan = solve(crew, pump)
            entry = has_field(plan)
            if entry is not None:
                found = (crew, pump, entry, plan.total_benefit_inr - current_total)
                break
        if found is not None:
            break

    crew_only_works = has_field(solve(MAX_EXTRA_HOURS, 0)) is not None
    pump_only_works = has_field(solve(0, MAX_EXTRA_HOURS)) is not None
    if found is None:
        return None, crew_only_works, pump_only_works

    extra_crew, extra_pump, entry, gain = found
    return (
        {
            "extra_crew_h": extra_crew,
            "extra_pump_h": extra_pump,
            "action": entry.action,
            "benefit_gain_inr": gain,
            "crew_only_works": crew_only_works,
            "pump_only_works": pump_only_works,
        },
        crew_only_works,
        pump_only_works,
    )


def _outage_blocks_field(field_id, options, runs, blocked):
    """True when the field has an irrigation option whose run overlaps a blocked outage."""
    if not blocked or not runs or not runs.get(field_id):
        return False
    run = runs[field_id]
    if not any(o.pump_h > 0 and o.benefit_inr > 0 for o in options.get(field_id, ())):
        return False
    start, stop = run["start"], run["stop"]
    return any(start < to and fr < stop for fr, to in blocked)


def explain_skipped(fields, options, reasons, resources, feasible, plan, runs=None, blocked=()):
    """Build deterministic EN/HI explanations for every field absent from `plan.chosen`."""
    chosen_ids = {o.field_id for o in plan.chosen}
    crew_left = resources.crew_hours - sum(o.crew_h for o in plan.chosen)
    pump_left = resources.pump_hours - sum(o.pump_h for o in plan.chosen)
    out = []

    for field in fields:
        fid = field.field_id
        if fid in chosen_ids:
            continue
        choices = options.get(fid, ())
        reason = reasons.get(
            fid,
            "no_resources"
            if any(o.benefit_inr > 0 for o in choices)
            else "negative_benefit" if choices else "action_not_allowed",
        )
        smallest = None
        binding = reason
        if reason == "no_window":
            why = "No action needed in this simulation."
            text_en = f"Field {fid} is skipped: no frost window crosses the threshold in this simulation."
            text_hi = f"खेत {fid} छोड़ा गया: इस अभ्यास में तापमान सीमा से नीचे नहीं गया।"
        elif reason == "too_late":
            why = "Start time has passed."
            text_en = f"Field {fid} is skipped: the action start time has already passed."
            text_hi = f"खेत {fid} छोड़ा गया: काम शुरू करने का समय निकल चुका है।"
        elif reason == "negative_benefit":
            why = "Estimated benefit does not exceed cost."
            text_en = f"Field {fid} is skipped: illustrative benefit does not exceed the placeholder action cost."
            text_hi = f"खेत {fid} छोड़ा गया: अनुमानित लाभ उदाहरण खर्च से अधिक नहीं है।"
        elif reason == "action_not_allowed":
            why = "No eligible action."
            text_en = f"Field {fid} is skipped: no eligible action is available."
            text_hi = f"खेत {fid} छोड़ा गया: कोई उपयुक्त काम उपलब्ध नहीं है।"
        else:
            why = f"Remaining capacity is {crew_left} crew h and {pump_left} pump h."
            smallest, crew_only_works, pump_only_works = _smallest_change_for_field(
                fid, fields, options, resources, feasible, plan.chosen, plan.total_benefit_inr
            )
            blocked_pump = _outage_blocks_field(fid, options, runs, blocked)
            if smallest is not None:
                if crew_only_works and pump_only_works:
                    binding = "crew_or_pump"
                elif crew_only_works:
                    binding = "crew_only"
                elif pump_only_works:
                    binding = "pump_only"
                else:
                    binding = "both_crew_and_pump"

                ec = smallest["extra_crew_h"]
                ep = smallest["extra_pump_h"]
                act_en = ACTION_EN.get(smallest["action"], smallest["action"])
                act_hi = ACTION_HI.get(smallest["action"], smallest["action"])
                gain = smallest["benefit_gain_inr"]
                gain_en = f" Illustrative benefit changes by {_money(gain)}." if gain >= 0 else ""
                gain_hi = f" अनुमानित लाभ में {_money(gain)} का बदलाव।" if gain >= 0 else ""
                if binding == "crew_only":
                    text_en = (
                        f"Field {fid} is skipped because crew hours are short "
                        f"({crew_left} crew h, {pump_left} pump h left). "
                        f"Smallest change: +{ec} crew h and +{ep} pump h to {act_en} field {fid}.{gain_en}"
                    )
                    text_hi = (
                        f"खेत {fid} छोड़ा गया क्योंकि काम के घंटे कम हैं "
                        f"({crew_left} काम घंटे, {pump_left} पंप घंटे शेष)। "
                        f"सबसे छोटा बदलाव: +{ec} काम घंटे और +{ep} पंप घंटे से खेत {fid} पर {act_hi} का काम जुड़ सकता है।{gain_hi}"
                    )
                elif binding == "pump_only":
                    text_en = (
                        f"Field {fid} is skipped because pump hours are short "
                        f"({crew_left} crew h, {pump_left} pump h left). "
                        f"Adding crew hours alone cannot include field {fid}. "
                        f"Smallest change: +{ec} crew h and +{ep} pump h to {act_en} field {fid}.{gain_en}"
                    )
                    text_hi = (
                        f"खेत {fid} छोड़ा गया क्योंकि पंप के घंटे कम हैं "
                        f"({crew_left} काम घंटे, {pump_left} पंप घंटे शेष)। "
                        f"केवल काम के घंटे बढ़ाने से खेत {fid} नहीं जुड़ सकता। "
                        f"सबसे छोटा बदलाव: +{ec} काम घंटे और +{ep} पंप घंटे से खेत {fid} पर {act_hi} का काम जुड़ सकता है।{gain_hi}"
                    )
                elif binding == "both_crew_and_pump":
                    text_en = (
                        f"Field {fid} is skipped because both crew and pump hours are short "
                        f"({crew_left} crew h, {pump_left} pump h left). "
                        f"Adding crew hours alone or pump hours alone cannot include field {fid}. "
                        f"Smallest change: +{ec} crew h and +{ep} pump h to {act_en} field {fid}.{gain_en}"
                    )
                    text_hi = (
                        f"खेत {fid} छोड़ा गया क्योंकि काम और पंप दोनों के घंटे कम हैं "
                        f"({crew_left} काम घंटे, {pump_left} पंप घंटे शेष)। "
                        f"केवल काम के घंटे या केवल पंप के घंटे बढ़ाने से खेत {fid} नहीं जुड़ सकता। "
                        f"सबसे छोटा बदलाव: +{ec} काम घंटे और +{ep} पंप घंटे से खेत {fid} पर {act_hi} का काम जुड़ सकता है।{gain_hi}"
                    )
                else:
                    text_en = (
                        f"Field {fid} is skipped on capacity ({crew_left} crew h, {pump_left} pump h left). "
                        f"Smallest change: +{ec} crew h and +{ep} pump h to {act_en} field {fid}.{gain_en}"
                    )
                    text_hi = (
                        f"खेत {fid} संसाधन की कमी से छोड़ा गया ({crew_left} काम घंटे, {pump_left} पंप घंटे शेष)। "
                        f"सबसे छोटा बदलाव: +{ec} काम घंटे और +{ep} पंप घंटे से खेत {fid} पर {act_hi} का काम जुड़ सकता है।{gain_hi}"
                    )
            elif blocked_pump:
                binding = "pump_window"
                text_en = (
                    f"Field {fid} is skipped because the pump outage overlaps its required window. "
                    f"Adding crew hours or up to {MAX_EXTRA_HOURS} extra pump h cannot clear that outage."
                )
                text_hi = (
                    f"खेत {fid} छोड़ा गया क्योंकि पंप बंद होने का समय इसकी ज़रूरी अवधि से टकराता है। "
                    f"काम के घंटे या {MAX_EXTRA_HOURS} अतिरिक्त पंप घंटे से भी यह रुकावट नहीं हटती।"
                )
            else:
                binding = "beyond_bound"
                text_en = (
                    f"Field {fid} is skipped ({crew_left} crew h, {pump_left} pump h left). "
                    f"No increase of up to {MAX_EXTRA_HOURS} crew h and {MAX_EXTRA_HOURS} pump h includes it."
                )
                text_hi = (
                    f"खेत {fid} छोड़ा गया ({crew_left} काम घंटे, {pump_left} पंप घंटे शेष)। "
                    f"{MAX_EXTRA_HOURS} काम घंटे और {MAX_EXTRA_HOURS} पंप घंटे बढ़ाने पर भी यह नहीं जुड़ता।"
                )

        out.append(
            {
                "field_id": fid,
                "reason": reason,
                "why": why,
                "binding_constraint": binding,
                "smallest_change": smallest,
                "remaining_crew_h": crew_left,
                "remaining_pump_h": pump_left,
                "text_en": text_en,
                "text_hi": text_hi,
                "explanation_source": "deterministic",
            }
        )
    return out


def validate_explanation(candidate_text, expected_numbers, expected_decisions):
    """Verify a candidate explanation preserves solver numbers, decisions and honesty bounds.

    Returns (True, None) when valid, or (False, reason_code) when rejected.
    """
    if not isinstance(candidate_text, str):
        return False, "not_text"
    cleaned = candidate_text.strip()
    if not cleaned:
        return False, "empty"
    if len(cleaned) > 600:
        return False, "too_long"
    if _FORBIDDEN_CLAIM_RE.search(cleaned):
        return False, "forbidden_claim"

    expected = {_norm_num(str(n)) for n in expected_numbers}
    found = _extract_numbers(cleaned)
    if found != expected:
        return False, "numbers_mismatch"

    lower = cleaned.lower()
    for fid in expected_decisions.get("skipped", ()):
        if re.search(rf"\bfield\s+{re.escape(fid.lower())}\s+(is\s+)?(scheduled|included|completed|done)\b", lower):
            return False, "decision_flipped"
        if re.search(rf"\b{re.escape(fid.lower())}\s+(is\s+)?(scheduled|included|completed|done)\b", lower):
            return False, "decision_flipped"

    action = expected_decisions.get("suggested_action")
    if action == "irrigate" and re.search(r"\bcover\b", lower):
        return False, "action_flipped"
    if action == "cover" and re.search(r"\b(pump|irrigate)\b", lower):
        return False, "action_flipped"

    field_id = expected_decisions.get("field_id")
    if field_id and not re.search(rf"\b{re.escape(field_id.lower())}\b", lower):
        return False, "missing_field"

    return True, None


def resolve_explanation(deterministic_text, expected_numbers, expected_decisions, rewriter=None):
    """Use deterministic text by default; validate any optional rewrite and fall back on failure."""
    if rewriter is None:
        return deterministic_text, {"source": "deterministic", "fallback_reason": None}
    try:
        candidate = rewriter(deterministic_text)
    except Exception:
        return deterministic_text, {"source": "deterministic", "fallback_reason": "rewriter_error"}
    ok, reason = validate_explanation(candidate, expected_numbers, expected_decisions)
    if not ok:
        return deterministic_text, {"source": "deterministic", "fallback_reason": reason}
    return candidate.strip(), {"source": "rewriter", "fallback_reason": None}
