// Step 1: what the farmer has tonight. One button saves it and makes the plan.
import React, { useState } from "react";
import { formatTime12 } from "../copy.js";
import { formatPumpWindows, resolvePumpWindows } from "../farmCompare.js";
import { useLang } from "../langContext.jsx";
import { clockChoices, instant } from "../tonight.js";
import { Button } from "../ui/index.jsx";

function Count({ icon, label, unit, value, max, onChange, less, more }) {
  return <div className="tw-count" role="group" aria-label={label}>
    <span className="tw-icon" aria-hidden="true">{icon}</span>
    <strong>{label}</strong>
    <div className="tw-stepper">
      <button type="button" aria-label={less} disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>
      <output aria-live="polite">{value}{unit && <small> {unit}</small>}</output>
      <button type="button" aria-label={more} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  </div>;
}

// A plant under a sheet: no emoji says "cover the crop".
export function CoverIcon() {
  return <svg className="tw-cover" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <path d="M16 25V14M16 19c-4 0-5-2-5-5 3 0 5 1 5 5Zm0-2c4 0 5-2 5-5-3 0-5 1-5 5Z" fill="#4ade80" stroke="#15803d" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M3 26C3 4 29 4 29 26" fill="none" stroke="#0369a1" strokeWidth="3" strokeLinecap="round" />
    <path d="M2 27h28" stroke="#92400e" strokeWidth="2.4" strokeLinecap="round" /></svg>;
}

export function Choices({ legend, name, value, options, onChange, icon }) {
  return <fieldset className="tw-choices">
    <legend>{icon && <span aria-hidden="true">{icon} </span>}{legend}</legend>
    <div>{options.map(([id, label, mark]) => <label key={id}>
      <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} />
      <span>{mark && <span aria-hidden="true">{mark} </span>}{label}</span></label>)}</div>
  </fieldset>;
}

export default function TonightSetup({ night, disabled, busy, onSave, onCancel, onError }) {
  const { lang, t } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const had = night.resources ?? night.suggested, windows = had?.pump ?? [], split = windows.length > 1;
  const [people, setPeople] = useState(had?.people ?? 3);
  const [hours, setHours] = useState(had?.hours_each ?? 2);
  const [cloth, setCloth] = useState(had?.cloth_fields == null || had.cloth_fields >= night.fields.length ? "all" : String(had.cloth_fields));
  const [pump, setPump] = useState(!had || windows.length > 0 ? "yes" : "no");
  const [replace, setReplace] = useState(false);
  const [from, setFrom] = useState(windows[0]?.from.slice(11, 16) ?? "01:00");
  const [to, setTo] = useState(windows[0]?.to.slice(11, 16) ?? "07:00");
  const [fuel, setFuel] = useState(had?.diesel_l ?? "");
  const [safe, setSafe] = useState(!!night.conservative);
  const clock = c => formatTime12(instant(night.night, c));

  function submit(event) {
    event.preventDefault();
    if (people * hours > 24) return onError(say("That is more than 24 hours of work in total. Lower the people or the hours.", "कुल काम 24 घंटे से ज़्यादा है। लोग या घंटे कम करें।"));
    const fromIso = instant(night.night, from), toIso = instant(night.night, to);
    const picking = pump === "yes" && (!split || replace);
    if (picking && Date.parse(fromIso) >= Date.parse(toIso)) return onError(say("The pump must stop after it starts. Check the two times.", "पंप बंद होने का समय शुरू होने के बाद का रखें।"));
    onSave({ people, hours_each: hours, cloth_fields: cloth === "all" ? null : +cloth, diesel_l: fuel === "" ? null : +fuel,
      pump: resolvePumpWindows({ existingWindows: windows, pumpEnabled: pump === "yes", replaceSplit: replace, fromIso, toIso }) }, safe);
  }

  return <form className="tw-setup" onSubmit={submit} aria-label={say("What do you have tonight?", "आज रात आपके पास क्या है?")}>
    <fieldset disabled={disabled} className="tw-plain">
      <Count icon="👥" label={say("People who can help", "मदद करने वाले लोग")} value={people} max={24} onChange={setPeople}
        less={say("Fewer people", "लोग कम करें")} more={say("More people", "लोग बढ़ाएँ")} />
      <Count icon="⏱️" label={say("Hours each can work", "हर एक कितने घंटे काम करेगा")} unit={say("h", "घंटे")} value={hours} max={10} onChange={setHours}
        less={say("Fewer hours", "घंटे कम करें")} more={say("More hours", "घंटे बढ़ाएँ")} />
      <Choices icon={<CoverIcon />} name="cloth" legend={say("Sheets or straw to cover crops", "फसल ढकने की चादर या पुआल")} value={cloth} onChange={setCloth}
        options={[["all", say("Enough for all", "सबके लिए काफ़ी")],
          ...Array.from({ length: Math.max(0, night.fields.length - 1) }, (_, i) => night.fields.length - 1 - i)
            .map(n => [String(n), say(n === 1 ? "1 field" : `${n} fields`, `${n} खेत`)]), ["0", say("None", "नहीं है")]]} />
      <Choices icon="💧" name="pump" legend={say("Do you have a pump tonight?", "आज रात पंप मिलेगा?")} value={pump} onChange={setPump}
        options={[["yes", say("Yes", "हाँ")], ["no", say("No", "नहीं")]]} />
      {pump === "yes" && <div className="tw-pump">
        {split && <div data-testid="split-pump-windows">
          <p>{say("Your saved pump times are kept:", "पंप के सहेजे गए समय बने रहेंगे:")} <strong>{formatPumpWindows(windows, lang)}</strong></p>
          <label className="tw-check"><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} data-testid="replace-split-windows" />
            {say("Use one new time instead", "इनकी जगह एक नया समय रखें")}</label>
        </div>}
        {(!split || replace) && <div className="tw-times">
          {[[say("Pump from", "पंप कब से"), from, setFrom], [say("Pump until", "पंप कब तक"), to, setTo]].map(([label, value, set]) =>
            <label key={label}>{label}<select value={value} onChange={e => set(e.target.value)}>
              {clockChoices(night.night, value).map(c => <option key={c} value={c}>{clock(c)}</option>)}</select></label>)}
        </div>}
        <label>{say("Diesel you have, in litres (leave empty if enough)", "कितना डीज़ल है, लीटर में (काफ़ी हो तो खाली छोड़ें)")}
          <input type="number" inputMode="numeric" min="0" max="1000" value={fuel} onChange={e => setFuel(e.target.value)} /></label>
      </div>}
      <label className="tw-check tw-safe"><input type="checkbox" checked={safe} onChange={e => setSafe(e.target.checked)} />
        <span><strong>{t("playSafe")}</strong><br />{t("playSafeHint")}</span></label>
      <Button type="submit" variant="primary" className="btn-lg btn-block">{busy ? say("Making your plan…", "योजना बन रही है…") : say("Make my plan", "मेरी योजना बनाएँ")}</Button>
      {onCancel && <Button className="btn-block" onClick={onCancel}>{say("Go back without changing", "बिना बदले वापस जाएँ")}</Button>}
    </fieldset>
  </form>;
}
