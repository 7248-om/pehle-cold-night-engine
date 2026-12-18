import React from "react";
import { STATUS, stepsFor } from "./architecture.js";
import { DEPLOYMENT, REGION } from "./deployment.js";

export default function HowItRuns() {
  const STEPS = stepsFor(DEPLOYMENT);
  const counts = Object.keys(STATUS).map(k => [k, STEPS.filter(s => s.status === k).length]).filter(([, n]) => n);
  return (
    <details className="how">
      <summary>How it runs · what is real and what is not</summary>
      <p className="how-key">
        {counts.map(([k, n]) => <span key={k} className="how-badge" data-status={k}>{STATUS[k]} · {n}</span>)}
      </p>
      <ol className="how-flow">
        {STEPS.map(s => (
          <li key={s.step}>
            <div className="how-step">
              <strong>{s.step}</strong>
              <span className="how-badge" data-status={s.status}>{STATUS[s.status]}</span>
            </div>
            <dl>
              <div><dt>In this demo</dt><dd>{s.demo}</dd></div>
              <div><dt>On AWS (SAM template)</dt><dd>{s.aws}</dd></div>
            </dl>
          </li>
        ))}
      </ol>
      <p className="how-note">{DEPLOYMENT === "aws"
        ? `This website runs on AWS in ${REGION}: CloudFront and S3 serve the page; API Gateway and one Lambda function run the replay on DynamoDB and S3. The data is the synthetic demo night. The schedule, Step Functions and messages to people are not switched on.`
        : "Nothing in this demo is deployed to AWS. The SAM template in infra/ can be validated and built locally."}</p>
    </details>
  );
}
