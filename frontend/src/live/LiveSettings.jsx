import React, { useEffect, useState } from "react";
import { Button, Section } from "../ui/index.jsx";
import { live, when } from "./liveApi.js";
import { Notice, useAction, useLive, useResource } from "./context.jsx";
import { cropName } from "./hindi.js";
import { reportPdf, save } from "./pdf.js";
import { fileName, myReport } from "./reports.js";

// Admin settings: the pause switch for every outgoing email, and reminder timing.
export function Settings() {
  const { say, user } = useLive();
  const res = useResource("/settings");
  const act = useAction();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (res.data) setForm(res.data.settings); }, [res.data]);
  if (res.error) return <Notice error={res.error} />;
  if (!form) return <p aria-busy="true">…</p>;
  const isAdmin = user.role === "admin";
  const set = (key, value) => { setSaved(false); setForm(f => ({ ...f, [key]: value })); };
  const save = e => {
    e.preventDefault();
    act.run(async () => {
      const r = await live("/settings", { method: "PUT", body: {
        revision: form.revision, paused: form.paused, paused_reason: form.paused_reason,
        email_alerts: form.email_alerts, reminder_minutes: Number(form.reminder_minutes),
        coordinator_minutes: Number(form.coordinator_minutes) } });
      setForm(r.settings); setSaved(true);
    });
  };
  const consoleOnly = res.data.email === "console";
  return (
    <Section title={say("Alert settings", "चेतावनी सेटिंग")} id="settings"
      description={say("Alerts always show in the app. These settings control the emails that go with them.",
        "चेतावनी ऐप में हमेशा दिखती है। ये सेटिंग उसके साथ जाने वाले ईमेल के लिए हैं।")}>
      {form.paused && <p className="live-warn" role="status">{say("All alert emails are paused", "सभी चेतावनी ईमेल रुके हैं")}
        {form.paused_reason ? ` · ${form.paused_reason}` : ""}</p>}
      {res.data.email === "off" && <p className="small muted">{say("The demo never sends email, whatever is chosen here.",
        "यहाँ कुछ भी चुनें, डेमो कभी ईमेल नहीं भेजता।")}</p>}
      {consoleOnly && <p className="small muted">{say("This server has no email service: messages are printed in the server terminal only.",
        "इस सर्वर पर ईमेल सेवा नहीं है: संदेश केवल सर्वर टर्मिनल में छपते हैं।")}</p>}
      <form className="live-form" onSubmit={save} aria-label={say("Alert settings", "चेतावनी सेटिंग")}>
        <fieldset disabled={!isAdmin || act.busy}>
          <label className="live-check"><input type="checkbox" checked={form.paused} onChange={e => set("paused", e.target.checked)} />
            {say("Pause all alert emails (reminders and coordinator emails too)", "सभी चेतावनी ईमेल रोकें (याद दिलाने और समन्वयक ईमेल भी)")}</label>
          {form.paused && <label>{say("Reason (shown on the board)", "कारण (बोर्ड पर दिखेगा)")}
            <input maxLength={200} value={form.paused_reason} onChange={e => set("paused_reason", e.target.value)} /></label>}
          <label className="live-check"><input type="checkbox" checked={form.email_alerts} onChange={e => set("email_alerts", e.target.checked)} />
            {say("Email farmers when a frost alert starts", "पाले की चेतावनी शुरू होने पर किसानों को ईमेल करें")}</label>
          <label>{say("Remind the farmer if not read after (minutes)", "न पढ़ने पर किसान को याद दिलाएँ (मिनट बाद)")}
            <input type="number" min={10} max={240} required value={form.reminder_minutes} onChange={e => set("reminder_minutes", e.target.value)} /></label>
          <label>{say("Tell the coordinator if still not read after (minutes)", "फिर भी न पढ़ने पर समन्वयक को बताएँ (मिनट बाद)")}
            <input type="number" min={15} max={480} required value={form.coordinator_minutes} onChange={e => set("coordinator_minutes", e.target.value)} /></label>
          {isAdmin && <Button type="submit" variant="primary" busy={act.busy}>{say("Save settings", "सेटिंग सहेजें")}</Button>}
        </fieldset>
        <p className="small muted">{say("Reminders are checked with each hourly forecast refresh, so they can arrive up to an hour later than set.",
          "याद दिलाना हर घंटे के पूर्वानुमान के साथ जाँचा जाता है, इसलिए यह एक घंटे तक देर से आ सकता है।")}
          {form.updated_at && ` ${say("Last changed", "पिछला बदलाव")} ${when(form.updated_at)}.`}</p>
        {saved && <p role="status" className="live-ok">{say("Settings saved.", "सेटिंग सहेजी गई।")}</p>}
        <Notice error={act.error} />
      </form>
    </Section>
  );
}

