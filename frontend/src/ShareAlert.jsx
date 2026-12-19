import React from "react";

export default function ShareAlert({ lang, simulated, text }) {
  const hi = lang === "hi";
  const subject = simulated
    ? (hi ? "पहले · अभ्यास · असली चेतावनी नहीं" : "Pehle · Demo · Simulated frost alert")
    : (hi ? "पहले · पाले का खतरा" : "Pehle · Frost risk");
  const body = encodeURIComponent(subject + "\r\n\r\n" + text.replace(/\r?\n/g, "\r\n"));
  return <div className="alert-share">
    <p className="small">{hi ? "अपना ऐप खोलें, संदेश जाँचें और प्राप्तकर्ता चुनें।" :
      "Open a draft, review it and choose who to send it to."}</p>
    <a className="btn btn-secondary" target="_blank" rel="noreferrer noopener"
      href={`https://wa.me/?text=${body}`}>WhatsApp</a>
    <a className="btn btn-secondary"
      href={`mailto:?subject=${encodeURIComponent(subject)}&body=${body}`}>{hi ? "ईमेल" : "Email"}</a>
  </div>;
}
