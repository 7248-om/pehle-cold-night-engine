// Ask an AI about one photo of a sick plant. Separate from the frost plan: it never changes it.
import React, { useEffect, useState } from "react";
import { askAboutPlant, plantCheckStatus } from "../apiClient.js";
import { FARM } from "../replayConfig.js";
import { useLang } from "../langContext.jsx";
import { shrinkPhoto } from "../shrinkPhoto.js";
import { Button, Disclosure } from "../ui/index.jsx";
import "./plantCheck.css";

const CROPS = [["potato", "Potato", "आलू"], ["mustard", "Mustard", "सरसों"], ["wheat", "Wheat", "गेहूँ"], ["other", "Another plant", "कोई और पौधा"]];
const ERRORS = {
  AI_BUSY: ["The AI is busy. Try again in a minute.", "AI अभी व्यस्त है। एक मिनट बाद फिर कोशिश करें।"],
  AI_DOWN: ["The AI could not be reached. Check the internet and try again.", "AI से संपर्क नहीं हुआ। इंटरनेट देखें और फिर कोशिश करें।"],
  AI_KEY: ["The AI key was not accepted. Ask the person who runs this app.", "AI की चाबी स्वीकार नहीं हुई। ऐप चलाने वाले से पूछें।"],
  AI_UNUSABLE: ["The AI did not give an answer that is safe to show. Try again or use another photo.", "AI से दिखाने लायक सुरक्षित जवाब नहीं मिला। फिर कोशिश करें या दूसरी फोटो लें।"],
  BAD_PHOTO: ["This photo could not be opened. Try a JPEG or PNG.", "यह फोटो नहीं खुली। JPEG या PNG फोटो चुनें।"],
  AI_LIMIT: ["You have asked many times this hour. Try again later.", "आपने इस घंटे में बहुत बार पूछा है। बाद में फिर कोशिश करें।"],
  OTHER: ["Something went wrong. Try again.", "कुछ गड़बड़ हुई। फिर कोशिश करें।"],
};

const toBase64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(",")[1]);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

const demoHelper = runId => ({ status: () => plantCheckStatus(runId, FARM.farmerId), ask: body => askAboutPlant(runId, FARM.farmerId, body) });

// `helper` ({ status, ask }) is the signed-in farmer's own route in live mode.
export default function PlantCheck({ runId, helper }) {
  const { lang } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(null); // null until the server has answered
  const [crop, setCrop] = useState("potato");
  const [photo, setPhoto] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !(runId || helper)) return;
    let live = true;
    (helper ?? demoHelper(runId)).status().then(s => live && setReady(s.on)).catch(() => live && setReady(false));
    return () => { live = false; };
  }, [open, runId, helper]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  async function choose(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    setAnswer(null); setError("");
    try {
      const blob = await shrinkPhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch { setPhoto(null); setError("BAD_PHOTO"); }
  }
  async function ask(event) {
    event.preventDefault();
    setBusy(true); setError(""); setAnswer(null);
    try {
      setAnswer(await (helper ?? demoHelper(runId)).ask({ photo: await toBase64(photo.blob), crop, lang: lang === "en" ? "en" : "hi", note: note.trim() }));
    } catch (e) { setError(ERRORS[e.code] ? e.code : "OTHER"); }
    finally { setBusy(false); }
  }
  const change = set => event => { set(event.target.value); setAnswer(null); };

  return <Disclosure summary={say("🌿 Is a plant sick? Ask with a photo", "🌿 पौधा बीमार है? फोटो से पूछें")} className="plant-check"
    onToggle={e => setOpen(e.currentTarget.open)}>
    {ready === false && <p role="status"><strong>{say("The AI helper is not set up on this server.", "इस सर्वर पर AI मदद चालू नहीं है।")}</strong></p>}
    <form onSubmit={ask} aria-label={say("Ask about a sick plant", "बीमार पौधे के बारे में पूछें")}>
      <fieldset disabled={busy || !ready}>
        <label>{say("Which crop?", "कौन सी फसल?")}
          <select value={crop} onChange={change(setCrop)}>{CROPS.map(([id, en, hi]) => <option key={id} value={id}>{say(en, hi)}</option>)}</select></label>
        <label>{say("Photo of the sick part", "बीमार हिस्से की फोटो")}
          <input type="file" accept="image/*" onChange={choose} /></label>
        {photo && <img src={photo.url} alt={say("Photo to ask about", "जिस फोटो के बारे में पूछना है")} />}
        <label>{say("Your question (optional)", "आपका सवाल (वैकल्पिक)")}
          <input maxLength={200} value={note} onChange={change(setNote)} placeholder={say("e.g. Will these spots spread to other plants?", "जैसे: क्या ये धब्बे दूसरे पौधों में फैलेंगे?")} /></label>
        <p className="small">{say("Asking sends this photo and your note to Google’s Gemini AI. Google may keep them, and its staff may see them. Show only the plant: no people, papers or phone numbers.",
          "पूछने पर यह फोटो और आपकी बात Google के Gemini AI को जाती है। Google इन्हें रख सकता है और उसके लोग देख सकते हैं। केवल पौधा दिखाएँ: लोग, काग़ज़ या फ़ोन नंबर नहीं।")}</p>
        <Button type="submit" variant="primary" disabled={!photo}>{busy ? say("Looking at the photo…", "फोटो देख रहे हैं…") : say("Ask the AI", "AI से पूछें")}</Button>
      </fieldset>
    </form>
    <div aria-live="polite">
      {error && <p role="alert">{say(...ERRORS[error])}</p>}
      {answer && <article className="plant-answer" data-testid="plant-answer" lang={answer.lang}>
        <p className="tag">{say("AI answer · can be wrong", "AI का जवाब · गलत हो सकता है")}</p>
        {answer.clear_enough ? <>
          <p className="plant-reply">{answer.reply}</p>
          <h3>{say("What to do now", "अभी क्या करें")}</h3>
          <ol>{answer.next_steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          {answer.possible_causes.length > 0 && <><h3>{say("What it could be", "क्या हो सकता है")}</h3>
            <ul>{answer.possible_causes.map((c, i) => <li key={i}><strong>{c.name}</strong>: {c.sign}</li>)}</ul></>}
        </> : <p className="plant-reply">{answer.is_plant
          ? say("The photo is not clear enough. Go closer, in daylight, and show one sick leaf.", "फोटो साफ़ नहीं है। दिन की रोशनी में पास जाकर एक बीमार पत्ते की फोटो लें।")
          : say("I can’t see a plant in this photo. Take a photo of the sick leaf or stem.", "इस फोटो में पौधा नहीं दिख रहा। बीमार पत्ते या तने की फोटो लें।")}</p>}
        <p className="small">{say("A photo cannot confirm a disease. Before using any treatment, ask your agriculture office or the free Kisan Call Centre: 1800-180-1551. This does not change tonight’s frost plan.",
          "फोटो से बीमारी पक्की नहीं होती। कोई भी दवा डालने से पहले कृषि कार्यालय या मुफ़्त किसान कॉल सेंटर से पूछें: 1800-180-1551। इससे आज रात की पाले की योजना नहीं बदलती।")}</p>
      </article>}
    </div>
  </Disclosure>;
}
