import React, { useState } from "react";
import { Button, EmptyState, Kpi, Section } from "../ui/index.jsx";
import { blankField, fieldPayload, live, time12, when } from "./liveApi.js";
import { Notice, useAction, useLive, useResource } from "./context.jsx";
import { FarmForm, FieldsEditor, ResourcesEditor, TonightCard } from "./LiveFarmer.jsx";
import CropPhotos from "./CropPhotos.jsx";
import { eventName, serverText } from "./hindi.js";
import { reportPdf, save } from "./pdf.js";
import { fileName, tonightReport } from "./reports.js";

const ROLE = { admin: ["Admin", "एडमिन"], coordinator: ["Coordinator", "समन्वयक"], farmer: ["Farmer", "किसान"] };

function Table({ label, head, children }) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="live-table"><thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody></table>
    </div>
  );
}

export function Board() {
  const { say, user, lang } = useLive();
  const board = useResource("/board");
  const zones = useResource("/zones");
  const act = useAction();
  const [note, setNote] = useState(null);
  if (board.error) return <Notice error={board.error} />;
  if (!board.data || !zones.data) return <p aria-busy="true">…</p>;
  const { counts, farms, night, sending } = board.data;
  const refresh = zone => act.run(async () => {
    const r = await live(`/zones/${zone.zone_id}/refresh`, { method: "POST", body: {} });
    setNote(r.fetched ? say(`${zone.name}: forecast fetched, ${r.farms_checked} farm(s) checked.`, `${zone.name}: पूर्वानुमान आया, ${r.farms_checked} खेत जाँचे।`)
      : serverText(r.message, lang) || say("Not fetched.", "नहीं आया।"));
    board.reload(); zones.reload();
  });
  // Fresh from the server, so the paper matches this moment and not when the page was opened.
  const report = () => act.run(async () => {
    const [b, u, v, z] = await Promise.all(["/board", "/users", "/villages", "/zones"].map(path => live(path)));
    save(await reportPdf(tonightReport({ board: b, users: u.users, villages: v.villages, zones: z.zones }, lang), lang), fileName("tonight-report"));
  });
  const practice = z => z.weather === "practice";
  const switchWeather = zone => {
    const to = practice(zone) ? "real" : "practice";
    if (to === "practice" && !window.confirm(say(
      `Use a simulated cold night for ${zone.name}? Farmers in this zone get practice frost alerts and emails, marked "practice". Use it for training, then switch back.`,
      `${zone.name} के लिए नकली ठंडी रात चलाएँ? इस क्षेत्र के किसानों को "अभ्यास" लिखी चेतावनी और ईमेल मिलेंगे। प्रशिक्षण के बाद वापस बदलें।`))) return;
    act.run(async () => {
      await live(`/zones/${zone.zone_id}`, { method: "PUT", body: { revision: zone.revision, weather: to } });
      setNote(to === "practice" ? say(`${zone.name}: practice cold night is on.`, `${zone.name}: अभ्यास की ठंडी रात चालू।`)
        : say(`${zone.name}: back to real weather.`, `${zone.name}: असली मौसम पर वापस।`));
      board.reload(); zones.reload();
    });
  };
  return <>
    <Section title={say(`Tonight · ${night}`, `आज रात · ${night}`)} id="board"
      actions={<span className="live-row-actions"><Button busy={act.busy} onClick={report}>{say("Download report (PDF)", "रिपोर्ट डाउनलोड करें (PDF)")}</Button>
        <Button onClick={() => { board.reload(); zones.reload(); }}>{say("Refresh", "ताज़ा करें")}</Button></span>}>
      {zones.data.zones.some(practice) && <p className="live-warn" role="status">{say(
        `Practice weather is on for ${zones.data.zones.filter(practice).map(z => z.name).join(", ")}. Alerts there are simulated, not real warnings.`,
        `${zones.data.zones.filter(practice).map(z => z.name).join(", ")} में अभ्यास मौसम चालू है। वहाँ की चेतावनी नकली है।`)}</p>}
      {sending?.paused && <p className="live-warn" role="status">{say("Alert emails are paused by an admin. Alerts still show in the app.",
        "एडमिन ने चेतावनी ईमेल रोके हैं। चेतावनी ऐप में अब भी दिखती है।")}{sending.paused_reason ? ` · ${sending.paused_reason}` : ""}</p>}
      <dl className="kpis live-kpis">
        <Kpi label={say("Farms", "खेत")} value={counts.farms} />
        <Kpi label={say("At risk", "खतरे में")} value={counts.at_risk} tone={counts.at_risk ? "attention" : undefined} />
        <Kpi label={say("Alerts", "चेतावनी")} value={counts.alerts} />
        <Kpi label={say("Read by farmer", "किसान ने पढ़ा")} value={counts.opened} />
        <Kpi label={say("Needs a call", "फ़ोन करें")} value={counts.needs_call}
          sub={counts.needs_call ? say("alert not read", "चेतावनी नहीं पढ़ी") : undefined} tone={counts.needs_call ? "attention" : undefined} />
        <Kpi label={say("Not checked", "जाँच नहीं हुई")} value={counts.not_checked} />
        <Kpi label={say("Registration requests", "पंजीकरण अनुरोध")} value={counts.requests}
          sub={counts.requests ? say("see People", "लोग भाग देखें") : undefined} tone={counts.requests ? "attention" : undefined} />
      </dl>
      {farms.length === 0 ? <EmptyState title={say("No farms yet", "अभी कोई खेत नहीं")}>{say("Add a farm under Farms.", "खेत भाग में जोड़ें।")}</EmptyState> :
        <Table label={say("Farms tonight", "आज रात के खेत")} head={[say("Farm", "खेत"), say("Farmer", "किसान"), say("Status", "स्थिति"),
          say("Alert", "चेतावनी"), say("Forecast", "पूर्वानुमान")]}>
          {farms.map(f => <tr key={f.farm_id}>
            <th scope="row">{f.name}</th><td>{f.owner}</td>
            <td>{f.status === "not_checked" ? say("Not checked", "जाँच नहीं") : f.status === "no_forecast" ? say("No forecast", "पूर्वानुमान नहीं")
              : f.at_risk ? <strong className="live-risk">{say("Frost risk", "पाले का खतरा")}</strong> : say("Clear", "ठीक")}{f.stale && " · " + say("old forecast", "पुराना")}{f.simulated && f.status !== "not_checked" && " · " + say("practice weather", "अभ्यास मौसम")}</td>
            <td>{f.alert ? `${f.alert.status === "active" ? say("Active", "सक्रिय") : say("Cleared", "हटी")} · ${f.alert.opened_at
              ? say(`read ${time12(f.alert.opened_at)}`, `पढ़ी ${time12(f.alert.opened_at)}`) : say("not read", "नहीं पढ़ी")}${
              f.alert.emailed_at ? say(" · emailed", " · ईमेल गया") : ""}${
              f.alert.escalated_at && !f.alert.opened_at && f.alert.status === "active" ? say(" · call the farmer", " · किसान को फ़ोन करें") : ""}` : "—"}</td>
            <td>{when(f.forecast_fetched_at)}</td></tr>)}
        </Table>}
    </Section>
    <Section title={say("Forecasts by zone", "क्षेत्र के अनुसार पूर्वानुमान")} id="zones"
      description={say("Fetched automatically every hour from 3 PM to 7 AM. Fetch now if you need it sooner.",
        "दोपहर 3 से सुबह 7 तक हर घंटे अपने आप आता है।")}>
      {zones.data.zones.length === 0 ? <p>{say("No zones yet.", "अभी कोई क्षेत्र नहीं।")}</p> :
        <ul className="live-list">{zones.data.zones.map(z => (
          <li key={z.zone_id}><span><strong>{z.name}</strong>{practice(z) && <em className="live-practice"> · {say("practice weather", "अभ्यास मौसम")}</em>} · {z.lat}, {z.lon} · {z.forecast.captures
            ? say(`last ${when(z.forecast.latest_fetched_at)}`, `पिछला ${when(z.forecast.latest_fetched_at)}`) : say("none tonight", "आज कोई नहीं")}
            {z.forecast.last_error && <em> · {say(`last attempt failed ${when(z.forecast.last_error_at)}`, `पिछला प्रयास विफल`)}</em>}</span>
            <Button busy={act.busy} onClick={() => refresh(z)}>{say(`Fetch forecast for ${z.name}`, `${z.name} का पूर्वानुमान लाएँ`)}</Button>
            {user.role === "admin" && <Button busy={act.busy} onClick={() => switchWeather(z)}>{practice(z)
              ? say(`Use real weather for ${z.name}`, `${z.name} के लिए असली मौसम`)
              : say(`Use practice cold night for ${z.name}`, `${z.name} के लिए अभ्यास ठंडी रात`)}</Button>}</li>))}</ul>}
      {note && <p role="status">{note}</p>}
      <Notice error={act.error} />
    </Section>
  </>;
}

