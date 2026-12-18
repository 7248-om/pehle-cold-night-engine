// Plain-language bilingual copy (Hindi first, short English second) and 12-hour time helpers.

export const CROP_META = {
  potato: { icon: "🥔", hi: "आलू", en: "Potato" },
  mustard: { icon: "🌼", hi: "सरसों", en: "Mustard" },
  wheat: { icon: "🌾", hi: "गेहूँ", en: "Wheat" },
};

export const FARMER_DISPLAY = {
  F07: { nameHi: "सीता", nameEn: "Sita", crop: "potato", placeEn: "Market", placeHi: "बाज़ार" },
  F08: { nameHi: "मोहन", nameEn: "Mohan", crop: "mustard", placeEn: "North fields", placeHi: "उत्तरी खेत" },
  F09: { nameHi: "गीता", nameEn: "Geeta", crop: "wheat", placeEn: "Market", placeHi: "बाज़ार" },
};

const time12Fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const dateShortFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
});

export function formatTime12(iso) {
  if (!iso) return "—";
  const cleaned = String(iso).replace(/(\.\d{3})\d+/, "$1");
  return time12Fmt.format(new Date(cleaned));
}

export function formatDateShort(iso) {
  if (!iso) return "—";
  const cleaned = String(iso).replace(/(\.\d{3})\d+/, "$1");
  return dateShortFmt.format(new Date(cleaned));
}

export function formatNightTime(iso) {
  if (!iso) return "—";
  return `${formatDateShort(iso)} · ${formatTime12(iso)}`;
}

// Map existing engine forecast / field data to one instant 3-level signal for farmers.
export function dangerBannerState(forecast, fieldData) {
  if (!forecast) {
    return {
      level: "pending",
      emoji: "🌙",
      hi: "रात 9:00 बजे मौसम रिपोर्ट आएगी",
      en: "First weather report arrives at 9:00 PM",
    };
  }
  const farmer = forecast.decisions?.find(d => d.audience === "farmer");
  const hasFieldFrost = Boolean(fieldData?.fields?.some(f => f.windows?.length > 0));
  const high = forecast.risk_level === "HIGH" || forecast.p_event > 0.5 || (forecast.p_event >= 0.5 && hasFieldFrost);

  if (high) {
    return {
      level: "danger",
      emoji: "🔴",
      hi: "पाला आ सकता है – अभी फसल ढकें",
      en: "Frost likely – cover crops now",
    };
  }
  if (forecast.risk_level === "WATCH" || farmer?.timing_state === "OPEN" || hasFieldFrost) {
    return {
      level: "warn",
      emoji: "🟡",
      hi: "ध्यान रखें · फसल की जाँच करें",
      en: "Be ready · check sensitive crops",
    };
  }
  return {
    level: "safe",
    emoji: "🟢",
    hi: "आज रात सुरक्षित",
    en: "Safe tonight",
  };
}

export function fieldOutcomeSummary(field) {
  if (!field) return null;
  const meta = CROP_META[field.crop] || { icon: "🌱", hi: field.crop, en: field.crop };
  if (field.run) {
    const hrs = field.run.hours;
    const hrWordEn = hrs === 1 ? "hour" : "hours";
    if (field.start_passed) {
      return {
        icon: meta.icon,
        hi: `${meta.hi} के लिए समय शुरू हो चुका है · ${hrs} घंटे पंप चलाएँ`,
        en: `Time to protect ${meta.en.toLowerCase()} has started. Run pump ${hrs} ${hrWordEn}.`,
        windowText: `${formatTime12(field.run.start)} – ${formatTime12(field.run.stop)}`,
      };
    }
    return {
      icon: meta.icon,
      hi: `आज रात ${meta.hi} ढकें · ${hrs} घंटे पंप चलाएँ`,
      en: `Cover ${meta.en.toLowerCase()} tonight. Run pump ${hrs} ${hrWordEn}.`,
      windowText: `${formatTime12(field.run.start)} – ${formatTime12(field.run.stop)}`,
    };
  }
  if (field.windows?.length > 0) {
    return {
      icon: meta.icon,
      hi: `आज रात ${meta.hi} पर ध्यान रखें`,
      en: `Watch ${meta.en.toLowerCase()} tonight. No pump run scheduled.`,
      windowText: field.windows.map(w => `${formatTime12(w.from)} – ${formatTime12(w.to)}`).join(", "),
    };
  }
  return {
    icon: meta.icon,
    hi: `आज रात ${meta.hi} सुरक्षित है`,
    en: `No frost protection needed for ${meta.en.toLowerCase()} tonight.`,
    windowText: null,
  };
}