function RuleEditor({ rule, onSaved }) {
  const { say } = useLive();
  const act = useAction();
  const [form, setForm] = useState({ threshold_c: rule.threshold_c, source: rule.source || "", placeholder: rule.placeholder, reason: "" });
  const [history, setHistory] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  return (
    <form className="live-form" aria-label={say(`Edit ${rule.crop} ${rule.stage}`, `${cropName(rule.crop, rule.stage, "hi")} बदलें`)}
      onSubmit={e => { e.preventDefault(); act.run(async () => {
        await live(`/crops/${rule.crop}/${rule.stage}`, { method: "PUT", body: { ...form,
          threshold_c: Number(form.threshold_c), version: rule.version } });
        onSaved();
      }); }}>
      <label>{say("Damage below (°C)", "इससे नीचे नुकसान (°C)")}<input type="number" step="0.1" min={-10} max={5} required
        value={form.threshold_c} onChange={e => set("threshold_c", e.target.value)} /></label>
      <label className="live-check"><input type="checkbox" checked={form.placeholder} onChange={e => set("placeholder", e.target.checked)} />
        {say("Placeholder (not yet checked against a source)", "अस्थायी मान (स्रोत से जाँचा नहीं)")}</label>
      <label>{say("Source link", "स्रोत लिंक")}<input type="url" maxLength={300} required={!form.placeholder}
        placeholder="https://…" value={form.source} onChange={e => set("source", e.target.value)} /></label>
      <label>{say("Reason for the change", "बदलाव का कारण")}<input required minLength={5} maxLength={300}
        value={form.reason} onChange={e => set("reason", e.target.value)} /></label>
      <Button type="submit" variant="primary" busy={act.busy}>{say("Save new version", "नया संस्करण सहेजें")}</Button>
      <Notice error={act.error} />
      <details onToggle={e => e.currentTarget.open && !history &&
        live(`/crops/${rule.crop}/${rule.stage}/history`).then(setHistory, () => setHistory({ versions: [] }))}>
        <summary>{say("Earlier versions", "पिछले संस्करण")}</summary>
        {!history ? <p aria-busy="true">…</p> : <ol className="live-list">
          {history.versions.map(v => <li key={v.version}><span>v{v.version} · {v.threshold_c} °C
            {v.placeholder ? say(" · placeholder", " · अस्थायी") : ""} · {v.reason} · {v.updated_by_name} · {when(v.updated_at)}</span></li>)}
          <li><span>v0 · {history.original.threshold_c} °C · {say("original value", "मूल मान")}</span></li>
        </ol>}
      </details>
    </form>
  );
}

