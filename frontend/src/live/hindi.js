// Hindi for text that arrives from the server in English: errors, reasons and explanations.
// Draft wording, not yet checked by a fluent speaker.
const CROPS = { potato: "आलू", mustard: "सरसों", wheat: "गेहूँ" };
const STAGES = { green_foliage: "हरी पत्तियाँ", pod_filling: "फली भरना", flowering: "फूल आना" };

export const EXACT = {
  // sign-in and registration
  "Cannot reach the server. Check the connection and try again.": "सर्वर तक नहीं पहुँच सके। इंटरनेट देखें और फिर कोशिश करें।",
  "Enter a valid email address.": "सही ईमेल पता लिखें।",
  "Too many codes. Wait 15 minutes and try again.": "बहुत बार कोड माँगा गया। 15 मिनट रुककर फिर कोशिश करें।",
  "Enter the 6-digit code.": "6 अंकों का कोड लिखें।",
  "That code is wrong or has expired. Ask for a new one.": "कोड गलत है या उसका समय निकल गया। नया कोड माँगें।",
  "We could not send the email to this address. Ask your coordinator to add it, then try again.": "इस पते पर ईमेल नहीं भेज सके। समन्वयक से इसे जुड़वाएँ, फिर कोशिश करें।",
  "Too many demos are open right now. Try again later.": "अभी बहुत से डेमो खुले हैं। थोड़ी देर बाद कोशिश करें।",
  "This demo has ended. Start a new one.": "यह डेमो खत्म हो गया है। नया शुरू करें।",
  "Sign in again.": "फिर से साइन इन करें।",
  "Your registration is waiting for approval.": "आपका पंजीकरण मंज़ूरी का इंतज़ार कर रहा है।",
  "Accept the data notice first.": "पहले जानकारी की सूचना स्वीकार करें।",
  "Accept the current data notice.": "मौजूदा सूचना स्वीकार करें।",
  "Accept the current notice.": "मौजूदा सूचना स्वीकार करें।",
  "Too many registrations are waiting. Try again later.": "बहुत से पंजीकरण बाकी हैं। बाद में कोशिश करें।",
  "Too many registrations right now. Try again later.": "अभी बहुत से पंजीकरण हो रहे हैं। बाद में कोशिश करें।",
  // people and roles
  "Someone already uses this email.": "यह ईमेल पहले से इस्तेमाल में है।",
  "Choose at least one village.": "कम से कम एक गाँव चुनें।",
  "Unknown village.": "यह गाँव नहीं मिला।",
  "Admins only.": "यह केवल एडमिन कर सकते हैं।",
  "This action is outside your role.": "आपको यह करने की अनुमति नहीं है।",
  "You cannot change your own status.": "आप अपनी स्थिति नहीं बदल सकते।",
  "Keep at least one active admin.": "कम से कम एक एडमिन चालू रखें।",
  "Keep at least one active admin. Add another admin first.": "कम से कम एक एडमिन चालू रखें। पहले दूसरा एडमिन जोड़ें।",
  "Coordinators can invite farmers to their own villages.": "समन्वयक केवल अपने गाँवों के किसानों को जोड़ सकते हैं।",
  "Coordinators can edit farmers in their own villages.": "समन्वयक केवल अपने गाँवों के किसानों की जानकारी बदल सकते हैं।",
  "Only someone who has not signed in yet can be invited again.": "निमंत्रण केवल उन्हें फिर भेज सकते हैं जिन्होंने अभी साइन इन नहीं किया।",
  "Type your own email to confirm.": "पक्का करने के लिए अपना ईमेल लिखें।",
  "Switch to admin to delete the entire account.": "पूरा खाता हटाने के लिए पहले एडमिन पर लौटें।",
  "Choose a village to start farming.": "किसान प्रोफ़ाइल के लिए गाँव चुनें।",
  // records, settings and rules
  "Someone changed this record. Reload and try again.": "किसी और ने इसे बदल दिया है। पेज फिर खोलें और कोशिश करें।",
  "Someone changed this rule. Reload and try again.": "किसी और ने यह नियम बदल दिया है। पेज फिर खोलें और कोशिश करें।",
  "Unknown record.": "यह जानकारी नहीं मिली।",
  "Unknown message.": "यह संदेश नहीं मिला।",
  "Tell the coordinator later than the farmer's reminder.": "समन्वयक को किसान की याद दिलाने के बाद का समय दें।",
  "A value marked as reviewed needs a source link (https://…). Otherwise keep it as a placeholder.": "जाँचे हुए मान के लिए स्रोत लिंक (https://…) चाहिए। नहीं तो इसे अस्थायी रखें।",
  "The forecast provider did not answer. The last good forecast is kept.": "पूर्वानुमान सेवा से जवाब नहीं आया। पिछला सही पूर्वानुमान रखा गया है।",
  // farms and alerts
  "There is no alert tonight.": "आज रात कोई चेतावनी नहीं है।",
  "Only the farmer can mark their alert as read.": "चेतावनी को केवल किसान ही पढ़ा हुआ दर्ज कर सकते हैं।",
  "Add one to ten fields.": "एक से दस खेत जोड़ें।",
  "Choose your own village.": "अपना गाँव चुनें।",
  "Choose one of your villages.": "अपने गाँवों में से एक चुनें।",
  "The zone is in another village.": "यह मौसम क्षेत्र दूसरे गाँव का है।",
  "The owner must be a farmer in this village.": "मालिक इसी गाँव के किसान होने चाहिए।",
  "Ask your coordinator to change the farm's name, place, owner or status.": "खेत का नाम, जगह, मालिक या स्थिति बदलने के लिए समन्वयक से कहें।",
  "Choose an observation for each field.": "हर खेत के लिए एक जवाब चुनें।",
  "Morning observations open at 6 AM IST.": "सुबह की जाँच 6 बजे (भारतीय समय) खुलती है।",
  "Allow for the hours already used.": "जो घंटे लग चुके हैं, उन्हें भी जोड़ें।",
  "Allow for supplies already used.": "जो सामान लग चुका है, उसे भी जोड़ें।",
  "Refresh the forecast before planning.": "योजना बनाने से पहले नया पूर्वानुमान लाएँ।",
  "The plan changed. Compare again before saving.": "योजना बदल गई है। सहेजने से पहले फिर तुलना करें।",
  "Choose a feasible plan.": "ऐसी योजना चुनें जो हो सके।",
  "Choose unfinished tasks.": "बाकी बचे काम चुनें।",
  "A completed field changed. Keep the saved record for this night.": "पूरे हो चुके काम वाला खेत बदल गया है। आज रात की सहेजी योजना ही रखें।",
  "Try again in ten minutes.": "दस मिनट बाद फिर कोशिश करें।",
  "Weather service unavailable. Please try again later.": "मौसम सेवा से जवाब नहीं आया। बाद में फिर कोशिश करें।",
  "Practice forecast: simulated cold night": "अभ्यास पूर्वानुमान: नकली ठंडी रात",
  "Synthetic test forecast": "परीक्षण पूर्वानुमान",
  // photos
  "Photo storage is not set up on this server.": "इस सर्वर पर फोटो रखने की जगह नहीं है।",
  "Only the farmer can add photos of their farm.": "अपने खेत की फोटो केवल किसान जोड़ सकते हैं।",
  "Keep the note under 120 characters.": "टिप्पणी 120 अक्षरों से छोटी रखें।",
  "Unknown field.": "यह खेत नहीं मिला।",
  "Unknown photo.": "यह फोटो नहीं मिली।",
  "Choose a photo.": "एक फोटो चुनें।",
  "This photo format cannot be opened here. Try a JPEG or PNG.": "यह फोटो यहाँ नहीं खुल सकी। JPEG या PNG आज़माएँ।",
  "Could not make the PDF.": "PDF नहीं बन सकी। फिर कोशिश करें।",
  "Could not prepare the photo.": "फोटो तैयार नहीं हो सकी।",
  "Send one photo of at most 2 MB.": "2 MB तक की एक फोटो भेजें।",
  "Send one JPEG photo of at most 2 MB.": "2 MB तक की एक JPEG फोटो भेजें।",
  "Only JPEG photos are accepted.": "केवल JPEG फोटो ली जाती है।",
  "The photo file is damaged.": "फोटो की फ़ाइल खराब है।",
  "The photo file is incomplete.": "फोटो की फ़ाइल अधूरी है।",
  "The photo has no image data.": "फोटो की फ़ाइल खाली है।",
  "Bad photo id.": "यह फोटो नहीं मिली।",
  // why a field is not in tonight's plan
  "No frost hours in tonight's forecast.": "आज रात के पूर्वानुमान में पाला नहीं है।",
  "The time to start has passed.": "शुरू करने का समय निकल गया है।",
  "Estimated benefit does not exceed the cost.": "अनुमानित फ़ायदा खर्च से ज़्यादा नहीं है।",
  "No eligible action.": "इस खेत के लिए कोई उपाय नहीं है।",
  "Not enough people or pump hours left for this field.": "इस खेत के लिए लोग या पंप के घंटे नहीं बचे।",
  // how tonight's check is worked out
  "Forecast: Open-Meteo GFS and ICON for this zone's point, 9 PM–5 AM. Forecasts can change.": "पूर्वानुमान: इस क्षेत्र के बिंदु के लिए Open-Meteo GFS और ICON, रात 9 से सुबह 5 तक। पूर्वानुमान बदल सकता है।",
  "Crop damage thresholds come from cited sources; admins can update them, and every change is versioned.": "फसल को नुकसान के तापमान बताए गए स्रोतों से हैं। एडमिन इन्हें बदल सकते हैं और हर बदलाव दर्ज होता है।",
  "Field cooling, protection effectiveness and default costs are placeholders, not yet reviewed by an agronomist.": "खेत की ठंडक, बचाव का असर और खर्च अस्थायी अनुमान हैं। कृषि विशेषज्ञ ने इन्हें अभी नहीं जाँचा है।",
  "Estimated benefit before diesel is agreement-weighted and excludes diesel, shown separately.": "अनुमानित लाभ मॉडलों की सहमति के हिसाब से है। इसमें डीज़ल का खर्च नहीं है, वह अलग दिखाया गया है।",
  "Each night is planned independently with its own resource pool.": "हर रात की योजना अलग बनती है और उसके लोग और पंप भी अलग गिने जाते हैं।",
  "Missing forecast dates are shown explicitly rather than filled with guesses.": "जिस रात का पूर्वानुमान नहीं है, वह साफ़ दिखाया जाता है। अंदाज़ा नहीं भरा जाता।",
  "Highest illustrative benefit before diesel within crew and pump hours.": "लोगों और पंप के घंटों में डीज़ल से पहले सबसे ज़्यादा अनुमानित लाभ।",
  "Highest benefit after widening the temperature margin when models disagree.": "मॉडल सहमत न हों तो ज़्यादा ठंड मानकर सबसे ज़्यादा अनुमानित लाभ।",
  "The plant photo helper is not set up on this server.": "इस सर्वर पर AI मदद चालू नहीं है।",
  "You have asked many times this hour. Try again later.": "आपने इस घंटे में बहुत बार पूछा है। बाद में फिर कोशिश करें।",
  "Give up to ten pump times.": "पंप के दस तक समय दें।",
  "Model agreement is not a probability.": "कितने मॉडल सहमत हैं, यह संभावना का प्रतिशत नहीं है।",
};

