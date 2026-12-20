import LiveListen from "./LiveListen.jsx";
import React from "react";
import { Button, EmptyState, Section } from "../ui/index.jsx";
import { live, when } from "./liveApi.js";
import { Notice, useAction, useLive, useResource } from "./context.jsx";

const KIND = {
  alert: ["Frost alert", "पाले की चेतावनी"],
  reminder: ["Reminder", "याद दिलाना"],
  cleared: ["All clear", "खतरा टला"],
  coordinator: ["Farmer needs a call", "किसान को फ़ोन करें"],
};

// Messages are kept in both languages; ones from before that have only the language they were sent in.
const inLanguage = (m, lang) => m.text?.[lang] || m;

// The email's web address and "Open Pehle" line make no sense to someone already reading it in Pehle.
const EMAIL_ONLY = /^(https?:\/\/.*|Open Pehle to see what to do and when\.|क्या और कब करना है, यह देखने के लिए पहले खोलें।)$/gm;
const bodyInApp = shown => shown.body.replace(EMAIL_ONLY, "").replace(/\n{3,}/g, "\n\n").trim();

// Read aloud what is on screen, in its own language.
const spoken = (m, lang) => {
  const shown = inLanguage(m, lang);
  return { text: bodyInApp(shown),
    language: m.text?.[lang] ? lang : /[\u0900-\u097F]/.test(shown.subject.slice(0, 6)) ? "hi" : "en" };
};

// Every alert, reminder and all-clear sent to this person, in their language. Also shown when emails are paused.
export function Messages() {
  const { say, lang } = useLive();
  const box = useResource("/messages");
  const act = useAction();
  if (box.error) return <Notice error={box.error} />;
  if (!box.data) return <p aria-busy="true">…</p>;
  const read = m => act.run(async () => { await live(`/messages/${m.message_id}/read`, { method: "PUT", body: {} }); box.reload(); });
  return (
    <Section title={say("Messages", "संदेश")} id="messages"
      description={box.data.unread ? say(`${box.data.unread} new`, `${box.data.unread} नए`) : say("All read", "सब पढ़ लिए")}>
      {box.data.messages.length === 0
        ? <EmptyState title={say("No messages yet", "अभी कोई संदेश नहीं")}>
            {say("Frost alerts for your farm will appear here.", "आपके खेत की पाले की चेतावनी यहाँ दिखेगी।")}</EmptyState>
        : <ul className="live-messages">{box.data.messages.map(m => (
          <li key={m.message_id} className={`live-message live-message-${m.kind}${m.read_at ? "" : " is-new"}`}>
            <div className="live-message-head">
              <strong>{say(...(KIND[m.kind] || ["Message", "संदेश"]))}</strong>
              {!m.read_at && <span className="live-new">{say("New", "नया")}</span>}
              {m.simulated && <span className="live-tag">{say("Practice", "अभ्यास")}</span>}
              <span className="small muted">{when(m.created_at)}{m.emailed ? say(" · also emailed", " · ईमेल भी गया") : ""}</span>
            </div>
            <p className="live-message-subject">{inLanguage(m, lang).subject}</p>
            <p className="live-message-body">{bodyInApp(inLanguage(m, lang))}</p>
            <LiveListen {...spoken(m, lang)} />
            {!m.read_at && <Button variant={m.kind === "alert" || m.kind === "reminder" ? "primary" : undefined} busy={act.busy}
              onClick={() => read(m)}>{say("I have read this", "मैंने पढ़ लिया")}</Button>}
          </li>))}</ul>}
      <Notice error={act.error} />
    </Section>
  );
}

// A short line on Tonight that points to unread messages.
export function UnreadMessages() {
  const { say, go, lang } = useLive();
  const box = useResource("/messages");
  const unread = box.data?.unread || 0;
  if (!unread) return null;
  const latest = box.data.messages.find(m => !m.read_at);
  return (
    <p className="live-unread" role="status">
      <span>{say(`${unread} new message${unread > 1 ? "s" : ""}`, `${unread} नए संदेश`)}{latest ? ` · ${inLanguage(latest, lang).subject}` : ""}</span>
      <Button onClick={() => go("messages")}>{say("Open messages", "संदेश खोलें")}</Button>
    </p>
  );
}
