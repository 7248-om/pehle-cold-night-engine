import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Icon } from "../ui/index.jsx";
import { clearDraft } from "../claimRecord.js";
import { live, LiveError, navFor, setDateLanguage, token } from "./liveApi.js";
import { LiveContext, Notice, useAction, useLive, useResource } from "./context.jsx";
import { FarmerTonight, MyFarm } from "./LiveFarmer.jsx";
import { Audit, Board, Farms, People, Places } from "./LiveAdmin.jsx";
import { CropRules, MyData, Settings } from "./LiveSettings.jsx";
import { Messages } from "./LiveMessages.jsx";
import "./live.css";

// The real website: accounts, farms and forecasts.
function NoticeList({ say }) {
  return (
    <ul className="live-notice">
      <li>{say("Pehle stores your name, email, village, and the fields and resources you enter.",
        "पहले आपका नाम, ईमेल, गाँव और आपके खेतों की जानकारी रखता है।")}</li>
      <li>{say("It uses public weather forecasts for your zone. Forecasts can be wrong.",
        "यह आपके क्षेत्र के मौसम पूर्वानुमान का उपयोग करता है। पूर्वानुमान गलत हो सकता है।")}</li>
      <li>{say("Advice is guidance, not an order. Some numbers are placeholders until an agronomist reviews them.",
        "सलाह केवल मार्गदर्शन है। कुछ आँकड़े अभी अनुमान हैं।")}</li>
      <li>{say("Your coordinator and admins can see your farm. Ask them to correct or delete your data.",
        "आपके समन्वयक और एडमिन आपका खेत देख सकते हैं। डेटा बदलने या हटाने के लिए उनसे कहें।")}</li>
    </ul>
  );
}

function Register({ say, lang, onSent, onCancel }) {
  const [villages, setVillages] = useState(null);
  const [version, setVersion] = useState(null);
  const [form, setForm] = useState({ name: "", email: "", village_id: "", language: lang });
  useEffect(() => setForm(f => ({ ...f, language: lang })), [lang]);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    live("/public/villages").then(d => { setVillages(d.villages); setVersion(d.consent_version); }, setError);
  }, []);
  const set = patch => setForm(f => ({ ...f, ...patch }));
  return (
    <form className="live-form" aria-label={say("Register", "पंजीकरण")} onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError(null);
      try {
        await live("/auth/register", { method: "POST", body: { ...form,
          village_id: form.village_id || villages[0]?.village_id, consent_version: version } });
        onSent(form.email);
      } catch (err) { setError(err); } finally { setBusy(false); }
    }}>
      <h2>{say("Register as a farmer", "किसान के रूप में पंजीकरण")}</h2>
      {villages && villages.length === 0 && <p className="live-warn">{say("No villages are open yet. Ask your coordinator.",
        "अभी कोई गाँव नहीं जुड़ा है। अपने समन्वयक से पूछें।")}</p>}
      <label>{say("Your name", "आपका नाम")}<input required maxLength={80} autoComplete="name" value={form.name}
        onChange={e => set({ name: e.target.value })} /></label>
      <label>{say("Email", "ईमेल")}<input type="email" required autoComplete="email" value={form.email}
        onChange={e => set({ email: e.target.value })} /></label>
      <label>{say("Village", "गाँव")}<select required value={form.village_id || villages?.[0]?.village_id || ""}
        onChange={e => set({ village_id: e.target.value })}>
        {(villages || []).map(v => <option key={v.village_id} value={v.village_id}>{v.name} · {v.district}, {v.state}</option>)}
      </select></label>
      <label>{say("Language", "भाषा")}<select value={form.language} onChange={e => set({ language: e.target.value })}>
        <option value="hi">हिन्दी</option><option value="en">English</option></select></label>
      <NoticeList say={say} />
      <label className="live-check"><input type="checkbox" required checked={agree} onChange={e => setAgree(e.target.checked)} />
        {say("I have read this notice and agree", "मैंने यह सूचना पढ़ ली है और सहमत हूँ")}</label>
      <Button type="submit" variant="primary" busy={busy} disabled={!villages?.length || !agree}>
        {say("Register and send code", "पंजीकरण करें और कोड भेजें")}</Button>
      <Button onClick={onCancel}>{say("I already have an account", "मेरा खाता पहले से है")}</Button>
      <p className="small muted">{say("A coordinator checks every registration before you can see farm advice.",
        "खेत की सलाह देखने से पहले समन्वयक हर पंजीकरण की जाँच करते हैं।")}</p>
      <Notice error={error} />
    </form>
  );
}

