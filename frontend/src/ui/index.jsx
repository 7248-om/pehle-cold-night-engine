import React from "react";
import Icon, { AUDIENCE_ICON } from "./icons.jsx";
import { errorNotice } from "../serviceNotice.js";
import { useLang } from "../langContext.jsx";
import { uiText } from "../copy.js";

export { default as Icon } from "./icons.jsx";

export const AUDIENCE_NAME = { farmer: "किसान · Farmer", shelter: "रैन बसेरा · Shelter", volunteer: "मदद · Helpers" };
export const AUDIENCE_ACTION = {
  farmer: "फसल बचाएँ · Protect crop",
  shelter: "कंबल व बिस्तर तैयार करें · Ready beds",
  volunteer: "कंबल पहुँचाएँ · Deliver blankets",
};

const AUDIENCE_NAME_KEY = { farmer: "audienceFarmer", shelter: "audienceShelter", volunteer: "audienceVolunteer" };
export const audienceLabel = (audience, lang = "hi") => uiText(lang, AUDIENCE_NAME_KEY[audience] ?? audience);
export const audienceActionLabel = (audience, lang = "hi") => {
  const keys = { farmer: "needCare", shelter: "readyBeds", volunteer: "deliverBlankets" };
  return uiText(lang, keys[audience] ?? audience);
};

// Engine timing states → one status vocabulary.
const TIMING_STATE = { OPEN: "open", WAITING: "waiting", EXPIRED: "closed", CLEARED: "cleared", UNTIMED: "waiting" };
export const timingChip = (state, lang = "hi") => {
  const tone = TIMING_STATE[state] ?? "waiting";
  const key = `timing${state in TIMING_STATE ? state : "UNTIMED"}`;
  return [tone, uiText(lang, key)];
};

export function StatusChip({ state, children }) {
  const icon = state === "open" || state === "done" ? "check" : state === "attention" ? "alert" : "clock";
  return (
    <span className="chip" data-state={state}>
      <Icon name={icon} size={14} />
      <span>{children}</span>
    </span>
  );
}

export function TimingChip({ timing }) {
  const { lang } = useLang();
  const [state, label] = timingChip(timing, lang);
  return <StatusChip state={state}>{label}</StatusChip>;
}

export function AudienceTag({ audience, size = 18 }) {
  const { lang } = useLang();
  return (
    <span className="audience-tag" data-audience={audience}>
      <Icon name={AUDIENCE_ICON[audience]} size={size} />
      <span>{audienceLabel(audience, lang)}</span>
    </span>
  );
}

export function Button({ variant = "secondary", busy = false, busyLabel, children, className = "", ...props }) {
  return (
    <button type="button" className={`btn btn-${variant} ${className}`.trim()} aria-busy={busy || undefined}
      disabled={props.disabled || busy} {...props}>
      {busy && <span className="spinner" aria-hidden="true" />}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

export function Section({ title, eyebrow, description, actions, children, id, tone, className = "", level = 2 }) {
  const Heading = `h${level}`;
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={`card ${className}`.trim()} data-tone={tone} aria-labelledby={headingId} id={id}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            {title && <Heading id={headingId} className="card-title">{title}</Heading>}
            {description && <p className="card-desc">{description}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, tone }) {
  return (
    <div className="kpi" data-tone={tone}>
      <dt>{label}</dt>
      <dd><strong>{value}</strong>{sub && <span>{sub}</span>}</dd>
    </div>
  );
}

// A bar from 0–100% with an optional cutoff tick. Value and cutoff are fractions.
export function Meter({ value, cutoff, label, audience }) {
  const pct = Math.round(Math.min(1, Math.max(0, value ?? 0)) * 1000) / 10;
  return (
    <div className="meter" data-audience={audience} data-above={cutoff !== undefined && value > cutoff ? "true" : undefined}>
      <div className="meter-track" role="img" aria-label={label}>
        <div className="meter-fill" style={{ width: `${pct}%` }} />
        {cutoff !== undefined && <div className="meter-cut" style={{ left: `${cutoff * 100}%` }} />}
      </div>
    </div>
  );
}

export function EmptyState({ icon = "moon", title, children, action }) {
  return (
    <div className="empty" role="status">
      <Icon name={icon} size={28} />
      <p className="empty-title">{title}</p>
      {children && <div className="empty-body">{children}</div>}
      {action}
    </div>
  );
}

export function Skeleton({ blocks = 3 }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: blocks }, (_, i) => <div key={i} className="skeleton-block" />)}
    </div>
  );
}

export function ErrorPanel({ error, busy, onRetry, onRestart }) {
  const notice = errorNotice(error);
  return (
    <div role="alert" className="error-panel">
      <Icon name="alert" size={22} />
      <div className="error-text">
        <strong>{notice.title}</strong>
        {notice.hint && <span> · {notice.hint}</span>}
        {notice.detail && <div className="error-detail">{notice.detail} ({notice.code})</div>}
      </div>
      {notice.action === "retry" && onRetry && (
        <Button variant="secondary" busy={busy} busyLabel="Retrying…" onClick={onRetry}>
          <Icon name="retry" size={16} /> Retry
        </Button>
      )}
      {notice.action === "restart" && onRestart && (
        <Button variant="secondary" disabled={busy} onClick={onRestart}>Start a new run</Button>
      )}
    </div>
  );
}

export function Disclosure({ summary, children, className = "", onToggle }) {
  return (
    <details className={`disclosure ${className}`.trim()} onToggle={onToggle}>
      <summary>{summary}</summary>
      <div className="disclosure-body">{children}</div>
    </details>
  );
}
