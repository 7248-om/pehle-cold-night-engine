import React from "react";
import { Icon } from "../ui/index.jsx";
import { TABS } from "../replayConfig.js";

// Screen navigation. Top bar on desktop, bottom tab bar on phones.
export default function PrimaryNav({ active, onSelect, attention = {} }) {
  return (
    <nav className="primary-nav" aria-label="Screens">
      <ul>
        {TABS.map(t => (
          <li key={t.id}>
            <button type="button" aria-label={attention[t.id] ? `${t.label} (needs attention)` : t.label} aria-current={active === t.id ? "page" : undefined} onClick={() => onSelect(t.id)}>
              <Icon name={t.icon} size={20} />
              <span className="nav-long">{t.label}</span>
              <span className="nav-short" aria-hidden="true">{t.short}</span>
              {attention[t.id] && <span className="nav-dot" title="Needs attention" aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