function SignIn({ onDone, say, lang }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async fn => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <div className="app login-page">
      <main id="main" className="login-card" aria-labelledby="live-login-title">
        <div className="login-top"><span className="brand-mark"><Icon name="moon" size={20} /></span>
          <LanguageSwitch light /></div>
        <h1 id="live-login-title">{say("Sign in to Pehle", "पहले में साइन इन करें")}</h1>
        {import.meta.env.VITE_SES_SANDBOX === "true" && <p className="live-warn">{say(
          "New here? Ask your coordinator to add your email before you sign in.",
          "पहली बार आए हैं? साइन इन करने से पहले समन्वयक से अपना ईमेल जुड़वाएँ।")}</p>}
        {step === "register" && <Register say={say} lang={lang} onCancel={() => setStep("email")}
          onSent={sentTo => { setEmail(sentTo); setStep("code"); }} />}
        {step === "email" && (
          <form className="live-form" onSubmit={e => { e.preventDefault(); run(async () => {
            await live("/auth/code", { method: "POST", body: { email } }); setStep("code"); }); }}>
            <label>{say("Email", "ईमेल")}
              <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
            </label>
            <Button type="submit" variant="primary" busy={busy}>{say("Send sign-in code", "कोड भेजें")}</Button>
            <Button onClick={() => { setError(null); setStep("register"); }}>{say("New farmer? Register", "नए किसान? पंजीकरण करें")}</Button>
          </form>
        )}
        {step === "code" && (
          <form className="live-form" onSubmit={e => { e.preventDefault(); run(async () => {
            const data = await live("/auth/verify", { method: "POST", body: { email, code } });
            token.set(data.token); onDone(data.user); }); }}>
            <p role="status">{say(`If ${email} can sign in, a 6-digit code is on its way. It works for 10 minutes.`,
              `अगर ${email} से साइन इन हो सकता है, तो 6 अंकों का कोड भेजा गया है। यह 10 मिनट चलेगा।`)}</p>
            <label>{say("Code", "कोड")}
              <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
                value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
            </label>
            <Button type="submit" variant="primary" busy={busy}>{say("Sign in", "साइन इन")}</Button>
            <Button onClick={() => { setStep("email"); setCode(""); setError(null); }}>{say("Use another email", "दूसरा ईमेल")}</Button>
          </form>
        )}
        <Notice error={error} />
        {step === "email" && <section className="live-guest" aria-labelledby="guest-title">
          <h2 id="guest-title">{say("Just looking? Try the demo", "बस देखना है? डेमो आज़माएँ")}</h2>
          <p className="small">{say("No email needed. You get your own copy with made-up farmers. Nothing you do here reaches real farmers, and it is deleted after a day.",
            "ईमेल की ज़रूरत नहीं। आपको काल्पनिक किसानों वाली अपनी अलग कॉपी मिलेगी। यहाँ किया कुछ भी असली किसानों तक नहीं पहुँचता और एक दिन बाद मिट जाता है।")}</p>
          <div className="live-guest-go">{[["farmer", "Try as a farmer", "किसान बनकर देखें"], ["admin", "Try as an admin", "एडमिन बनकर देखें"]].map(([role, en, hi]) =>
            <Button key={role} busy={busy} onClick={() => run(async () => {
              const data = await live("/auth/guest", { method: "POST", body: { role, language: lang } });
              token.set(data.token); onDone(data.user); })}>{say(en, hi)}</Button>)}</div>
        </section>}
      </main>
    </div>
  );
}

