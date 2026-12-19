// Step 3: one tap per field. Records what is visible; it never says what caused it.
import React, { useState } from "react";
import { CROP_META, formatTime12 } from "../copy.js";
import { useLang } from "../langContext.jsx";
import { Button } from "../ui/index.jsx";
import { Choices } from "./TonightSetup.jsx";

export default function MorningCheck({ night, disabled, onSave }) {
  const { lang, t } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const [seen, setSeen] = useState(() => Object.fromEntries(night.fields.map(f => [f.field_id, night.observations?.[f.field_id] ?? "unseen"])));
  const looked = Object.values(seen).some(v => v !== "unseen");
  return <form className="tw-morning" data-story-focus="morning" onSubmit={e => { e.preventDefault(); onSave(seen); }}>
    <fieldset disabled={disabled} className="tw-plain">
      <h3>{say("How do your fields look?", "आपके खेत कैसे दिख रहे हैं?")}</h3>
      {night.fields.map(f => <Choices key={f.field_id} name={f.field_id} icon={CROP_META[f.crop]?.icon}
        legend={`${CROP_META[f.crop]?.[lang === "en" ? "en" : "hi"]} · ${t("fieldLabel", { id: f.field_id })}`}
        value={seen[f.field_id]} onChange={v => setSeen({ ...seen, [f.field_id]: v })}
        options={[["clear", say("Looks fine", "ठीक है"), "👍"], ["changes", say("I see a change", "बदलाव दिखा"), "🍂"],
          ["unsure", say("Not sure", "पक्का नहीं"), "🤔"], ["unseen", say("Not checked", "नहीं देखा"), "—"]]} />)}
      <p className="small">{say("This only records what you see. It does not say that frost caused it.", "यह सिर्फ़ वही दर्ज करता है जो दिख रहा है। यह नहीं बताता कि कारण पाला था।")}</p>
      <Button type="submit" variant="primary" className="btn-lg btn-block" disabled={!looked}>{say("Save what I saw", "जो देखा वह सहेजें")}</Button>
      {night.observed_at && <p role="status" className="tw-done">✓ {say("Saved at", "सहेजा गया:")} {formatTime12(night.observed_at)}</p>}
    </fieldset>
  </form>;
}
