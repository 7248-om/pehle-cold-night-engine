import React, { useEffect, useRef, useState } from "react";
import { fetchTrace, traceAvailable } from "./apiClient.js";
import { summarizeTrace } from "./traceSummary.js";
import { DEPLOYMENT, REGION } from "./deployment.js";

// Shows the AWS SDK calls the backend made since the previous update: Moto locally, real AWS when hosted.
export default function AwsTrace({ version }) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState(null);
  const [error, setError] = useState(null);
  const [truncated, setTruncated] = useState(false);
  const last = useRef(null);

  useEffect(() => {
    if (!open || !traceAvailable) return undefined;
    let live = true;
    const first = last.current === null;
    fetchTrace(first ? 0 : last.current).then(data => {
      if (!live) return;
      setError(null);
      if (!first) {
        setGroups(summarizeTrace(data.entries));
        setTruncated(data.truncated);
      }
      last.current = data.last;
    }).catch(err => live && setError(err.message));
    return () => { live = false; };
  }, [open, version]);

  return (
    <section className="aws-trace" aria-label="AWS SDK calls">
      <button type="button" aria-expanded={open} onClick={() => {
        if (open) { last.current = null; setGroups(null); }
        setOpen(!open);
      }}>
        {open ? "Hide AWS calls" : "Show AWS calls"} · {DEPLOYMENT === "aws" ? "Boto3 → DynamoDB, S3" : "Boto3 → Moto"}
      </button>
      {open && (
        <div aria-live="polite">
          {!traceAvailable ? <p>The SDK trace is available with the Moto-backed local server only.</p>
            : error ? <p role="alert">Trace unavailable: {error}</p>
            : !groups ? <p>Take an action or change the time to see the calls it makes.</p>
            : groups.length === 0 ? <p>No AWS calls since the previous update.</p>
            : <>
              <p className="aws-trace-head">{DEPLOYMENT === "aws" ? `Calls since the previous update · Amazon DynamoDB and S3 in ${REGION}, as seen by the Lambda container that answered` : "Calls since the previous update · emulated locally by Moto, not AWS cloud"}</p>
              <ul>
                {groups.map(g => (
                  <li key={g.service + g.operation} data-write={g.write}>
                    <strong>{g.service} {g.operation}</strong> × {g.count}
                    {g.write && <span className="aws-tag">write</span>}
                    {g.failed > 0 && <span className="aws-fail"> · {g.failed} rejected ({g.codes.join(", ")})</span>}
                  </li>
                ))}
              </ul>
              {truncated && <p>Some older calls were no longer kept by the local server.</p>}
            </>}
        </div>
      )}
    </section>
  );
}
