// Morning step: photos for each field marked "Visible changes", and one page to print or save as a PDF.
import React, { useId, useState } from "react";
import { claimRows, MAX_PHOTOS, readDraft, writeDraft } from "../claimRecord.js";
import { CROP_META, formatTime12 } from "../copy.js";
import { useLang } from "../langContext.jsx";
import { printOnly } from "../CallList.jsx";
import { shrinkPhoto } from "../shrinkPhoto.js";
import { Button } from "../ui/index.jsx";
import "./claimRecord.css";

const BLANKS = [["Policy or application number", "पॉलिसी या आवेदन संख्या"], ["Land record (khasra) number", "खसरा संख्या"],
  ["Area affected", "प्रभावित क्षेत्र"], ["Phone number", "फ़ोन नंबर"], ["Bank details, if asked for", "बैंक विवरण, अगर माँगा जाए"],
  ["Farmer’s signature and date", "किसान के हस्ताक्षर और तारीख"]];
const SKIPPED = { no_window: ["No frost was forecast for this field", "इस खेत के लिए पाले का अनुमान नहीं था"],
  too_late: ["It was too late to start", "शुरू करने में देर हो गई थी"],
  no_resources: ["Not enough people or pump time", "लोग या पंप का समय कम था"] };

const clock = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

// `person` is the live farmer: { name, place }. Without it the page is Sita's practice record.
export default function ClaimRecord({ night, runId, person }) {
  const { lang, t, real } = useLang();
  const titleId = useId();
  const say = (en, hi) => lang === "en" ? en : hi;
  const [draft, setDraft] = useState(() => readDraft(runId));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const rows = claimRows(night);
  if (!rows.length) return null;

  const crop = key => CROP_META[key]?.[lang === "en" ? "en" : "hi"] ?? key;
  const day = iso => new Intl.DateTimeFormat(lang === "en" ? "en-IN" : "hi-IN",
    { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
  const time = iso => formatTime12(iso) + " IST";
  const photosOf = id => draft.photos.filter(p => p.field === id);
  const keep = change => setDraft(writeDraft(runId, change));

  async function add(id, files) {
    setBusy(id); setError("");
    try {
      for (const file of [...files].slice(0, MAX_PHOTOS - photosOf(id).length)) {
        const url = URL.createObjectURL(await shrinkPhoto(file));
        const photos = readDraft(runId).photos;
        keep({ photos: [...photos, { id: crypto.randomUUID(), field: id, url, addedAt: new Date().toISOString() }] });
      }
    } catch { setError(say("This photo could not be opened. Try a JPEG or PNG.", "यह फोटो नहीं खुली। JPEG या PNG फोटो चुनें।")); }
    finally { setBusy(""); }
  }
  function remove(photo) {
    URL.revokeObjectURL(photo.url);
    keep({ photos: readDraft(runId).photos.filter(p => p.id !== photo.id) });
  }
  const added = photo => say("Added ", "जोड़ी गई ") + [day(photo.addedAt), clock.format(new Date(photo.addedAt)) + " IST"].join(", ");

  return <section className="claim" aria-labelledby={titleId} data-testid="claim">
    <h3 id={titleId}>{say("Record the damage", "नुकसान दर्ज करें")}</h3>
    <p>{say("Add photos of each changed field, then make one page to support a claim.",
      "हर बदले हुए खेत की फोटो जोड़ें, फिर दावे के साथ देने के लिए एक पन्ना बनाएँ।")}</p>

    {rows.map(row => { const photos = photosOf(row.id), name = `${crop(row.crop)} · ${t("fieldLabel", { id: row.id })}`;
      return <fieldset key={row.id} className="claim-field">
        <legend>{CROP_META[row.crop]?.icon} {name}</legend>
        {photos.length > 0 && <ul className="claim-photos">{photos.map((p, i) => <li key={p.id}>
          <img src={p.url} alt={say(`${name}, photo ${i + 1}`, `${name}, फोटो ${i + 1}`)} />
          <Button onClick={() => remove(p)} aria-label={say(`Remove photo ${i + 1} of ${name}`, `${name} की फोटो ${i + 1} हटाएँ`)}>{say("Remove", "हटाएँ")}</Button>
        </li>)}</ul>}
        {photos.length < MAX_PHOTOS ? <label>{say(`Add photos (up to ${MAX_PHOTOS})`, `फोटो जोड़ें (${MAX_PHOTOS} तक)`)}
          <input type="file" accept="image/*" multiple disabled={busy === row.id}
            onChange={e => { const files = [...e.target.files]; e.target.value = ""; add(row.id, files); }} /></label>
          : <p className="small">{say("Remove a photo to add another.", "नई फोटो जोड़ने के लिए एक हटाएँ।")}</p>}
        <label>{say("What do you see? (optional)", "क्या दिख रहा है? (वैकल्पिक)")}
          <input maxLength={200} value={draft.notes[row.id] ?? ""} placeholder={say("e.g. leaves turned black", "जैसे: पत्ते काले पड़ गए")}
            onChange={e => keep({ notes: { ...draft.notes, [row.id]: e.target.value } })} /></label>
      </fieldset>; })}
    {error && <p role="alert">{error}</p>}
    <p className="small">{say("Photos stay in this tab and are not uploaded. Location data is removed. They are lost if you reload, so save the document.",
      "फोटो इसी टैब में रहती हैं, कहीं भेजी नहीं जातीं। जगह की जानकारी हटा दी जाती है। पेज फिर खोलने पर ये हट जाएँगी, इसलिए दस्तावेज़ सहेज लें।")}</p>
    <Button variant="primary" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? say("Hide claim document", "दावे का दस्तावेज़ छिपाएँ") : say("Make claim document", "दावे का दस्तावेज़ बनाएँ")}</Button>

    {open && <>
      <article className="claim-doc" data-testid="claim-doc" lang={lang === "en" ? "en" : "hi"} aria-labelledby={titleId + "doc"}>
        <p className="claim-mark">{real ? say("FARMER’S OWN RECORD · not checked by anyone else", "किसान का अपना रिकॉर्ड · किसी और ने जाँचा नहीं है")
          : person ? say("PRACTICE RECORD · simulated forecast and alert", "अभ्यास रिकॉर्ड · पूर्वानुमान और चेतावनी नकली हैं")
            : say("PRACTICE RECORD · simulated farm, forecast and alert", "अभ्यास रिकॉर्ड · खेत, पूर्वानुमान और चेतावनी नकली हैं")}</p>
        <h3 id={titleId + "doc"}>{say("Crop damage record to support a claim", "दावे के साथ देने के लिए फसल नुकसान का रिकॉर्ड")}</h3>
        <p>{say("Not an official claim form. Your insurer or agriculture office decides what is needed.",
          "यह आधिकारिक दावा फ़ॉर्म नहीं है। क्या चाहिए, यह बीमा कंपनी या कृषि कार्यालय तय करता है।")}</p>
        <dl>
          <div><dt>{say("Farmer", "किसान")}</dt><dd>{person?.name ?? say("Sita (fictional)", "सीता (काल्पनिक)")}</dd></div>
          <div><dt>{say("Village", "गाँव")}</dt><dd>{person ? person.place || "—" : say("Khandauli, Agra", "खंदौली, आगरा")}</dd></div>
          <div><dt>{say("Night of", "रात")}</dt><dd>{day(night.night + "T12:00:00+05:30")}</dd></div>
          <div><dt>{say("Damage recorded", "नुकसान दर्ज हुआ")}</dt><dd>{day(night.observed_at)}, {time(night.observed_at)}</dd></div>
          <div><dt>{say("Frost alert", "पाले की चेतावनी")}</dt><dd>{night.alert
            ? say("Sent ", "भेजी ") + time(night.alert.sent_at) + (night.alert.opened_at ? say(", opened ", ", खोली ") + time(night.alert.opened_at) : say(", not opened", ", नहीं खोली"))
            : say("None", "कोई नहीं")}</dd></div>
          <div><dt>{say("Latest forecast", "आख़िरी पूर्वानुमान")}</dt><dd>{day(night.forecast.fetched_at)}, {time(night.forecast.fetched_at)}</dd></div>
        </dl>

        {rows.map(row => <section key={row.id} className="claim-doc-field">
          <h4>{crop(row.crop)} · {t("fieldLabel", { id: row.id })}</h4>
          <ul>
            <li><b>{say("Seen by the farmer:", "किसान ने देखा:")}</b> {say("visible changes", "बदलाव दिखे")}{draft.notes[row.id]?.trim() ? " · " + draft.notes[row.id].trim() : ""}</li>
            <li><b>{say("Forecast:", "पूर्वानुमान:")}</b> {say(`${row.models} of ${row.modelCount} models reached this crop’s danger level (${row.limit}°C).`,
              `${row.modelCount} में से ${row.models} मॉडल इस फसल की खतरे की सीमा (${row.limit}°C) तक पहुँचे।`)}
              {row.placeholder && " " + (person ? say("Danger level: placeholder, not yet reviewed.", "खतरे की सीमा: अस्थायी, अभी जाँची नहीं गई।") : say("Danger level: demo placeholder.", "खतरे की सीमा: केवल डेमो के लिए।"))}
              {night.alert && !row.alerted && " " + say("This field was not in the alert.", "यह खेत चेतावनी में नहीं था।")}</li>
            <li><b>{say("Plan:", "योजना:")}</b> {row.task
              ? `${t("fieldDo_" + row.task.action)} · ${row.task.stop ? time(row.task.by) + " – " + time(row.task.stop) : say("by ", "समय सीमा ") + time(row.task.by)}`
              : SKIPPED[row.skipped]?.[lang === "en" ? 0 : 1] ?? say("No work was planned", "कोई काम तय नहीं था")}</li>
            {row.task && <li><b>{say("Work:", "काम:")}</b> {row.markedDone
              ? say(`farmer marked it done at ${time(row.markedDone)}`, `किसान ने ${time(row.markedDone)} पर पूरा बताया`)
              : say("not marked done", "पूरा नहीं बताया गया")}</li>}
          </ul>
          {photosOf(row.id).length ? <div className="claim-doc-photos">{photosOf(row.id).map((p, i) => <figure key={p.id}>
            <img src={p.url} alt={say(`${crop(row.crop)} damage, photo ${i + 1}`, `${crop(row.crop)} का नुकसान, फोटो ${i + 1}`)} />
            <figcaption>{added(p)}</figcaption></figure>)}</div>
            : <p>{say("No photos added.", "कोई फोटो नहीं जोड़ी गई।")}</p>}
        </section>)}

        <h4>{say("Fill in by hand", "हाथ से भरें")}</h4>
        <dl className="claim-blanks">{BLANKS.map(([en, hi]) => <div key={en}><dt>{say(en, hi)}</dt><dd>&nbsp;</dd></div>)}</dl>
        <p className="small">{say("This page lists what was recorded. It does not prove that frost caused the damage. Photo times show when a photo was added here, not when it was taken. Models agreeing is not a probability.",
          "इस पन्ने पर केवल दर्ज जानकारी है। इससे साबित नहीं होता कि नुकसान पाले से हुआ। फोटो का समय बताता है कि फोटो यहाँ कब जोड़ी गई, कब खींची गई यह नहीं। मॉडलों की सहमति संभावना नहीं है।")}</p>
      </article>
      <Button variant="primary" onClick={() => printOnly("claim")}>{say("Print or save as PDF", "प्रिंट करें या PDF सहेजें")}</Button>
    </>}
  </section>;
}
