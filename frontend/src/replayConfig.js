// Shared replay settings for the app, story mode and tests.
// Screens of the Night Desk. `short` is the bottom-bar label on phones.
export const TABS = [
  { id: "overview", label: "Overview", short: "Overview", icon: "overview" },
  { id: "forecast", label: "Forecast & cutoffs", short: "Forecast", icon: "forecast" },
  { id: "fields", label: "Field plan", short: "Fields", icon: "fields" },
  { id: "farmer", label: "Farmer phone", short: "Farmer", icon: "farmer" },
  { id: "community", label: "Community", short: "Community", icon: "community" },
  { id: "dispatch", label: "Dispatch", short: "Dispatch", icon: "dispatch" },
  { id: "report", label: "Dawn report", short: "Report", icon: "report" },
];

// Older links used these ids; they still open the matching screen.
const TAB_ALIASES = { "cost-loss": "forecast", dashboard: "community" };

export const REPLAY_TICKS = [
  { iso: "2026-01-14T20:59:00+05:30", chip: "20:59", short: "20:59 IST · before the first forecast" },
  { iso: "2026-01-14T21:00:00+05:30", chip: "21:00", short: "21:00 IST · first forecast" },
  { iso: "2026-01-14T21:15:00+05:30", chip: "21:15", short: "21:15 IST · start" },
  { iso: "2026-01-14T22:00:00+05:30", chip: "22:00", short: "22:00 IST · reminders" },
  { iso: "2026-01-15T00:00:00+05:30", chip: "00:00", short: "00:00 IST · fourth model arrives" },
  { iso: "2026-01-15T03:00:00+05:30", chip: "03:00", short: "03:00 IST · forecast revised" },
  { iso: "2026-01-15T05:00:00+05:30", chip: "05:00", short: "05:00 IST · dawn" },
];

export const FARMER_PROFILES = [
  { farmerId: "F07", label: "Sita (F07) · Potato · Market" },
  { farmerId: "F08", label: "Mohan (F08) · Mustard (Demo placeholder) · North fields" },
  { farmerId: "F09", label: "Geeta (F09) · Wheat · Market" },
];

export const ROLES = ["V1", "V2", "C1"];

// Read a shared view from the address, e.g. ?at=03:00&tab=dispatch. Unknown values are ignored.
// Links only choose what to show; they never write to the replay.
export function linkedView(search) {
  const params = new URLSearchParams(search);
  const tick = REPLAY_TICKS.findIndex(t => t.chip === params.get("at"));
  const wanted = TAB_ALIASES[params.get("tab")] ?? params.get("tab");
  const tab = TABS.find(t => t.id === wanted)?.id ?? null;
  return { tickIndex: tick < 0 ? null : tick, tab };
}
