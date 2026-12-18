import React, { createContext, useContext } from "react";
import { uiText } from "./copy.js";

const LangContext = createContext({ lang: "hi", setLang: () => {} });

export function LanguageProvider({ value, children }) {
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  const { lang, setLang } = useContext(LangContext);
  return {
    lang,
    setLang,
    t: (key, vars) => uiText(lang, key, vars),
  };
}

// Compact pill switch reused in the top bar and More screen.
export function LangToggle({ compact = false }) {
  const { lang, setLang } = useLang();
  return (
    <div
      className={compact ? "lang-toggle lang-toggle-bar" : "lang-toggle lang-toggle-card"}
      role="group"
      aria-label="Language"
    >
      <button
        type="button"
        lang="hi"
        aria-label={compact ? "हिन्दी" : "हिन्दी (Hindi)"}
        aria-pressed={lang === "hi"}
        onClick={() => setLang("hi")}
      >
        {compact ? "हिन्दी" : "हिन्दी (Hindi)"}
      </button>
      <button
        type="button"
        lang="en"
        aria-label="English"
        aria-pressed={lang === "en"}
        onClick={() => setLang("en")}
      >
        English
      </button>
    </div>
  );
}
