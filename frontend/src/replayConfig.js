// Shared replay settings for the app, story mode and tests.
// Screens of the Night Desk. `short` is the bottom-bar label on phones.
export const TABS = [
  { id: "alert", label: "Frost alert", short: "संदेश / Alert", icon: "farmer" },
  { id: "overview", label: "Overview", short: "आज / Today", icon: "overview" },
  { id: "forecast", label: "Forecast & cutoffs", short: "Weather", icon: "forecast" },
  { id: "fields", label: "Field plan", short: "खेत / Field", icon: "fields" },
  { id: "farmer", label: "Farmer phone", short: "फ़ोन / Phone", icon: "farmer" },
  { id: "community", label: "Community", short: "Village", icon: "community" },
  { id: "report", label: "Dawn report", short: "Report", icon: "report" },
];

// 4 simple farmer-facing bottom tabs; official/detail screens live under "More".
export const NAV_TABS = [
  { id: "alert", hi: "संदेश", en: "Message", icon: "farmer" },
  { id: "fields", hi: "खेत", en: "My field", icon: "fields" },
  { id: "overview", hi: "आज", en: "Today", icon: "overview" },
  { id: "more", hi: "और", en: "More", icon: "more" },
];

export const OFFICIAL_TAB_IDS = new Set(["forecast", "farmer", "community", "report"]);

// Older links used these ids; they still open the matching screen.
const TAB_ALIASES = { "cost-loss": "forecast", dashboard: "community" };

export const REPLAY_TICKS = [
  { iso: "2026-01-14T20:59:00+05:30", chip: "20:59", label: "8:59 PM", short: "8:59 PM · before first report" },
  { iso: "2026-01-14T21:00:00+05:30", chip: "21:00", label: "9:00 PM", short: "9:00 PM · first report" },
  { iso: "2026-01-14T21:15:00+05:30", chip: "21:15", label: "9:15 PM", short: "9:15 PM · start" },
  { iso: "2026-01-14T22:00:00+05:30", chip: "22:00", label: "10:00 PM", short: "10:00 PM · reminders" },
  { iso: "2026-01-15T00:00:00+05:30", chip: "00:00", label: "12:00 AM", short: "12:00 AM · midnight update" },
  { iso: "2026-01-15T03:00:00+05:30", chip: "03:00", label: "3:00 AM", short: "3:00 AM · coldest hour check" },
  { iso: "2026-01-15T05:00:00+05:30", chip: "05:00", label: "5:00 AM", short: "5:00 AM · dawn" },
  { iso: "2026-01-15T08:00:00+05:30", chip: "08:00", label: "8:00 AM", short: "8:00 AM · morning review" },
];

// The one farm with its own fields. Its nightly check drives the alert.
export const FARM = { farmId: "farm-F07", farmerId: "F07" };

export const FARMER_PROFILES = [
  { farmerId: "F07", label: "Sita (F07) · Potato · Market" },
  { farmerId: "F08", label: "Mohan (F08) · Mustard (Demo placeholder) · North fields" },
  { farmerId: "F09", label: "Geeta (F09) · Wheat · Market" },
];


// Read a shared view from the address, e.g. ?at=03:00&tab=community. Unknown values are ignored.
// Links only choose what to show; they never write to the replay.
export function linkedView(search) {
  const params = new URLSearchParams(search);
  const tick = REPLAY_TICKS.findIndex(t => t.chip === params.get("at"));
  const wanted = TAB_ALIASES[params.get("tab")] ?? params.get("tab");
  const tab = wanted === "more" ? "more" : (TABS.find(t => t.id === wanted)?.id ?? null);
  return { tickIndex: tick < 0 ? null : tick, tab };
}
