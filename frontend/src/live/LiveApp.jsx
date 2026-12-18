import React, { useCallback, useEffect, useState } from "react";
import { Button, Icon } from "../ui/index.jsx";
import { live, LiveError, navFor, token } from "./liveApi.js";
import { LiveContext, Notice } from "./context.jsx";
import { FarmerTonight, MyFarm } from "./LiveFarmer.jsx";
import { Audit, Board, Farms, People, Places } from "./LiveAdmin.jsx";
import "./live.css";

// Live mode: real accounts, farms and forecasts. The scripted demo stays at "/".
function SignIn({ onDone, say }) {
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
        <div className="login-top"><span className="brand-mark"><Icon name="moon" size={20} /></span></div>
        <h1 id="live-login-title">{say("Sign in to Pehle", "पहले में साइन इन करें")}</h1>
        {step === "email" ? (
          <form className="live-form" onSubmit={e => { e.preventDefault(); run(async () => {
            await live("/auth/code", { method: "POST", body: { email } }); setStep("code"); }); }}>
            <label>{say("Email", "ईमेल")}
              <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
            </label>
            <Button type="submit" variant="primary" busy={busy}>{say("Send sign-in code", "कोड भेजें")}</Button>
            <p className="small muted">{say("Only people invited by an admin or coordinator can sign in.",
              "केवल वही लोग साइन इन कर सकते हैं जिन्हें एडमिन या समन्वयक ने जोड़ा है।")}</p>
          </form>
        ) : (
          <form className="live-form" onSubmit={e => { e.preventDefault(); run(async () => {
            const data = await live("/auth/verify", { method: "POST", body: { email, code } });
            token.set(data.token); onDone(data.user); }); }}>
            <p role="status">{say(`If ${email} is invited, a 6-digit code is on its way. It works for 10 minutes.`,
              `अगर ${email} जोड़ा गया है, तो 6 अंकों का कोड भेजा गया है। यह 10 मिनट चलेगा।`)}</p>
            <label>{say("Code", "कोड")}
              <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
                value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
            </label>
            <Button type="submit" variant="primary" busy={busy}>{say("Sign in", "साइन इन")}</Button>
            <Button onClick={() => { setStep("email"); setCode(""); setError(null); }}>{say("Use another email", "दूसरा ईमेल")}</Button>
          </form>
        )}
        <Notice error={error} />
        <a className="small" href="/">{say("Try the demo instead (simulated data)", "डेमो देखें (नकली डेटा)")}</a>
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
        <h1 id="consent-title">{say("Before you start", "शुरू करने से पहले")}</h1>
        <ul>
          <li>{say("Pehle stores your name, email, village, and the fields and resources you enter.",
            "पहले आपका नाम, ईमेल, गाँव और आपके खेतों की जानकारी रखता है।")}</li>
          <li>{say("It uses public weather forecasts for your zone. Forecasts can be wrong.",
            "यह आपके क्षेत्र के मौसम पूर्वानुमान का उपयोग करता है। पूर्वानुमान गलत हो सकता है।")}</li>
          <li>{say("Advice is guidance, not an order. Some numbers are placeholders until an agronomist reviews them.",
            "सलाह केवल मार्गदर्शन है। कुछ आँकड़े अभी अनुमान हैं।")}</li>
          <li>{say("Your coordinator and admins can see your farm. Ask them to correct or delete your data.",
            "आपके समन्वयक और एडमिन आपका खेत देख सकते हैं। डेटा बदलने या हटाने के लिए उनसे कहें।")}</li>
        </ul>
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

const SCREENS = { tonight: FarmerTonight, farm: MyFarm, board: Board, farms: Farms, people: People,
  places: Places, audit: Audit };

export default function LiveApp() {
  const [user, setUser] = useState(null);
  const [version, setVersion] = useState(null);
  const [lang, setLang] = useState("en");
  const [tab, setTab] = useState(null);
  const [checking, setChecking] = useState(Boolean(token.get()));
  const say = useCallback((en, hi) => (lang === "hi" ? hi : en), [lang]);

  const signOut = useCallback(async () => {
    try { await live("/auth/sign-out", { method: "POST", body: {} }); } catch { /* token removed below anyway */ }
    token.clear(); setUser(null); setTab(null);
  }, []);

  const load = useCallback(async () => {
    try {
      const me = await live("/me");
      setUser(me.user); setVersion(me.consent_version); setLang(me.user.language || "en");
    } catch (e) {
      if (e instanceof LiveError && e.status === 401) token.clear();
      setUser(null);
    } finally { setChecking(false); }
  }, []);

  useEffect(() => { if (token.get()) load(); }, [load]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  if (checking) return <div className="app login-page"><main id="main" className="login-card" aria-busy="true">…</main></div>;
  if (!user) return <SignIn say={say} onDone={() => load()} />;
  if (user.consent?.version !== version) return <Consent version={version} say={say} signOut={signOut} onDone={setUser} />;

  const nav = navFor(user.role);
  const current = tab && SCREENS[tab] && nav.some(n => n[0] === tab) ? tab : nav[0][0];
  const Screen = SCREENS[current];
  return (
    <LiveContext.Provider value={{ user, say, lang }}>
      <div className="app live-app">
        <a className="skip-link" href="#main">{say("Skip to content", "सीधे सामग्री पर जाएँ")}</a>
        <header className="live-header">
          <div className="live-brand"><Icon name="moon" size={18} /> <strong>Pehle</strong>
            <span className="live-badge">{say("Live", "लाइव")}</span></div>
          <div className="live-who">
            <span>{user.name} · {say({ admin: "Admin", coordinator: "Coordinator", farmer: "Farmer" }[user.role],
              { admin: "एडमिन", coordinator: "समन्वयक", farmer: "किसान" }[user.role])}</span>
            <div role="group" aria-label="Language" className="live-lang">
              <button type="button" aria-pressed={lang === "hi"} onClick={() => setLang("hi")}>हिन्दी</button>
              <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
            </div>
            <Button onClick={signOut}>{say("Sign out", "साइन आउट")}</Button>
          </div>
        </header>
        <nav aria-label={say("Sections", "भाग")} className="live-nav">
          <ul>{nav.map(([id, en, hi]) => (
            <li key={id}><button type="button" aria-current={id === current ? "page" : undefined}
              onClick={() => setTab(id)}>{say(en, hi)}</button></li>))}</ul>
        </nav>
        <main id="main" className="live-main"><Screen /></main>
        <footer className="live-footer small muted">
          {say("Weather: Open-Meteo. Advice is guidance only; check with your local agriculture office.",
            "मौसम: Open-Meteo। सलाह केवल मार्गदर्शन है; स्थानीय कृषि कार्यालय से भी पूछें।")}
        </footer>
      </div>
    </LiveContext.Provider>
  );
}
