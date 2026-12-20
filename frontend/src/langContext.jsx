import React, { createContext, useContext } from "react";
import { uiText } from "./copy.js";

const LangContext = createContext({ lang: "hi", setLang: () => {} });

export function LanguageProvider({ value, children }) {
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

// The demo and live mode share the farmer's screens. Live mode adds `farm` to the provider's value:
// { names, labels, words, Listen, real } for the farmer's own field names, honest source labels,
// Hindi for server text and the on-device voice. Without it every screen reads as the demo.
export function useLang() {
  const { lang, setLang, farm } = useContext(LangContext);
  const nameOf = id => farm?.names?.[id] ?? id;
  const t = (key, vars) => {
    if (farm?.names?.[vars?.id]) {
      if (key === "fieldLabel") return nameOf(vars.id);
      if (key === "alertFieldName") return `${vars.crop} · ${nameOf(vars.id)}`;
    }
    return farm?.labels?.[key] ?? uiText(lang, key, vars);
  };
  return { lang, setLang, t, nameOf, names: farm?.names, words: text => farm?.words?.(text) ?? text,
    Listen: farm?.Listen, live: !!farm, real: !!farm?.real };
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
