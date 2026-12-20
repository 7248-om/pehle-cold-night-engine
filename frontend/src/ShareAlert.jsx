import React, { useState } from "react";
import { buildShareDraft } from "./shareAlert.js";

export default function ShareAlert({ lang, simulated, practice = false, text }) {
  const hi = lang === "hi";
  const draft = buildShareDraft({ lang, simulated, practice, text });
  const [copyState, setCopyState] = useState("");
  const [showPlain, setShowPlain] = useState(false);

  async function copyDraft() {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(draft.plainText);
        setCopyState("copied");
        return;
      }
    } catch {
      // Fall back to visible selectable text below when clipboard permission is unavailable.
    }
    setShowPlain(true);
    setCopyState("manual");
  }

  return <div className="alert-share" data-delivered="false">
    <p className="small">{hi
      ? "अपना ऐप खोलें, संदेश जाँचें और प्राप्तकर्ता चुनें। ड्राफ़्ट खोलने या रद्द करने से संदेश भेजा हुआ दर्ज नहीं होता।"
      : "Open a draft, review it and choose who to send it to. Opening or cancelling a draft never marks a message as delivered."}</p>
    <a className="btn btn-secondary" target="_blank" rel="noreferrer noopener"
      href={draft.whatsappUrl}>WhatsApp</a>
    <a className="btn btn-secondary"
      href={draft.mailtoUrl}>{hi ? "ईमेल" : "Email"}</a>
    <button type="button" className="btn btn-secondary" onClick={copyDraft} data-testid="copy-draft-btn">
      {hi ? "संदेश कॉपी करें" : "Copy text"}
    </button>
    <button type="button" className="btn btn-ghost small" onClick={() => setShowPlain(v => !v)}
      aria-expanded={showPlain} data-testid="toggle-draft-text">
      {showPlain
        ? (hi ? "लिखित ड्राफ़्ट छिपाएँ" : "Hide text draft")
        : (hi ? "लिखित ड्राफ़्ट दिखाएँ" : "Show text draft")}
    </button>
    {copyState === "copied" && <p className="small" role="status" data-testid="copy-draft-status">{hi
      ? "संदेश कॉपी हुआ। खुद जाँचकर भेजें — यह भेजा हुआ दर्ज नहीं होता।"
      : "Draft copied. Review and send it yourself — nothing is marked delivered."}</p>}
    {copyState === "manual" && <p className="small" role="status" data-testid="copy-draft-status">{hi
      ? "ऑटो-कॉपी उपलब्ध नहीं है। नीचे से संदेश चुनकर कॉपी करें।"
      : "Clipboard unavailable. Select and copy the draft text below."}</p>}
    {showPlain && <textarea readOnly rows={4} value={draft.plainText} aria-label={hi ? "कॉपी करने योग्य संदेश" : "Copyable draft text"}
      onFocus={e => e.currentTarget.select()} className="alert-share-text" data-testid="copyable-draft-text" />}
  </div>;
}
