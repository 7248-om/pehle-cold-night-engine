// What goes into the PDF reports, in plain words and the reader's language. No ids or system fields.
import { ACTIONS, POSITIONS, dated, rupees, time12, when } from "./liveApi.js";
import { cropName, eventName } from "./hindi.js";
import { outcomes, strategies } from "./planWords.js";

const ROLE = { admin: ["Admin", "एडमिन"], coordinator: ["Coordinator", "समन्वयक"], farmer: ["Farmer", "किसान"] };
const STATUS = { active: ["Active", "सक्रिय"], pending: ["Waiting for approval", "मंज़ूरी बाकी"], disabled: ["Disabled", "बंद"], rejected: ["Rejected", "अस्वीकृत"] };
const speak = lang => (en, hi) => (lang === "hi" ? hi : en);
const footer = say => say("Pehle · Advice is guidance only. Check with your local agriculture office.", "पहले · सलाह केवल मार्गदर्शन है। स्थानीय कृषि कार्यालय से भी पूछें।");
const made = (say, at) => say(`Made on ${dated(at)} (India time)`, `${dated(at)} को बनाई गई (भारतीय समय)`);
const practice = (say, on) => on ? say(" (practice)", " (अभ्यास)") : "";

// One person's own records, from /me/export. `villages` maps id to name.
export function myReport(data, villages, lang) {
  const say = speak(lang), { profile } = data;
  const farmName = id => data.farms.find(f => f.farm_id === id)?.name ?? "—";
  const fieldName = (farmId, id) => data.farms.find(f => f.farm_id === farmId)?.fields.find(f => f.field_id === id)?.name;
  const sections = [{ title: say("About you", "आपके बारे में"), pairs: [
    [say("Name", "नाम"), profile.name], [say("Email", "ईमेल"), profile.email], [say("Role", "भूमिका"), say(...ROLE[profile.role])],
    ...(profile.village_ids?.length ? [[say("Village", "गाँव"), profile.village_ids.map(v => villages[v] || "—").join(", ")]] : []),
    [say("Language", "भाषा"), profile.language === "hi" ? "हिन्दी" : "English"],
    [say("Joined", "जुड़े"), dated(profile.created_at)], [say("Data notice accepted", "सूचना स्वीकार की"), dated(profile.consent?.at)]] }];

  for (const farm of data.farms) sections.push({ title: say(`Farm: ${farm.name}`, `खेत: ${farm.name}`),
    note: [villages[farm.village_id], say(`Help on a cold night: ${farm.resources?.crew_hours ?? 0} work hours, ${farm.resources?.pump_hours ?? 0} pump hours`,
      `ठंडी रात में मदद: ${farm.resources?.crew_hours ?? 0} काम के घंटे, ${farm.resources?.pump_hours ?? 0} पंप के घंटे`)].filter(Boolean).join(" · "),
    table: { head: [say("Field", "खेत"), say("Crop", "फसल"), say("Position", "स्थान"), say("Acres", "एकड़"), say("Crop value (your estimate)", "फसल का मूल्य (आपका अनुमान)")], widths: [3, 3, 2, 1.1, 2.4],
      rows: farm.fields.map(f => [f.name, cropName(f.crop, f.stage, lang), say(...POSITIONS[f.position]), String(f.area_acres), rupees(f.value_inr)]) } });

  if (data.farms.length || data.nights.length) {
    const alerts = data.nights.filter(n => n.alert).sort((a, b) => b.night.localeCompare(a.night));
    sections.push({ title: say("Frost alerts", "पाले की चेतावनियाँ"),
      note: say(`Nights checked: ${data.nights.length}. Nights with an alert: ${alerts.length}.`, `जाँची गई रातें: ${data.nights.length}। चेतावनी वाली रातें: ${alerts.length}।`),
      empty: say("No frost alerts so far.", "अब तक पाले की कोई चेतावनी नहीं।"),
      table: { head: [say("Night", "रात"), say("Farm", "खेत"), say("Fields at risk", "खतरे वाले खेत"), say("Frost from", "पाला कब से"), say("You read it", "आपने पढ़ी")], widths: [2, 2, 3, 1.5, 2.2],
        rows: alerts.map(n => [n.night + practice(say, n.alert.simulated), farmName(n.farm_id), (n.alert.fields || []).join(", "), time12(n.alert.first_frost),
          n.alert.opened_at ? when(n.alert.opened_at) : say("Not read", "नहीं पढ़ी")]) } });
    const plans = [...(data.work || [])].sort((a, b) => b.night.localeCompare(a.night));
    sections.push({ title: say("Your plans and work", "आपकी योजनाएँ और काम"), empty: say("No plans saved so far.", "अब तक कोई योजना नहीं सहेजी।"),
      table: { head: [say("Night", "रात"), say("Farm", "खेत"), say("Plan", "योजना"), say("Work", "काम")], widths: [2, 2, 2, 5],
        rows: plans.map(p => [p.night + practice(say, p.simulated), farmName(p.farm_id), say(...(strategies[p.strategy] || strategies.no_more_work)),
          p.tasks.map(t => `${say(...ACTIONS[t.action])}: ${t.name} (${t.done_at ? say(`done ${when(t.done_at)}`, `${when(t.done_at)} को पूरा`) : say("not marked done", "पूरा दर्ज नहीं")})`).join("\n")
            || say("No work in this plan", "इस योजना में कोई काम नहीं")]) } });
    const seen = plans.filter(p => p.observed_at);
    if (seen.length) sections.push({ title: say("Morning checks", "सुबह की जाँच"),
      note: say("What you saw. It does not show the cause or the amount of any loss.", "जो आपने देखा। इससे नुकसान का कारण या मात्रा तय नहीं होती।"),
      table: { head: [say("Night", "रात"), say("Farm", "खेत"), say("What you saw", "आपने क्या देखा")], widths: [2, 2, 6],
        rows: seen.map(p => [p.night + practice(say, p.simulated), farmName(p.farm_id), p.fields.map(f => `${f.name}: ${say(...(outcomes[p.observations?.[f.field_id]] || outcomes.unseen))}`).join("\n")]) } });
    if (data.photos.length) sections.push({ title: say("Crop photos", "फसल की फोटो"), note: say("The pictures themselves are in the app under My farm.", "फोटो ऐप में “मेरा खेत” में हैं।"),
      table: { head: [say("Added", "जोड़ी गई"), say("Farm", "खेत"), say("Field", "खेत का हिस्सा"), say("Note", "टिप्पणी")], widths: [2, 2, 2, 4],
        rows: data.photos.map(p => [when(p.uploaded_at), farmName(p.farm_id), fieldName(p.farm_id, p.field_id) || say("Whole farm", "पूरा खेत"), p.caption]) } });
  }
  if (profile.role !== "farmer") sections.push({ title: say("What you did", "आपने क्या किया"), note: say("Your latest 60 actions.", "आपके पिछले 60 काम।"),
    empty: say("Nothing yet.", "अभी कुछ नहीं।"),
    table: { head: [say("When", "कब"), say("Action", "काम")], widths: [2, 6],
      rows: data.activity.filter(a => a.actor === profile.user_id).slice(-60).reverse().map(a => [when(a.at), eventName(a.action, lang)]) } });
  return { title: say("My Pehle report", "मेरी पहले रिपोर्ट"), subtitle: `${profile.name} · ${made(say, data.generated_at)}`, sections, footer: footer(say) };
}

