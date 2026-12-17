import React from "react";
import { smsSegments } from "./smsPreview.js";

// Collapsed channel preview showing Hindi SMS segment sizing and India DLT notice without sending.
export default function SmsPreview({ text }) {
  const info = smsSegments(text);
  return (
    <details className="sms-preview" lang="en">
      <summary>SMS template preview (simulated · {info.segments} {info.segments === 1 ? "segment" : "segments"})</summary>
      <p className="sms-body" lang="hi">{text}</p>
      <p className="sms-meta">
        {info.chars} characters · {info.segments} SMS {info.segments === 1 ? "segment" : "segments"} ({info.encoding}).
      </p>
      <p className="sms-meta">
        Demo preview only — no SMS is sent. Domestic India delivery requires DLT registration of the entity, sender ID, and template.
      </p>
    </details>
  );
}
