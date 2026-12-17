// Six beats for a guided walkthrough. Beats only navigate; they never submit writes.
export const STORY = [
  {
    id: "who-first",
    title: "Who acts first?",
    tick: "2026-01-14T21:15:00+05:30",
    tab: "cost-loss",
    farmerId: "F07",
    role: "V1",
    caption: "One simulated forecast. A single cold alarm would alert everyone at 21:00. " +
      "Pehle gives each action its own cutoff, so the farmer, shelter and volunteers act at different times.",
  },
  {
    id: "advisory",
    title: "Sita’s Hindi advisory",
    tick: "2026-01-14T21:15:00+05:30",
    tab: "farmer",
    farmerId: "F07",
    role: "V1",
    caption: "Sita reads or hears the advisory in Hindi and taps Done. " +
      "Done records that she reviewed it. It says nothing about crop damage.",
  },
  {
    id: "follow-up",
    title: "Follow-up at midnight",
    tick: "2026-01-15T00:00:00+05:30",
    tab: "dashboard",
    farmerId: "F07",
    role: "V1",
    caption: "Unanswered alerts got one in-app reminder at 22:00 and are flagged for the coordinator at midnight.",
  },
  {
    id: "shortage",
    title: "Blanket shortage",
    tick: "2026-01-15T00:00:00+05:30",
    tab: "dispatch",
    farmerId: "F07",
    role: "C1",
    caption: "The shelter cutoff crosses at midnight. Shelters need 27 more blankets, collection points hold 15, " +
      "and the plan keeps the remaining 12 visible.",
  },
  {
    id: "race",
    title: "Two volunteers, one bundle",
    tick: "2026-01-15T03:00:00+05:30",
    tab: "dispatch",
    farmerId: "F07",
    role: "V1",
    caption: "The pickup window opens at 03:00. Race Isha and Kabir for B1: one conditional transaction succeeds, " +
      "the other is refused and offered another bundle.",
  },
  {
    id: "dawn",
    title: "Dawn",
    tick: "2026-01-15T05:00:00+05:30",
    tab: "cost-loss",
    farmerId: "F07",
    role: "V1",
    caption: "By 05:00 every window has closed. The timeline shows the whole night, and the night report lists who acted when, who still needs a visit and how many blankets are still short. People, weather and outcomes in this replay are simulated.",
  },
];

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