function LanguageSwitch({ light = false }) {
  const { say, lang, setLang } = useLive();
  return <div role="group" aria-label={say("Language", "भाषा")} className={light ? "live-lang live-lang-light" : "live-lang"}>
    <button type="button" lang="hi" aria-pressed={lang === "hi"} onClick={() => setLang("hi")}>हिन्दी</button>
    <button type="button" lang="en" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
  </div>;
}

function Waiting({ user, say, signOut, reload }) {
  return (
    <div className="app login-page">
      <main id="main" className="login-card" aria-labelledby="waiting-title" data-testid="live-waiting">
        <LanguageSwitch light />
        <h1 id="waiting-title">{say("Waiting for approval", "मंज़ूरी का इंतज़ार")}</h1>
        <p>{say(`Thank you, ${user.name}. Your email is confirmed. A coordinator for your village will check your registration.`,
          `धन्यवाद, ${user.name}। आपका ईमेल पक्का हो गया है। आपके गाँव के समन्वयक आपका पंजीकरण जाँचेंगे।`)}</p>
        <p className="small muted">{say("Once approved, sign in again with your email to add your fields.",
          "मंज़ूरी के बाद अपने ईमेल से फिर साइन इन करें और अपने खेत जोड़ें।")}</p>
        <Button variant="primary" onClick={reload}>{say("Check again", "फिर जाँचें")}</Button>
        <Button onClick={signOut}>{say("Sign out", "साइन आउट")}</Button>
        <Button onClick={async () => {
          if (!window.confirm(say("Withdraw your registration and delete your details?", "अपना पंजीकरण वापस लें और जानकारी हटाएँ?"))) return;
          try { await live("/me/delete", { method: "POST", body: { confirm_email: user.email } }); } catch { /* signed out below */ }
          signOut();
        }}>{say("Withdraw my registration", "मेरा पंजीकरण वापस लें")}</Button>
      </main>
    </div>
  );
}

function Consent({ version, onDone, say, signOut }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return (
    <div className="app login-page">
      <main id="main" className="login-card live-consent" aria-labelledby="consent-title">
        <LanguageSwitch light />
        <h1 id="consent-title">{say("Before you start", "शुरू करने से पहले")}</h1>
        <NoticeList say={say} />
        <Button variant="primary" busy={busy} onClick={async () => {
          setBusy(true); setError(null);
          try { onDone((await live("/me/consent", { method: "PUT", body: { version } })).user); }
          catch (e) { setError(e); setBusy(false); }
        }}>{say("I understand, continue", "मैं समझ गया, आगे बढ़ें")}</Button>
        <Button onClick={signOut}>{say("Sign out", "साइन आउट")}</Button>
        <Notice error={error} />
        <p className="small muted">{say(`Notice version ${version}`, `सूचना संस्करण ${version}`)}</p>
      </main>
    </div>
  );
}

const SCREENS = { tonight: FarmerTonight, plan: FarmerTonight, farm: MyFarm, board: Board, farms: Farms, people: People,
  places: Places, audit: Audit, settings: Settings, crops: CropRules, data: MyData, messages: Messages };

function FarmerEnrollment({ say, onJoin, busy, onSetup, onCancel }) {
  const { data, error } = useResource("/villages");
  return <section className="live-enrol">
    <h2>{say("Set up my farmer profile", "अपना किसान प्रोफ़ाइल बनाएँ")}</h2>
    <Notice error={error} />
    {!data && !error && <p>{say("Loading villages…", "गाँव लोड हो रहे हैं…")}</p>}
    {data && (data.villages.length ? <form className="live-form" onSubmit={e => {
      e.preventDefault(); onJoin(new FormData(e.currentTarget).get("village"));
    }}>
      <p>{say("Use the same email. Your admin access stays available.", "ईमेल वही रहेगा। आप फिर से एडमिन बनकर काम कर सकते हैं।")}</p>
      <label>{say("My village", "मेरा गाँव")}
        <select name="village" required defaultValue="">
          <option value="" disabled>{say("Choose a village", "गाँव चुनें")}</option>
          {data.villages.map(v => <option key={v.village_id} value={v.village_id}>{v.name} · {v.district}, {v.state}</option>)}
        </select>
      </label>
      <Button type="submit" variant="primary" busy={busy}>{say("Create farmer profile", "किसान प्रोफ़ाइल बनाएँ")}</Button>
    </form> : <>
      <p>{say("Add a village and weather zone first, then return here.", "पहले गाँव और मौसम क्षेत्र जोड़ें, फिर यहाँ लौटें।")}</p>
      <Button variant="primary" onClick={onSetup}>{say("Add village and zone", "गाँव और क्षेत्र जोड़ें")}</Button>
    </>)}
    <Button onClick={onCancel} disabled={busy}>{say("Cancel", "रद्द करें")}</Button>
  </section>;
}