const LABELS = { name: "नाम", reason: "कारण", source: "स्रोत", district: "ज़िला", state: "राज्य", paused_reason: "कारण",
  area_acres: "क्षेत्र (एकड़)", value_inr: "फसल का मूल्य", lat: "अक्षांश", lon: "देशांतर", crew_hours: "काम के घंटे",
  pump_hours: "पंप के घंटे", threshold_c: "तापमान", reminder_minutes: "याद दिलाने का समय", coordinator_minutes: "समन्वयक को बताने का समय" };
const label = key => LABELS[key] || key;

const PATTERNS = [
  [/^(\w+) must be (\d+)–(\d+) characters\.$/, (_, k, a, b) => `${label(k)}: ${a} से ${b} अक्षर लिखें।`],
  [/^(\w+) must be a (?:whole )?number from (-?[\d.]+) to (-?[\d.]+)\.$/, (_, k, a, b) => `${label(k)}: ${a} से ${b} के बीच की संख्या लिखें।`],
  [/^A farm can have up to (\d+) photos\. Delete an old one first\.$/, (_, n) => `एक खेत में ${n} फोटो तक रख सकते हैं। पहले एक पुरानी फोटो हटाएँ।`],
  [/^You can add up to (\d+) farms\. Ask your coordinator for more\.$/, (_, n) => `आप ${n} खेत तक जोड़ सकते हैं। ज़्यादा के लिए समन्वयक से कहें।`],
  [/^An invitation was just sent\. Wait (\d+) minutes\.$/, (_, n) => `निमंत्रण अभी भेजा गया है। ${n} मिनट रुकें।`],
  [/^Photos can be at most (\d+) pixels on each side\.$/, (_, n) => `फोटो हर तरफ़ ${n} पिक्सेल तक हो सकती है।`],
  [/^Lowest action and diesel spend that still protects (\d+) field\(s\)\.$/, (_, n) => `${n} खेत बचाने के लिए काम और डीज़ल का सबसे कम खर्च।`],
  [/^No plan protects (\d+) field\(s\) with these resources\.$/, (_, n) => `इन संसाधनों से ${n} खेत नहीं बच सकते।`],
  [/^(\d+) of (\d+) models$/, (_, a, b) => `${b} में से ${a} मॉडल`],
];