function NewFarm({ villages, zones, users, crops, onDone }) {
  const { say } = useLive();
  const [village, setVillage] = useState(villages[0]?.village_id || "");
  const vZones = zones.filter(z => z.village_id === village);
  const owners = users.filter(u => u.status === "active" && (
    (u.role === "farmer" && u.village_ids.includes(village)) ||
    (u.role === "admin" && u.farmer_village_ids?.includes(village))));
  const [name, setName] = useState("");
  const [zone, setZone] = useState("");
  const [owner, setOwner] = useState("");
  const [rows, setRows] = useState([blankField(0)]);
  const [resources, setResources] = useState({ crew_hours: 6, pump_hours: 3 });
  const act = useAction();
  if (!villages.length) return <p>{say("Create a village and zone first.", "पहले गाँव और क्षेत्र बनाएँ।")}</p>;
  return (
    <form className="live-form" aria-label={say("New farm", "नया खेत")} onSubmit={e => { e.preventDefault(); act.run(async () => {
      await live("/farms", { method: "POST", body: { name, village_id: village, zone_id: zone || vZones[0]?.zone_id,
        owner_id: owner || owners[0]?.user_id, fields: fieldPayload(rows), resources } });
      setName(""); setRows([blankField(0)]); onDone(); }); }}>
      <label>{say("Farm name", "खेत का नाम")}<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>{say("Village", "गाँव")}<select value={village} onChange={e => setVillage(e.target.value)}>
        {villages.map(v => <option key={v.village_id} value={v.village_id}>{v.name}</option>)}</select></label>
      <label>{say("Weather zone", "मौसम क्षेत्र")}<select value={zone || vZones[0]?.zone_id || ""} onChange={e => setZone(e.target.value)}>
        {vZones.map(z => <option key={z.zone_id} value={z.zone_id}>{z.name}</option>)}</select></label>
      <label>{say("Farmer", "किसान")}<select value={owner || owners[0]?.user_id || ""} onChange={e => setOwner(e.target.value)}>
        {owners.map(u => <option key={u.user_id} value={u.user_id}>{u.name} · {u.email}</option>)}</select></label>
      {(!vZones.length || !owners.length) && <p className="live-warn">{say("This village needs a zone and an invited farmer first.",
        "इस गाँव में पहले एक क्षेत्र और एक किसान चाहिए।")}</p>}
      <FieldsEditor rows={rows} setRows={setRows} crops={crops} />
      <ResourcesEditor value={resources} onChange={setResources} />
      <Button type="submit" variant="primary" busy={act.busy} disabled={!vZones.length || !owners.length}>{say("Create farm", "खेत बनाएँ")}</Button>
      <Notice error={act.error} />
    </form>
  );
}