// Crop damage thresholds: the numbers tonight's check compares field temperatures against.
export function CropRules() {
  const { say, user, lang } = useLive();
  const crops = useResource("/crops");
  const [open, setOpen] = useState(null);
  if (crops.error) return <Notice error={crops.error} />;
  if (!crops.data) return <p aria-busy="true">…</p>;
  return (
    <Section title={say("Crop rules", "फसल नियम")} id="crops"
      description={say("The temperature below which each crop stage is damaged. Every change is saved as a new version with a reason, and applies from the next check.",
        "किस तापमान से नीचे फसल को नुकसान होता है। हर बदलाव कारण के साथ नए संस्करण के रूप में सहेजा जाता है और अगली जाँच से लागू होता है।")}>
      <ul className="live-list live-rules">{crops.data.crops.map(r => {
        const key = `${r.crop}/${r.stage}`;
        return <li key={key}>
          <span><strong>{cropName(r.crop, r.stage, lang)}</strong> · {say(`damage below ${r.threshold_c} °C`, `${r.threshold_c} °C से नीचे नुकसान`)}
            {" · "}{r.placeholder ? <em>{say("placeholder", "अस्थायी")}</em> : say("sourced", "स्रोत सहित")}
            {" · "}v{r.version}{r.source && <> · <a href={r.source} target="_blank" rel="noreferrer">{say("source", "स्रोत")}</a></>}</span>
          {user.role === "admin" && <Button onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
            {open === key ? say("Close", "बंद करें") : say(`Edit ${r.crop} ${r.stage.replace(/_/g, " ")}`, `${cropName(r.crop, r.stage, "hi")} बदलें`)}</Button>}
          {open === key && <RuleEditor rule={r} onSaved={() => { setOpen(null); crops.reload(); }} />}
        </li>;
      })}</ul>
    </Section>
  );
}

// Everyone's own data: download it, or delete the account and everything tied to it.
export function MyData() {
  const { say, user, lang, signedOut } = useLive();
  const act = useAction();
  const [confirm, setConfirm] = useState("");
  const [downloaded, setDownloaded] = useState(false);
  const download = () => act.run(async () => {
    const [data, { villages }] = await Promise.all([live("/me/export"), live("/villages")]);
    save(await reportPdf(myReport(data, Object.fromEntries(villages.map(v => [v.village_id, v.name])), lang), lang), fileName("my-report"));
    setDownloaded(true);
  });
  const erase = e => {
    e.preventDefault();
    if (!window.confirm(say("Delete your account, farms and photos for good? This cannot be undone.",
      "अपना खाता, खेत और फोटो हमेशा के लिए हटाएँ? यह वापस नहीं होगा।"))) return;
    act.run(async () => { await live("/me/delete", { method: "POST", body: { confirm_email: confirm } }); signedOut(); });
  };
  return <>
    <Section title={say("Your data", "आपका डेटा")} id="my-data"
      description={user.role === "farmer"
        ? say("A PDF to keep or print: your details, farms, frost alerts, work done, morning checks and photo list.",
          "रखने या छापने के लिए PDF: आपकी जानकारी, खेत, पाले की चेतावनियाँ, किया गया काम, सुबह की जाँच और फोटो सूची।")
        : say("A PDF with your details and your latest actions. For farms and alerts, use Download report on the Tonight board.",
          "आपकी जानकारी और पिछले कामों की PDF। खेतों और चेतावनियों के लिए “आज रात” में रिपोर्ट डाउनलोड करें।")}>
      <Button onClick={download} busy={act.busy}>{say("Download my report (PDF)", "मेरी रिपोर्ट डाउनलोड करें (PDF)")}</Button>
      {downloaded && <p role="status" className="live-ok">{say("Downloaded.", "डाउनलोड हो गया।")}</p>}
    </Section>
    {user.can_switch_back ? <p>{say("Switch to admin to delete your entire account.", "पूरा खाता हटाने के लिए एडमिन पर लौटें।")}</p> :
    <Section title={say("Delete my account", "मेरा खाता हटाएँ")} id="delete-account"
      description={say("Removes your profile, your farms, their photos and nightly checks, and signs you out everywhere. The activity log keeps only an anonymous line.",
        "आपकी प्रोफ़ाइल, खेत, फोटो और रात की जाँच हट जाएगी और आप हर जगह से साइन आउट हो जाएँगे। रिकॉर्ड में केवल बिना नाम की पंक्ति रहेगी।")}>
      <form className="live-form" onSubmit={erase} aria-label={say("Delete my account", "मेरा खाता हटाएँ")}>
        <label>{say(`Type your email (${user.email}) to confirm`, `पक्का करने के लिए अपना ईमेल (${user.email}) लिखें`)}
          <input type="email" required autoComplete="off" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
        <Button type="submit" busy={act.busy} disabled={confirm.trim().toLowerCase() !== user.email}>
          {say("Delete my account", "मेरा खाता हटाएँ")}</Button>
      </form>
    </Section>}
    <Notice error={act.error} />
  </>;
}