// What staff need on paper: tonight's farms, who to call, people and places. Emails are left out on purpose.
export function tonightReport({ board, users, villages, zones }, lang, now = new Date().toISOString()) {
  const say = speak(lang), place = Object.fromEntries(villages.map(v => [v.village_id, v.name]));
  const { counts, farms, night } = board;
  const calls = farms.filter(f => f.alert?.status === "active" && !f.alert.opened_at);
  const state = f => f.status === "not_checked" ? say("Not checked", "जाँच नहीं हुई") : f.status === "no_forecast" ? say("No forecast", "पूर्वानुमान नहीं")
    : (f.at_risk ? say("Frost risk", "पाले का खतरा") : say("Clear", "ठीक")) + practice(say, f.simulated);
  const order = { pending: 0, active: 1, disabled: 2, rejected: 3 };
  return { title: say("Tonight report", "आज रात की रिपोर्ट"), subtitle: `${say("Night of", "रात")} ${night} · ${made(say, now)}`,
    note: farms.some(f => f.simulated) ? say("Some alerts below come from practice weather. They are not real warnings.", "नीचे कुछ चेतावनियाँ अभ्यास मौसम की हैं। वे असली चेतावनी नहीं हैं।") : "",
    footer: footer(say), sections: [
      { title: say("Summary", "सारांश"), pairs: [[say("Farms", "खेत"), String(counts.farms)], [say("At risk tonight", "आज रात खतरे में"), String(counts.at_risk)],
        [say("Alerts", "चेतावनियाँ"), String(counts.alerts)], [say("Read by farmers", "किसानों ने पढ़ी"), String(counts.opened)],
        [say("Not checked", "जाँच नहीं हुई"), String(counts.not_checked)], [say("Registrations waiting", "पंजीकरण बाकी"), String(counts.requests)]] },
      { title: say("Alert not read yet", "चेतावनी अभी नहीं पढ़ी"), empty: say("Nobody. Every active alert has been read.", "कोई नहीं। हर चालू चेतावनी पढ़ी जा चुकी है।"),
        table: { head: [say("Farmer", "किसान"), say("Farm", "खेत"), say("Village", "गाँव"), say("Frost from", "पाला कब से")], widths: [3, 3, 2, 2],
          rows: calls.map(f => [f.owner, f.name, place[f.village_id], time12(f.alert.first_frost)]) } },
      { title: say("All farms tonight", "आज रात सभी खेत"), empty: say("No farms yet.", "अभी कोई खेत नहीं।"),
        table: { head: [say("Farm", "खेत"), say("Farmer", "किसान"), say("Village", "गाँव"), say("Tonight", "आज रात"), say("Alert", "चेतावनी")], widths: [2.4, 2.4, 2, 2.6, 2.6],
          rows: farms.map(f => [f.name, f.owner, place[f.village_id], state(f), !f.alert ? "—" : f.alert.opened_at ? say(`Read ${time12(f.alert.opened_at)}`, `${time12(f.alert.opened_at)} पर पढ़ी`) : say("Not read", "नहीं पढ़ी")]) } },
      { title: say("People", "लोग"), table: { head: [say("Name", "नाम"), say("Role", "भूमिका"), say("Village", "गाँव"), say("Status", "स्थिति")], widths: [3, 2, 3, 2.4],
        rows: [...users].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name)).map(u => [u.name, say(...ROLE[u.role]), u.village_ids.map(v => place[v] || "—").join(", "),
          say(...STATUS[u.status]) + (u.status === "active" && !u.consent?.version ? say(" · not signed in yet", " · अभी साइन इन नहीं") : "")]) } },
      { title: say("Villages and weather", "गाँव और मौसम"), empty: say("No weather zones yet.", "अभी कोई मौसम क्षेत्र नहीं।"),
        table: { head: [say("Village", "गाँव"), say("Weather zone", "मौसम क्षेत्र"), say("Weather used", "कौन सा मौसम"), say("Last forecast", "पिछला पूर्वानुमान")], widths: [2.4, 3, 2.4, 2.6],
          rows: zones.map(z => [place[z.village_id], z.name, z.weather === "practice" ? say("Practice", "अभ्यास") : say("Real", "असली"), when(z.forecast?.latest_fetched_at)]) } }] };
}

export const fileName = (kind, at = new Date()) => `pehle-${kind}-${at.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}.pdf`;