export function Farms() {
  const { say } = useLive();
  const farms = useResource("/farms");
  const villages = useResource("/villages");
  const zones = useResource("/zones");
  const users = useResource("/users");
  const crops = useResource("/crops");
  const [open, setOpen] = useState(null);
  const act = useAction();
  const all = [farms, villages, zones, users, crops];
  const failed = all.find(r => r.error);
  if (failed) return <Notice error={failed.error} />;
  if (all.some(r => !r.data)) return <p aria-busy="true">…</p>;
  const names = Object.fromEntries(users.data.users.map(u => [u.user_id, u.name]));
  return <>
    <Section title={say("Farms", "खेत")} id="farms">
      {farms.data.farms.length === 0 ? <EmptyState title={say("No farms yet", "अभी कोई खेत नहीं")} /> :
        <ul className="live-list">{farms.data.farms.map(f => (
          <li key={f.farm_id}>
            <span><strong>{f.name}</strong> · {names[f.owner_id]} · {f.fields.length} {say("fields", "खेत")}
              {f.status === "archived" && <em> · {say("archived", "संग्रहीत")}</em>}</span>
            <span className="live-row-actions">
              <Button aria-expanded={open === f.farm_id} onClick={() => setOpen(open === f.farm_id ? null : f.farm_id)}>
                {open === f.farm_id ? say("Close", "बंद करें") : say(`Open ${f.name}`, `${f.name} खोलें`)}</Button>
              <Button busy={act.busy} onClick={() => {
                const archiving = f.status === "active";
                if (archiving && !window.confirm(say(`Archive ${f.name}? It stops getting forecast checks.`, `${f.name} संग्रहीत करें?`))) return;
                act.run(async () => { await live(`/farms/${f.farm_id}`, { method: "PUT",
                  body: { revision: f.revision, status: archiving ? "archived" : "active" } }); farms.reload(); });
              }}>{f.status === "active" ? say("Archive", "संग्रहीत करें") : say("Restore", "वापस लाएँ")}</Button>
            </span>
            {open === f.farm_id && <div className="live-open">
              {f.status === "active" && <TonightCard farm={f} crops={crops.data.crops} />}
              <FarmForm farm={f} crops={crops.data.crops} onSaved={farms.reload} />
              <CropPhotos farm={f} canAdd={false} canDelete />
            </div>}
          </li>))}</ul>}
      <Notice error={act.error} />
    </Section>
    <Section title={say("Add a farm", "खेत जोड़ें")} id="new-farm">
      <NewFarm villages={villages.data.villages} zones={zones.data.zones} users={users.data.users}
        crops={crops.data.crops} onDone={farms.reload} />
    </Section>
  </>;
}

