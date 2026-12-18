import React from "react";
import { Button, Icon } from "../ui/index.jsx";
import { LangToggle, useLang } from "../langContext.jsx";

// Demo sign-in. There are no accounts or passwords: it only picks the fictional farmer for this tab.
export default function LoginScreen({ onSignIn }) {
  const { t } = useLang();
  return (
    <div className="app login-page">
      <main id="main" className="login-card" aria-labelledby="login-title">
        <div className="login-top">
          <span className="brand-mark"><Icon name="moon" size={20} /></span>
          <span className="login-lang"><LangToggle compact /></span>
        </div>
        <h1 id="login-title">{t("loginTitle")}</h1>
        <p className="muted">{t("loginSub")}</p>
        <div className="login-farmer">
          <span className="login-avatar" aria-hidden="true">🥔</span>
          <div>
            <strong>{t("loginName")}</strong>
            <span>{t("loginAbout")}</span>
          </div>
        </div>
        <Button variant="primary" className="btn-lg" onClick={onSignIn}>{t("loginButton")}</Button>
        <p className="tag">{t("loginDemoNote")}</p>
        <a className="login-live" href="/?app=live">{t("loginLive")}</a>
      </main>
    </div>
  );
}