// Returns Hindi for known server text, or null when there is none.
export function toHindi(text) {
  const value = String(text ?? "");
  if (EXACT[value]) return EXACT[value];
  for (const [pattern, build] of PATTERNS) if (pattern.test(value)) return value.replace(pattern, build);
  return null;
}

// Server text in the reader's language. Text with no Hindi yet stays as it is: better than losing a reason.
export const serverText = (text, lang) => (lang === "hi" && toHindi(text)) || text;

// An error is always readable in Hindi, even a rare technical one.
export const errorText = (error, lang) => {
  const message = error?.message || String(error);
  if (/[\u0900-\u097f]/.test(message)) return message;  // the screen itself already wrote it in Hindi
  return lang === "hi" ? toHindi(message) || "कुछ गड़बड़ हुई। फिर कोशिश करें।" : message;
};

export function cropName(crop, stage, lang) {
  if (lang === "hi") return `${CROPS[crop] || crop} · ${STAGES[stage] || stage.replace(/_/g, " ")}`;
  return `${crop} · ${stage.replace(/_/g, " ")}`;
}

// Audit log entries in words.
const EVENTS = {
  "work.save": ["Plan saved", "योजना सहेजी गई"], "work.complete": ["Work marked done", "काम पूरा दर्ज हुआ"],
  "work.observe": ["Morning check saved", "सुबह की जाँच सहेजी गई"],
  "alert.created": ["Frost alert created", "पाले की चेतावनी बनी"], "alert.escalated": ["Coordinator told", "समन्वयक को बताया गया"],
  "alert.opened": ["Alert read", "चेतावनी पढ़ी गई"], "alert.reminded": ["Reminder sent", "याद दिलाया गया"],
  "auth.sign_in": ["Signed in", "साइन इन किया"], "email.failed": ["Email failed", "ईमेल नहीं जा सका"],
  "farm.create": ["Farm added", "खेत जोड़ा गया"], "farm.update": ["Farm changed", "खेत बदला गया"],
  "farmer.enrol": ["Farmer profile added", "किसान प्रोफ़ाइल बनी"], "role.switch": ["Switched view", "भूमिका बदली"],
  "forecast.fetched": ["Forecast fetched", "पूर्वानुमान आया"], "forecast.failed": ["Forecast failed", "पूर्वानुमान नहीं आया"],
  "photo.add": ["Photo added", "फोटो जोड़ी गई"], "photo.delete": ["Photo deleted", "फोटो हटाई गई"],
  "rule.update": ["Crop rule changed", "फसल नियम बदला"], "settings.update": ["Settings changed", "सेटिंग बदली"],
  "user.consent": ["Notice accepted", "सूचना स्वीकार की"], "user.create": ["Person added", "व्यक्ति जोड़ा गया"],
  "user.update": ["Person changed", "व्यक्ति की जानकारी बदली"], "user.delete": ["Account deleted", "खाता हटाया गया"],
  "user.export": ["Data downloaded", "डेटा डाउनलोड किया"], "user.invite": ["Invitation", "निमंत्रण"],
  "user.register": ["Registered", "पंजीकरण किया"], "user.approve": ["Registration approved", "पंजीकरण मंज़ूर"],
  "user.reject": ["Registration rejected", "पंजीकरण अस्वीकृत"], "village.create": ["Village added", "गाँव जोड़ा गया"],
  "village.update": ["Village changed", "गाँव बदला गया"], "zone.create": ["Weather zone added", "मौसम क्षेत्र जोड़ा गया"],
  "zone.update": ["Weather zone changed", "मौसम क्षेत्र बदला गया"], "zone.weather": ["Practice weather switched", "अभ्यास मौसम बदला"],
};
export const eventName = (action, lang) => EVENTS[action]?.[lang === "hi" ? 1 : 0] || action;