// What happened to an invitation, with the text to pass on by hand (WhatsApp, print) when email cannot reach them.
function InviteResult({ result }) {
  const { say } = useLive();
  const [copied, setCopied] = useState(false);
  const { user, invite } = result;
  const link = `${window.location.origin}/?app=live`;
  const text = /https?:\/\//.test(invite.text) ? invite.text : `${invite.text}\n${link}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); }
    catch { document.getElementById("invite-text")?.select(); }  // no clipboard access: the text is selected instead
  };
  return <div className="live-form" data-testid="invite-result">
    <p role="status" className={invite.emailed ? "live-ok" : "live-warn"}>{invite.off
      ? say(`${user.name} was added. The demo sends no email; this is the message they would get.`,
        `${user.name} जुड़ गए। डेमो में ईमेल नहीं जाता; उन्हें यह संदेश मिलता।`) : !invite.emailed
      ? say(`${user.name} can sign in, but the email to ${user.email} could not be sent. Send them this message yourself.`,
        `${user.name} साइन इन कर सकते हैं, पर ${user.email} पर ईमेल नहीं जा सका। यह संदेश उन्हें खुद भेजें।`)
      : invite.printed
        ? say(`${user.name} was added. This server only prints emails in its terminal, so send them this message yourself.`,
          `${user.name} जुड़ गए। यह सर्वर ईमेल केवल टर्मिनल में छापता है, इसलिए यह संदेश उन्हें खुद भेजें।`)
        : say(`Invitation sent to ${user.email}.`, `${user.email} पर निमंत्रण भेजा गया।`)}</p>
    <label>{say("Invitation message", "निमंत्रण संदेश")}
      <textarea id="invite-text" readOnly rows={7} value={text} onFocus={e => e.currentTarget.select()} /></label>
    <Button onClick={copy}>{copied ? say("Copied", "कॉपी हो गया") : say("Copy invitation", "निमंत्रण कॉपी करें")}</Button>
  </div>;
}

