// Coordinator screen labels in English and draft Hindi (N08).
// The Hindi has NOT been reviewed by a fluent speaker. Generated sentences (next-action titles
// and reasons, engine reasons) stay in English.
export const LABELS = {
  en: {
    toggle: "हिंदी (draft)",
    draftNote: "",
    alertsConfirmed: "alerts confirmed",
    farmersConfirmed: "farmers confirmed",
    confirmations: "Confirmations",
    kpiConfirmed: "Confirmed", kpiConfirmedOf: "{n} of {m}", kpiConfirmedSub: "tapped Done",
    kpiWaiting: "Still waiting", kpiWaitingSub: "no Done yet",
    kpiFlagged: "Flagged for a call", kpiFlaggedSub: "after the reminder",
    awaiting: "{n} awaiting confirmation",
    screened: "{n} farmers screened · {m} outside the alert list",
    pending: "{n} pending",
    reminded: "{n} reminded",
    flagged: "{n} flagged",
    followUpNeeded: "Coordinator follow-up needed",
    noReplyFrom: "No reply after the reminder from {names}.",
    followUpQueue: "Follow-up queue",
    noOutstanding: "No outstanding alerts.",
    hint_FLAGGED: "Check in directly",
    hint_REMINDED: "Awaiting reply after reminder",
    hint_PENDING: "Awaiting first reply",
    history: "Simulated alert history",
    historyNote: "Fictional outcomes for the demo. A farmer’s reply only confirms they reviewed the advice.",
    outcome_false_alarm: "False alarm",
    outcome_correct_alert: "Correct alert",
    whyNot: "Why not alerted? ({n} screened in this replay)",
    whyNotNote: "These profiles were screened against the forecast and stayed below their crop alert rule.",
    nextActions: "Next actions for the coordinator",
    nextActionsNote: "Ordered by fixed rules shown with each item. Suggestions only; nothing is sent.",
    callList: "Call list · {n} to reach",
    showList: "Show list",
    hideList: "Hide list",
    printList: "Print call list",
    callMeta: "Simulated replay · {time} · names and zones only, no contact details",
    colFarmer: "Farmer",
    colZone: "Zone",
    colWhy: "Why",
    colReached: "Reached?",
    colTime: "Time",
    why_FLAGGED: "No reply after reminder",
    why_REMINDED: "Reminder sent, no reply yet",
    why_SENT: "Alert sent, no reply yet",
  },
  hi: {
    toggle: "English",
    draftNote: "मसौदा अनुवाद: किसी हिंदी भाषी समीक्षक ने अभी इसकी जाँच नहीं की है। नियमों से बने वाक्य अंग्रेज़ी में हैं।",
    alertsConfirmed: "चेतावनियों की पुष्टि हुई",
    farmersConfirmed: "किसानों ने पुष्टि की",
    confirmations: "पुष्टि",
    kpiConfirmed: "पुष्टि हुई", kpiConfirmedOf: "{m} में से {n}", kpiConfirmedSub: "हो गया दबाया",
    kpiWaiting: "अभी बाकी", kpiWaitingSub: "हो गया नहीं दबाया",
    kpiFlagged: "कॉल करना है", kpiFlaggedSub: "याद दिलाने के बाद",
    awaiting: "{n} की पुष्टि बाकी",
    screened: "{n} किसानों की जाँच हुई · {m} चेतावनी सूची से बाहर",
    pending: "{n} लंबित",
    reminded: "{n} को याद दिलाया",
    flagged: "{n} चिह्नित",
    followUpNeeded: "समन्वयक को संपर्क करना है",
    noReplyFrom: "याद दिलाने के बाद भी जवाब नहीं आया: {names}।",
    followUpQueue: "संपर्क सूची",
    noOutstanding: "कोई चेतावनी बाकी नहीं है।",
    hint_FLAGGED: "सीधे संपर्क करें",
    hint_REMINDED: "याद दिलाने के बाद जवाब का इंतज़ार",
    hint_PENDING: "पहले जवाब का इंतज़ार",
    history: "पिछली चेतावनियाँ (काल्पनिक)",
    historyNote: "डेमो के लिए काल्पनिक नतीजे। किसान का जवाब सिर्फ़ यह बताता है कि उसने सलाह देख ली।",
    outcome_false_alarm: "झूठी चेतावनी",
    outcome_correct_alert: "सही चेतावनी",
    whyNot: "चेतावनी क्यों नहीं? (इस रीप्ले में {n} की जाँच हुई)",
    whyNotNote: "इन किसानों की फ़सल इस पूर्वानुमान में चेतावनी के नियम से नीचे रही।",
    nextActions: "समन्वयक के अगले काम",
    nextActionsNote: "हर काम के साथ उसका तय नियम लिखा है। ये सिर्फ़ सुझाव हैं; कुछ भेजा नहीं जाता।",
    callList: "कॉल सूची · {n} से संपर्क करना है",
    showList: "सूची दिखाएँ",
    hideList: "सूची छिपाएँ",
    printList: "कॉल सूची छापें",
    callMeta: "काल्पनिक रीप्ले · {time} · सिर्फ़ नाम और क्षेत्र, संपर्क जानकारी नहीं",
    colFarmer: "किसान",
    colZone: "क्षेत्र",
    colWhy: "कारण",
    colReached: "संपर्क हुआ?",
    colTime: "समय",
    why_FLAGGED: "याद दिलाने के बाद भी जवाब नहीं",
    why_REMINDED: "याद दिलाया, अभी जवाब नहीं",
    why_SENT: "चेतावनी भेजी, अभी जवाब नहीं",
  },
};

export function label(lang, key, vars = {}) {
  const text = LABELS[lang]?.[key] ?? LABELS.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ""));
}

const KEY = "pehle.coordLang";
export function readLang(storage = globalThis.sessionStorage) {
  try { return storage?.getItem(KEY) === "hi" ? "hi" : "en"; } catch { return "en"; }
}
export function writeLang(lang, storage = globalThis.sessionStorage) {
  try { storage?.setItem(KEY, lang); } catch { /* the toggle still works for this view */ }
}
