// Nine beats for a guided judge walkthrough (rehearsable under 3 minutes).
// Beats only navigate; they never submit writes.
// `focus` names the panel the presenter rail highlights; `cue` is the one thing to do or point at.
export const STORY = [
  {
    id: "intro",
    title: "One farm, one pump",
    tick: "2026-01-14T21:00:00+05:30",
    tab: "alert",
    farmerId: "F07",
    focus: "alert",
    durationSec: 15,
    cue: "Introduce Sita’s three fields and simulated replay",
    caption: "Sita has three fields sharing one diesel pump on a simulated cold night. " +
      "Everything in this replay is synthetic and never sends real alerts.",
  },
  {
    id: "who-first",
    title: "Is there frost risk tonight?",
    tick: "2026-01-14T21:15:00+05:30",
    tab: "overview",
    farmerId: "F07",
    focus: "decisions",
    durationSec: 15,
    cue: "Point at the risk and the danger level",
    caption: "One simulated forecast. A single cold alarm ignores what is growing. " +
      "Pehle checks the crop and its stage, and alerts only when the score passes that crop’s cutoff.",
  },
  {
    id: "advisory",
    title: "Sita’s Hindi advisory",
    tick: "2026-01-14T21:15:00+05:30",
    tab: "farmer",
    farmerId: "F07",
    focus: "phone",
    durationSec: 15,
    cue: "Show the Hindi message and Done confirmation",
    caption: "Sita reads or hears the advisory in Hindi and taps Done. " +
      "Done records that she reviewed it. It says nothing about crop damage.",
  },
  {
    id: "follow-up",
    title: "Follow-up at midnight",
    tick: "2026-01-15T00:00:00+05:30",
    tab: "community",
    farmerId: "F07",
    focus: "follow-up",
    durationSec: 15,
    cue: "Show who still needs a call",
    caption: "Unanswered alerts got one in-app reminder at 22:00 and are flagged for the coordinator at midnight.",
  },
  {
    id: "field-plan",
    title: "Which field gets the pump?",
    tick: "2026-01-15T00:00:00+05:30",
    tab: "fields",
    farmerId: "F07",
    focus: "fields",
    durationSec: 20,
    cue: "Point out which field runs first and which field waits",
    caption: "The estimated run needs six pump hours. With limited hours, the solver shows which field acts first, which waits, and why.",
  },
  {
    id: "pump-outage",
    title: "Pump outage & revision",
    tick: "2026-01-15T00:00:00+05:30",
    tab: "fields",
    farmerId: "F07",
    focus: "outage",
    durationSec: 20,
    cue: "Preview or apply a 01:00–03:00 pump outage and compare plans",
    caption: "When the pump is unavailable for two hours, Pehle keeps completed work, preserves split pump windows across edits, and replans the rest.",
  },
  {
    id: "changed",
    title: "Revised schedule overnight",
    tick: "2026-01-15T03:00:00+05:30",
    tab: "forecast",
    farmerId: "F07",
    focus: "ladder",
    durationSec: 15,
    cue: "Walk the cutoff ladder from 21:00 to 03:00",
    caption: "Each forecast capture moved the scores and deadlines. Sita’s potatoes crossed at 21:00 using the cost-loss cutoff.",
  },
  {
    id: "dawn",
    title: "Dawn report",
    tick: "2026-01-15T05:00:00+05:30",
    tab: "report",
    farmerId: "F07",
    focus: "report",
    durationSec: 15,
    cue: "Read the dawn report and timeline",
    caption: "By 05:00 every window has closed. The night report reconciles replies, schedule changes, and follow-up needs.",
  },
  {
    id: "morning-review",
    title: "Morning review",
    tick: "2026-01-15T08:00:00+05:30",
    tab: "fields",
    farmerId: "F07",
    focus: "morning",
    durationSec: 15,
    cue: "Show visible-only observation notes and printable report",
    caption: "At 08:00 Sita records visible field changes only — never a frost diagnosis — and keeps a printable simulated record.",
  },
];

export function storyTotalSeconds(beats = STORY) {
  return beats.reduce((sum, beat) => sum + (beat.durationSec ?? 0), 0);
}

const IGNORED_TAGS = new Set(["INPUT", "SELECT", "TEXTAREA"]);

export function storyKeyStep(event, index, total = STORY.length, disabled = false) {
  if (disabled || !event || event.defaultPrevented) return null;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const tag = event.target?.tagName?.toUpperCase?.();
  if (IGNORED_TAGS.has(tag) || event.target?.isContentEditable) return null;
  if (event.key === "ArrowRight" && index < total - 1) return index + 1;
  if (event.key === "ArrowLeft" && index > 0) return index - 1;
  return null;
}