export function People() {
  const { say, user } = useLive();
  const users = useResource("/users");
  const villages = useResource("/villages");
  const act = useAction();
  const [form, setForm] = useState({ email: "", name: "", role: "farmer", village_ids: [], language: "hi" });
  const [invited, setInvited] = useState(null);
  if (users.error || villages.error) return <Notice error={users.error || villages.error} />;
  if (!users.data || !villages.data) return <p aria-busy="true">…</p>;
  const vnames = Object.fromEntries(villages.data.villages.map(v => [v.village_id, v.name]));
  const roles = user.role === "admin" ? ["farmer", "coordinator", "admin"] : ["farmer"];
  const pending = users.data.users.filter(u => u.status === "pending");
  const decide = (u, status) => {
    if (status === "rejected" && !window.confirm(say(`Reject ${u.name}? They will not be able to sign in.`, `${u.name} को अस्वीकार करें?`))) return;
    act.run(async () => { await live(`/users/${u.user_id}`, { method: "PUT", body: { revision: u.revision, status } }); users.reload(); });
  };
  return <>
    <Section title={say(`Registration requests (${pending.length})`, `पंजीकरण अनुरोध (${pending.length})`)} id="requests"
      description={say("Farmers who registered themselves and confirmed their email. Approve only people you can verify belong to the village.",
        "जिन किसानों ने खुद पंजीकरण किया और ईमेल पक्का किया। केवल उन्हीं को मंज़ूर करें जिन्हें आप गाँव का जानते हैं।")}>
      {pending.length === 0 ? <p className="muted">{say("No requests waiting.", "कोई अनुरोध नहीं।")}</p> :
        <ul className="live-list">{pending.map(u => <li key={u.user_id}>
          <span><strong>{u.name}</strong> · {u.email} · {u.village_ids.map(v => vnames[v] || v).join(", ")} ·{" "}
            {say(`asked ${when(u.requested_at)}`, `${when(u.requested_at)} को`)}</span>
          <span className="live-row-actions">
            <Button variant="primary" busy={act.busy} onClick={() => decide(u, "active")}>{say(`Approve ${u.name}`, `${u.name} को मंज़ूर करें`)}</Button>
            <Button busy={act.busy} onClick={() => decide(u, "rejected")}>{say(`Reject ${u.name}`, `${u.name} को अस्वीकार करें`)}</Button>
          </span></li>)}</ul>}
    </Section>
    <Section title={say("People", "लोग")} id="people">
      <Table label={say("People", "लोग")} head={[say("Name", "नाम"), say("Email", "ईमेल"), say("Role", "भूमिका"),
        say("Villages", "गाँव"), say("Status", "स्थिति"), ""]}>
        {users.data.users.map(u => <tr key={u.user_id}>
          <th scope="row">{u.name}</th><td>{u.email}</td><td>{say(...ROLE[u.role])}</td>
          <td>{u.village_ids.map(v => vnames[v] || v).join(", ") || "—"}</td>
          <td>{{ active: say("Active", "सक्रिय"), disabled: say("Disabled", "बंद"), pending: say("Waiting for approval", "मंज़ूरी बाकी"),
            rejected: say("Rejected", "अस्वीकृत") }[u.status]}{u.consent?.version ? "" : " · " + say("not signed in yet", "अभी साइन इन नहीं")}</td>
          <td>{u.user_id !== user.user_id && u.status === "active" && !u.consent?.version && (user.role === "admin" || u.role === "farmer") &&
            <Button busy={act.busy} onClick={() => { setInvited(null); act.run(async () => {
              setInvited(await live(`/users/${u.user_id}/invite`, { method: "POST", body: {} })); users.reload();
              document.getElementById("invite")?.scrollIntoView({ block: "start" }); }); }}>
              {say(`Send invitation to ${u.name}`, `${u.name} को निमंत्रण भेजें`)}</Button>}
            {u.user_id !== user.user_id && ["active", "disabled"].includes(u.status) && <Button busy={act.busy} onClick={() => {
            const disabling = u.status === "active";
            if (disabling && !window.confirm(say(`Disable ${u.name}? They are signed out at their next request.`, `${u.name} को बंद करें?`))) return;
            act.run(async () => { await live(`/users/${u.user_id}`, { method: "PUT",
              body: { revision: u.revision, status: disabling ? "disabled" : "active" } }); users.reload(); });
          }}>{u.status === "active" ? say(`Disable ${u.name}`, `${u.name} बंद करें`) : say(`Enable ${u.name}`, `${u.name} चालू करें`)}</Button>}
            {user.role === "admin" && u.user_id !== user.user_id && <Button busy={act.busy} onClick={() => {
              if (!window.confirm(say(`Delete ${u.name} with their farms and photos? This cannot be undone.`,
                `${u.name} को उनके खेत और फोटो सहित हटाएँ? यह वापस नहीं होगा।`))) return;
              act.run(async () => { await live(`/users/${u.user_id}`, { method: "DELETE" }); users.reload(); });
            }}>{say(`Delete ${u.name}`, `${u.name} हटाएँ`)}</Button>}</td>
        </tr>)}
      </Table>
      <Notice error={act.error} />
    </Section>
    <Section title={say("Invite someone", "किसी को जोड़ें")} id="invite"
      description={say("They get an email with a link to sign in. A code is sent each time; there is no password.",
        "उन्हें साइन इन के लिंक वाला ईमेल जाएगा। हर बार कोड आएगा; पासवर्ड नहीं है।")}>
      <form className="live-form" onSubmit={e => { e.preventDefault(); setInvited(null); act.run(async () => {
        setInvited(await live("/users", { method: "POST", body: form }));
        setForm({ ...form, email: "", name: "" }); users.reload(); }); }}>
        <label>{say("Name", "नाम")}<input required maxLength={80} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label>{say("Email", "ईमेल")}<input type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
        <label>{say("Role", "भूमिका")}<select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
          {roles.map(r => <option key={r} value={r}>{say(...ROLE[r])}</option>)}</select></label>
        <label>{say("Language", "भाषा")}<select value={form.language} onChange={e => setForm({ ...form, language: e.target.value })}>
          <option value="hi">हिन्दी</option><option value="en">English</option></select></label>
        <fieldset><legend>{say("Villages", "गाँव")}</legend>
          {villages.data.villages.map(v => <label key={v.village_id} className="live-check">
            <input type="checkbox" checked={form.village_ids.includes(v.village_id)} onChange={e => setForm({ ...form,
              village_ids: e.target.checked ? [...form.village_ids, v.village_id] : form.village_ids.filter(x => x !== v.village_id) })} />
            {v.name}</label>)}
        </fieldset>
        <Button type="submit" variant="primary" busy={act.busy}>{say("Invite", "जोड़ें")}</Button>
      </form>
      <Notice error={act.error} />
      {invited && <InviteResult key={invited.user.user_id} result={invited} />}
    </Section>
  </>;
}