export const UI_LANG_KEY = "pehle.uiLang";

export function readUiLang(storage = globalThis.sessionStorage, search = "") {
  try {
    const param = new URLSearchParams(search).get("lang");
    if (param === "en" || param === "hi") return param;
  } catch { /* ignore invalid search */ }
  try {
    const saved = storage?.getItem(UI_LANG_KEY);
    if (saved === "en" || saved === "hi") return saved;
  } catch { /* sessionStorage optional */ }
  return "hi";
}

export function writeUiLang(lang, storage = globalThis.sessionStorage) {
  try { storage?.setItem(UI_LANG_KEY, lang === "en" ? "en" : "hi"); } catch { /* ignore */ }
}

export function englishAlertText(alert, cropKey) {
  if (!alert) return "";
  const crop = CROP_META[cropKey]?.en.toLowerCase() || "crops";
  const time = formatTime12(alert.action_by);
  const isPractice = String(alert.text || "").includes("अभ्यास");
  const prefix = isPractice ? "Practice alert: " : "";
  return `${prefix}Frost could harm young ${crop} leaves tonight. Check local agriculture advice before ${time}. Tap Done only after finishing.`;
}

export const UI_TEXT = {
  hi: {
    brandTitle: "पहले · Pehle",
    demoPill: "डेमो · असली नहीं",
    demoNote: "यह गाँव, मौसम रिपोर्ट और चेतावनी का डेमो है। किसानों के साथ जाँचा गया नहीं है।",
    demoBtn: "डेमो",
    skipToContent: "मुख्य भाग पर जाएँ",
    backToMore: "और पर वापस",
    languageTitle: "भाषा चुनें",
    languageHint: "पूरे ऐप को हिन्दी या अंग्रेज़ी में देखें।",
    alertsLabel: "चेतावनी",
    alertsForecast: "मौसम आधारित",
    alertsPractice: "अभ्यास (सभी खुले)",
    storyTour: "मार्गदर्शन",
    storyOn: "मार्गदर्शन चालू",
    resetDemo: "रीसेट करें",
    timeLabel: "समय:",
    nightBars: "रात के बार",
    hideNightBars: "बार छिपाएँ",
    reportAge: "रिपोर्ट समय",
    updatedAt: "अद्यतन {time}",
    earlierNotice: "आप पिछला समय देख रहे हैं। काम करने के लिए {time} या बाद में आएँ।",
    backToTime: "{time} पर जाएँ",
    beforeFirstReport: "रात 9:00 बजे रिपोर्ट आएगी",
    firstReportAt9: "पहली मौसम रिपोर्ट रात 9:00 बजे आएगी",
    goTo9pm: "9:00 PM पर जाएँ",
    noFrostYet: "अभी पाले की चेतावनी नहीं है। आगे देखने के लिए ऊपर डेमो बटन खोलें।",
    overviewTitle: "आज रात क्या करना है?",
    overviewEyebrow: "{time} · खंडौली",
    overviewLede: "पाले का खतरा हर फसल के लिए अलग होता है। यहाँ आपकी फसल का हाल देखें।",
    farmerCtaTitle: "किसान संदेश तैयार है",
    farmerCtaBody: "संदेश पढ़ें या सुनें।",
    openMessage: "संदेश खोलें",
    whyFarmer: "पाले से फसल खराब होती है · सबसे पहले बताया जाता है।",
    startedAt: "शुरू {time}",
    notNeededYet: "अभी ज़रूरत नहीं",
    scoreWord: "जोखिम",
    dangerLevelWord: "खतरे की सीमा",
    villageNowTitle: "गाँव की स्थिति",
    kpiReplied: "किसानों ने जवाब दिया",
    kpiTappedDone: "हो गया दबाया",
    kpiNeedCall: "कॉल करना है",
    kpiNoReply: "अभी जवाब नहीं",
    overviewDetails: "विवरण: रात के सभी चरण व समय रेखा",
    stepDone: "पूरा",
    stepOpen: "खुला",
    stepAttention: "कॉल करें",
    stepWaiting: "प्रतीक्षा",
    fieldTitle: "मेरा खेत",
    fieldSub: "आज रात हर फसल के लिए आसान योजना।",
    fieldLoading: "खेत की योजना लोड हो रही है…",
    fieldNoReport: "{time} पर अभी कोई रिपोर्ट नहीं है",
    timeWindowLabel: "समय:",
    fuelSavedNote: "पूरी रात पंप चलाने से ~{liters} लीटर ईंधन बचेगा।",
    fieldDetails: "विवरण व चार्ट",
    playSafe: "सुरक्षित रहें",
    playSafeHint: "थोड़ा कम खतरा होने पर भी पहले से चेतावनी दें।",
    notesAndLimits: "नोट्स व सीमाएँ",
    farmerTitle: "किसान संदेश",
    farmerSub: "संदेश पढ़ें या सुनें, फिर नीचे हो गया दबाएँ।",
    switchFarmer: "किसान बदलें",
    moreStatusDetails: "अधिकारियों के लिए · स्थिति और जवाब विवरण",
    replyWindow: "जवाब का समय",
    farmerAndCrop: "किसान व फसल",
    alertClearedTitle: "आज रात खतरा टल गया",
    alertClearedBody: "मौसम सुधर गया है। अब किसी काम की ज़रूरत नहीं है।",
    noAlertForFarmer: "{name} · अभी कोई संदेश नहीं",
    noAlertCropBody: "अभी {crop} के लिए कोई चेतावनी नहीं है।",
    availableAfter9: "रात 9:00 बजे के बाद दिखेगा",
    moveTimeTo915: "आगे देखने के लिए ऊपर डेमो बटन से 9:15 PM चुनें।",
    reminderBanner: "याद दिला रहे हैं · पढ़कर नीचे हरा बटन दबाएँ।",
    byTimeLabel: "कब तक:",
    timeExpiredLabel: "समय बीत गया",
    doneBtn: "✓ हो गया",
    doneSaving: "सहेजा जा रहा है…",
    doneConfirmed: "✓ हो गया · पुष्टि दर्ज",
    confirmedAt: "पुष्टि दर्ज · {time}",
    communityPeers: "गाँव के {others} में से {replies} किसानों ने देख लिया है।",
    loginTitle: "पहले में प्रवेश करें",
    loginSub: "डेमो के लिए एक काल्पनिक किसान चुना गया है।",
    loginName: "सीता · खंडौली",
    loginAbout: "3 खेत: आलू, सरसों, गेहूँ",
    loginButton: "सीता के रूप में प्रवेश करें",
    loginDemoNote: "डेमो प्रवेश · कोई पासवर्ड नहीं · नकली डेटा",
    accountTitle: "खाता",
    signOut: "बाहर निकलें",
    alertTitle: "पाले की चेतावनी",
    alertFrom: "पहले · {time}",
    alertPreview: "आज रात आपके {crops} के खेत में पाला लग सकता है।",
    alertReminded: "याद दिलाया · {time}",
    alertOpened: "आपने {time} पर संदेश खोला",
    alertDecideBy: "{time} से पहले तय करें",
    alertDeadlineRule: "पाले के पहले संभावित घंटे से 2 घंटे पहले · डेमो मान",
    alertFieldsTitle: "किन खेतों में खतरा है",
    alertFieldName: "{crop} · खेत {id}",
    alertFieldWhy: "{total} में से {met} मौसम अनुमान {limit}°C तक पहुँचते हैं",
    alertOthers: "यह भी देखा: {crops}। इस अनुमान में खतरे की सीमा पार नहीं हुई।",
    alertForecastFrom: "मौसम अनुमान: {when} · {age} पुराना",
    alertForecastOld: "यह अनुमान पुराना है। कुछ करने से पहले नया अनुमान देखें।",
    alertRiskPassed: "नए अनुमान में खतरे की सीमा पार नहीं होती। अनुमान बदल सकता है।",
    alertQuietTitle: "अभी कोई चेतावनी नहीं",
    alertQuietBody: "{crops}: इस अनुमान में खतरे की सीमा पार नहीं हुई। अनुमान बदल सकता है।",
    alertNext: "देखें क्या करना है",
    alertAdvisory: "यह सलाह है, आदेश नहीं। स्थानीय कृषि विभाग से भी पूछें।",
    simulatedData: "नकली डेटा · डेमो",
    demoPlaceholder: "सीमा: डेमो मान",
    cardPhones: "किसानों के फ़ोन",
    cardPhonesSub: "दूसरे किसानों का संदेश, हो गया बटन और ऑफ़लाइन डेमो",
    moreOptions: "अधिक विकल्प",
    pictureCard: "चित्र कार्ड",
    moreTitle: "और विकल्प",
    moreSub: "गाँव के अधिकारियों और मौसम विवरण के लिए।",
    officialsSection: "अधिकारियों और विवरण के लिए",
    cardVillage: "गाँव की स्थिति",
    cardVillageSub: "किसने जवाब दिया और किसे कॉल करना है",
    cardVillageCount: "{total} में से {confirmed} किसानों ने जवाब दिया",
    cardNeedCall: "{n} को कॉल करें",
    cardForecast: "मौसम और खतरे की सीमा",
    cardForecastSub: "चेतावनी कब और क्यों भेजी जाती है",
    cardReport: "सुबह की रिपोर्ट",
    cardReportSub: "आज रात की चेतावनियों और जवाबों का सार",
    demoToolsSection: "डेमो टूल",
    startTour: "मार्गदर्शन शुरू करें",
    stopTour: "मार्गदर्शन बंद करें",
    openDemoControls: "समय व डेमो नियंत्रण खोलें",
    forecastTitle: "मौसम और खतरे की सीमा",
    forecastSub: "जोखिम सीमा पार होते ही काम शुरू होता है।",
    communityTitle: "गाँव की स्थिति",
    communitySub: "आज रात किसने जवाब दिया और किसे कॉल करना है।",
    reportTitle: "सुबह की रिपोर्ट",
    reportSub: "आज रात की चेतावनियों और जवाबों का सार।",
    needCare: "फसल बचाएँ",
    audienceFarmer: "किसान",
    timingOPEN: "अभी खुला है",
    timingWAITING: "प्रतीक्षा में",
    timingEXPIRED: "समय समाप्त",
    timingCLEARED: "सुरक्षित",
    timingUNTIMED: "समय तय नहीं",
  },
  en: {
    brandTitle: "Pehle",
    demoPill: "Demo – not real",
    demoNote: "Simulated village, weather reports and alerts. Not validated with farmers.",
    demoBtn: "Demo",
    skipToContent: "Skip to content",
    backToMore: "Back to More",
    languageTitle: "Language",
    languageHint: "Switch the app between Hindi and English.",
    alertsLabel: "Alerts",
    alertsForecast: "Forecast-based",
    alertsPractice: "Practice (all open)",
    storyTour: "Guided tour",
    storyOn: "Tour on",
    resetDemo: "Reset demo",
    timeLabel: "Time:",
    nightBars: "Night bars",
    hideNightBars: "Hide night bars",
    reportAge: "Report age",
    updatedAt: "updated {time}",
    earlierNotice: "Viewing an earlier time. Return to {time} or later to act.",
    backToTime: "Back to {time}",
    beforeFirstReport: "Before first report at 9:00 PM",
    firstReportAt9: "First weather report arrives at 9:00 PM",
    goTo9pm: "Go to 9:00 PM",
    noFrostYet: "No frost warning yet. Open Demo controls to step forward.",
    overviewTitle: "What to do tonight",
    overviewEyebrow: "{time} · Khandauli",
    overviewLede: "Frost risk is different for each crop. This shows the risk for yours.",
    farmerCtaTitle: "Farmer message ready",
    farmerCtaBody: "Read or listen to the alert.",
    openMessage: "Open message",
    whyFarmer: "Frost damages crops quickly · Alerted earliest.",
    startedAt: "Started {time}",
    notNeededYet: "Not needed yet",
    scoreWord: "Risk",
    dangerLevelWord: "Danger level",
    villageNowTitle: "Village right now",
    kpiReplied: "Farmers replied",
    kpiTappedDone: "tapped Done",
    kpiNeedCall: "Need a call",
    kpiNoReply: "no reply yet",
    overviewDetails: "Details: overnight steps & timeline",
    stepDone: "Done",
    stepOpen: "Open",
    stepAttention: "Needs call",
    stepWaiting: "Waiting",
    fieldTitle: "My field",
    fieldSub: "Simple frost plan for each crop tonight.",
    fieldLoading: "Loading field plan…",
    fieldNoReport: "No report yet at {time}",
    timeWindowLabel: "Time:",
    fuelSavedNote: "Saves ~{liters} L fuel vs running pump all night.",
    fieldDetails: "Details & chart",
    playSafe: "Play safe",
    playSafeHint: "Warn earlier even if cold risk is slightly milder.",
    notesAndLimits: "Notes & limits",
    farmerTitle: "Farmer message",
    farmerSub: "Read or listen to the message, then tap Done.",
    switchFarmer: "Switch farmer",
    moreStatusDetails: "For officials · Status & reply details",
    replyWindow: "Reply window",
    farmerAndCrop: "Farmer & crop",
    alertClearedTitle: "Alert cleared tonight",
    alertClearedBody: "Weather improved. No action needed now.",
    noAlertForFarmer: "{name} · No alert",
    noAlertCropBody: "No warning right now for {crop}.",
    availableAfter9: "Available after 9:00 PM",
    moveTimeTo915: "Open Demo controls to move time to 9:15 PM or later.",
    reminderBanner: "Reminder · Read the alert and tap the green button below.",
    byTimeLabel: "By:",
    timeExpiredLabel: "Time passed",
    doneBtn: "✓ Done",
    doneSaving: "Saving…",
    doneConfirmed: "✓ Confirmed",
    confirmedAt: "Confirmed · {time}",
    communityPeers: "{replies} of {others} farmers in the village have checked.",
    loginTitle: "Sign in to Pehle",
    loginSub: "This demo uses one fictional farmer.",
    loginName: "Sita · Khandauli",
    loginAbout: "3 fields: potato, mustard, wheat",
    loginButton: "Sign in as Sita",
    loginDemoNote: "Demo sign-in · no password · simulated data",
    accountTitle: "Account",
    signOut: "Sign out",
    alertTitle: "Frost alert",
    alertFrom: "Pehle · {time}",
    alertPreview: "Frost may hurt your {crops} tonight.",
    alertReminded: "Reminded · {time}",
    alertOpened: "You opened this at {time}",
    alertDecideBy: "Decide before {time}",
    alertDeadlineRule: "2 hours before the first likely frost hour · demo placeholder",
    alertFieldsTitle: "Fields at risk",
    alertFieldName: "{crop} · field {id}",
    alertFieldWhy: "{met} of {total} forecasts reach {limit}°C",
    alertOthers: "Also checked: {crops}. This forecast stays above the danger level.",
    alertForecastFrom: "Forecast from {when} · {age} old",
    alertForecastOld: "This forecast is old. Look for a newer one before you act.",
    alertRiskPassed: "The newer forecast stays above the danger level. Forecasts can change.",
    alertQuietTitle: "No alert right now",
    alertQuietBody: "{crops}: this forecast stays above the danger level. Forecasts can change.",
    alertNext: "See what to do",
    alertAdvisory: "This is advice, not an order. Ask your local agriculture office too.",
    simulatedData: "Simulated data",
    demoPlaceholder: "Limit: demo placeholder",
    cardPhones: "Farmer phones",
    cardPhonesSub: "Other farmers’ messages, the Done button and the offline demo",
    moreOptions: "More options",
    pictureCard: "Picture card",
    moreTitle: "More",
    moreSub: "For village leaders and weather details.",
    officialsSection: "For officials",
    cardVillage: "Village list",
    cardVillageSub: "See who replied and who needs a call",
    cardVillageCount: "{confirmed} of {total} farmers replied",
    cardNeedCall: "{n} need call",
    cardForecast: "Weather & danger levels",
    cardForecastSub: "When an alert is sent, and why",
    cardReport: "Morning report",
    cardReportSub: "Summary of tonight’s alerts and replies",
    demoToolsSection: "Demo tools",
    startTour: "Start guided tour",
    stopTour: "Stop guided tour",
    openDemoControls: "Open time & demo controls",
    forecastTitle: "Weather & danger levels",
    forecastSub: "An alert goes out when risk passes the crop’s danger level.",
    communityTitle: "Village list",
    communitySub: "See who replied and who needs a phone call tonight.",
    reportTitle: "Morning report",
    reportSub: "Summary of tonight’s alerts and replies.",
    needCare: "Protect crop",
    audienceFarmer: "Farmer",
    timingOPEN: "Open now",
    timingWAITING: "Waiting",
    timingEXPIRED: "Window closed",
    timingCLEARED: "Cleared",
    timingUNTIMED: "No window",
  },
};

export function uiText(lang, key, vars = {}) {
  const dict = UI_TEXT[lang === "en" ? "en" : "hi"];
  const raw = dict[key] ?? UI_TEXT.en[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