const LANG_KEY = "pehle.live.lang";

// The last language picked on this device, else the browser's own.
function firstLanguage() {
  try { const saved = localStorage.getItem(LANG_KEY); if (saved === "hi" || saved === "en") return saved; } catch { /* ignore */ }
  return navigator.language?.toLowerCase().startsWith("hi") ? "hi" : "en";
}

export default function LiveApp() {
  const [user, setUser] = useState(null);
  const [version, setVersion] = useState(null);
  const [lang, showLang] = useState(firstLanguage);
  const chosen = useRef(null);  // picked by hand since the last sign-out
  const saving = useRef(Promise.resolve());
  setDateLanguage(lang);

  // Keep the choice on the account too, so emails put that language first. Quietly: the screen has already changed.
  const saveLang = useCallback(next => {
    saving.current = saving.current.then(async () => {
      const me = (await live("/me")).user;
      if (me.language !== next) await live("/me", { method: "PUT", body: { revision: me.revision, language: next } });
    }).catch(() => {});
  }, []);
  const setLang = useCallback(next => {
    showLang(next); chosen.current = next;
    try { localStorage.setItem(LANG_KEY, next); } catch { /* private mode: this visit only */ }
    if (token.get()) saveLang(next);
  }, [saveLang]);
  const [joining, setJoining] = useState(false);
  const change = useAction();
  const switchRole = village_id => change.run(async () => {
    const role = user.role === "admin" ? "farmer" : "admin";
    const result = await live("/me/role", { method: "PUT", body: { role, village_id } });
    setJoining(false); home(); setUser(result.user);
  });
  // A demo visitor changes sides inside their own copy: what the farmer did shows on the admin's board.
  const switchGuest = () => change.run(async () => {
    const result = await live("/auth/guest", { method: "POST", body: { role: user.guest === "admin" ? "farmer" : "admin", language: lang } });
    token.set(result.token); clearDraft(); home(); setUser(result.user);
  });
  // The open tab is kept in the browser's history, so Back and reload work as on any website.
  const [tab, setTab] = useState(() => window.history.state?.tab ?? null);
  const [plans, setPlans] = useState({});  // farm id -> has something for the My field tab tonight
  const [planFarm, setPlanFarm] = useState(null);
  const go = useCallback((id, farmId = null) => {
    if (window.history.state?.tab !== id) window.history.pushState({ tab: id }, "");
    setTab(id); setPlanFarm(farmId); window.scrollTo(0, 0);
  }, []);
  const home = useCallback(() => { window.history.replaceState(null, ""); setTab(null); setPlans({}); setPlanFarm(null); }, []);
  const reportPlan = useCallback((id, on) => setPlans(p => p[id] === on ? p : { ...p, [id]: on }), []);
  useEffect(() => {
    const moved = e => setTab(e.state?.tab ?? null);
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);
  const [checking, setChecking] = useState(Boolean(token.get()));
  const say = useCallback((en, hi) => (lang === "hi" ? hi : en), [lang]);

  const signOut = useCallback(async () => {
    try { await live("/auth/sign-out", { method: "POST", body: {} }); } catch { /* token removed below anyway */ }
    token.clear(); setUser(null); home(); setJoining(false); chosen.current = null;
  }, [home]);

  // After the account is deleted the session is gone on the server too.
  const signedOut = useCallback(() => { token.clear(); clearDraft(); setUser(null); home(); }, [home]);

  const load = useCallback(async () => {
    try {
      const me = await live("/me");
      setUser(me.user); setVersion(me.consent_version);
      if (chosen.current && chosen.current !== me.user.language) saveLang(chosen.current);  // picked on the sign-in page
      else showLang(me.user.language || "en");
    } catch (e) {
      if (e instanceof LiveError && e.status === 401) token.clear();
      setUser(null);
    } finally { setChecking(false); }
  }, [saveLang]);

  useEffect(() => { if (token.get()) load(); }, [load]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  if (checking) return <div className="app login-page"><main id="main" className="login-card" aria-busy="true">…</main></div>;
  const before = !user ? <SignIn say={say} lang={lang} onDone={() => load()} />
    : user.status === "pending" ? <Waiting user={user} say={say} signOut={signOut} reload={load} />
      : user.consent?.version !== version ? <Consent version={version} say={say} signOut={signOut} onDone={setUser} /> : null;
  if (before) return <LiveContext.Provider value={{ user, say, lang, setLang }}>{before}</LiveContext.Provider>;

  const nav = navFor(user.role, tab === "plan" || Object.values(plans).some(Boolean));
  const current = tab && SCREENS[tab] && nav.some(n => n[0] === tab) ? tab : nav[0][0];
  const Screen = SCREENS[current];
  return (
    <LiveContext.Provider value={{ user, say, lang, setLang, signedOut, go, page: current, plans, planFarm, reportPlan }}>
      <div className="app live-app">
        <a className="skip-link" href="#main">{say("Skip to content", "सीधे सामग्री पर जाएँ")}</a>
        <header className="live-header">
          <div className="live-brand"><Icon name="moon" size={18} /> <strong>Pehle</strong></div>
          <div className="live-who">
            <span>{user.name} · {say({ admin: "Admin", coordinator: "Coordinator", farmer: "Farmer" }[user.role],
              { admin: "एडमिन", coordinator: "समन्वयक", farmer: "किसान" }[user.role])}</span>
            <LanguageSwitch />
            {user.guest && <Button busy={change.busy} onClick={switchGuest}>{user.guest === "admin"
              ? say("See as farmer", "किसान की तरह देखें") : say("See as admin", "एडमिन की तरह देखें")}</Button>}
            {!user.guest && (user.role === "admin" || user.can_switch_back) &&
              <Button busy={change.busy} onClick={() => {
                if (user.role === "admin" && !user.farmer_village_ids?.length) setJoining(true);
                else switchRole();
              }}>{user.role === "admin" ? say("Switch to farmer", "किसान बनें") : say("Back to admin", "एडमिन पर लौटें")}</Button>}
            <Button onClick={signOut} disabled={change.busy}>{say("Sign out", "साइन आउट")}</Button>
          </div>
        </header>
        {user.guest && <p className="live-guest-note">{say("Demo copy · made-up farmers, and no emails are sent. Your changes stay in this copy.",
          "डेमो कॉपी · काल्पनिक किसान, और कोई ईमेल नहीं जाता। आपके बदलाव इसी कॉपी में रहते हैं।")}</p>}
        <nav aria-label={say("Sections", "भाग")} className="live-nav">
          <ul>{nav.map(([id, en, hi]) => (
            <li key={id}><button type="button" aria-current={id === current ? "page" : undefined}
              onClick={() => { setJoining(false); go(id); }}>{say(en, hi)}</button></li>))}</ul>
        </nav>
        <main id="main" className="live-main" key={user.user_id + user.role}>
          <Notice error={change.error} />
          {joining && user.role === "admin" ? <FarmerEnrollment say={say} busy={change.busy} onJoin={switchRole}
            onSetup={() => { setJoining(false); go("places"); }}
            onCancel={() => { setJoining(false); change.setError(null); }} /> : <Screen />}
        </main>
        <footer className="live-footer small muted">
          {say("Weather: Open-Meteo. Advice is guidance only; check with your local agriculture office.",
            "मौसम: Open-Meteo। सलाह केवल मार्गदर्शन है; स्थानीय कृषि कार्यालय से भी पूछें।")}
        </footer>
      </div>
    </LiveContext.Provider>
  );
}