export function Places() {
  const { say, user } = useLive();
  const villages = useResource("/villages");
  const zones = useResource("/zones");
  const act = useAction();
  const [v, setV] = useState({ name: "", district: "", state: "" });
  const [z, setZ] = useState({ village_id: "", name: "", lat: "", lon: "" });
  if (villages.error || zones.error) return <Notice error={villages.error || zones.error} />;
  if (!villages.data || !zones.data) return <p aria-busy="true">…</p>;
  const isAdmin = user.role === "admin";
  return <>
    <Section title={say("Villages and weather zones", "गाँव और मौसम क्षेत्र")} id="places">
      {villages.data.villages.length === 0 ? <EmptyState title={say("No villages yet", "अभी कोई गाँव नहीं")} /> :
        <ul className="live-list">{villages.data.villages.map(vil => <li key={vil.village_id}>
          <span><strong>{vil.name}</strong> · {vil.district}, {vil.state}</span>
          <span className="small">{zones.data.zones.filter(x => x.village_id === vil.village_id)
            .map(x => `${x.name} (${x.lat}, ${x.lon})`).join(" · ") || say("No zone", "कोई क्षेत्र नहीं")}</span></li>)}</ul>}
    </Section>
    {isAdmin && <Section title={say("Add a village", "गाँव जोड़ें")} id="new-village">
      <form className="live-form" onSubmit={e => { e.preventDefault(); act.run(async () => {
        await live("/villages", { method: "POST", body: v }); setV({ name: "", district: "", state: "" }); villages.reload(); }); }}>
        {[["name", "Village", "गाँव"], ["district", "District", "ज़िला"], ["state", "State", "राज्य"]].map(([k, en, hi]) =>
          <label key={k}>{say(en, hi)}<input required maxLength={80} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></label>)}
        <Button type="submit" variant="primary" busy={act.busy}>{say("Add village", "गाँव जोड़ें")}</Button>
      </form>
    </Section>}
    {isAdmin && villages.data.villages.length > 0 && <Section title={say("Add a weather zone", "मौसम क्षेत्र जोड़ें")} id="new-zone"
      description={say("Use a point in the middle of the fields, not anyone's home. Forecasts are fetched for this point.",
        "खेतों के बीच का एक बिंदु चुनें, किसी का घर नहीं।")}>
      <form className="live-form" onSubmit={e => { e.preventDefault(); act.run(async () => {
        await live("/zones", { method: "POST", body: { village_id: z.village_id || villages.data.villages[0].village_id,
          name: z.name, lat: Number(z.lat), lon: Number(z.lon) } });
        setZ({ ...z, name: "", lat: "", lon: "" }); zones.reload(); }); }}>
        <label>{say("Village", "गाँव")}<select value={z.village_id || villages.data.villages[0].village_id}
          onChange={e => setZ({ ...z, village_id: e.target.value })}>
          {villages.data.villages.map(x => <option key={x.village_id} value={x.village_id}>{x.name}</option>)}</select></label>
        <label>{say("Zone name", "क्षेत्र का नाम")}<input required maxLength={80} value={z.name} onChange={e => setZ({ ...z, name: e.target.value })} /></label>
        <label>{say("Latitude", "अक्षांश")}<input type="number" step="0.0001" min="6" max="37.5" required value={z.lat} onChange={e => setZ({ ...z, lat: e.target.value })} /></label>
        <label>{say("Longitude", "देशांतर")}<input type="number" step="0.0001" min="68" max="97.5" required value={z.lon} onChange={e => setZ({ ...z, lon: e.target.value })} /></label>
        <Button type="submit" variant="primary" busy={act.busy}>{say("Add zone", "क्षेत्र जोड़ें")}</Button>
      </form>
    </Section>}
    <Notice error={act.error} />
  </>;
}

export function Audit() {
  const { say, lang } = useLive();
  const audit = useResource("/audit");
  if (audit.error) return <Notice error={audit.error} />;
  if (!audit.data) return <p aria-busy="true">…</p>;
  return (
    <Section title={say("Audit log", "रिकॉर्ड")} id="audit" description={say("The latest 200 changes, sign-ins and forecast fetches.",
      "पिछले 200 बदलाव, साइन इन और पूर्वानुमान।")}>
      <Table label={say("Audit log", "रिकॉर्ड")} head={[say("When", "कब"), say("Who", "कौन"), say("What", "क्या"), say("Record", "रिकॉर्ड")]}>
        {audit.data.events.map(e => <tr key={e.sk || e.at + e.action}>
          <td>{when(e.at)}</td><td>{e.actor_email || say("System", "सिस्टम")}</td><th scope="row">{eventName(e.action, lang)}</th><td>{e.target}</td></tr>)}
      </Table>
    </Section>
  );
}
