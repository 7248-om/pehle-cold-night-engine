import React from "react";
import { Icon } from "../ui/index.jsx";
import { NAV_TABS, OFFICIAL_TAB_IDS } from "../replayConfig.js";
import { useLang } from "../langContext.jsx";

// 4 farmer-first tabs: bottom bar on mobile, top bar on desktop.
export default function PrimaryNav({ active, onSelect, attention = {} }) {
  const { lang } = useLang();
  const effectiveActive = OFFICIAL_TAB_IDS.has(active) ? "more" : active;
  return (
    <nav className="primary-nav" aria-label="Screens">
      <ul>
        {NAV_TABS.map(t => {
          const isCurrent = effectiveActive === t.id;
          const hasDot = t.id === "more" && attention.community;
          const label = lang === "en" ? t.en : t.hi;
          return (
            <li key={t.id}>
              <button
                type="button"
                aria-label={hasDot ? `${label} (${lang === "en" ? "needs attention" : "ध्यान दें"})` : label}
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => onSelect(t.id)}
              >
                <Icon name={t.icon} size={22} />
                <span className="nav-labels">
                  <span className="nav-label" lang={lang === "hi" ? "hi" : undefined}>{label}</span>
                </span>
                {hasDot && <span className="nav-dot" title={lang === "en" ? "Needs attention" : "ध्यान दें"} aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
