import React, { useState } from "react";
import { callList } from "./callList.js";

// Print a paper call list. Printing marks the page so only this list is printed.
export function printOnly(target) {
  document.body.dataset.print = target;
  const clear = () => { delete document.body.dataset.print; window.removeEventListener("afterprint", clear); };
  window.addEventListener("afterprint", clear);
  window.print();
}

export default function CallList({ dashboard, dispatch, asOf }) {
  const [open, setOpen] = useState(false);
  const rows = callList(dashboard, dispatch);
  if (rows.length === 0) return null;
  return (
    <section className="call-list" aria-labelledby="call-list-title">
      <div className="call-list-head">
        <h3 id="call-list-title">Call list · {rows.length} to reach</h3>
        <div className="call-list-buttons">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide list" : "Show list"}</button>
          <button type="button" onClick={() => { setOpen(true); setTimeout(() => printOnly("calls"), 0); }}>Print call list</button>
        </div>
      </div>
      {open && (
        <>
          <p className="call-list-meta">Simulated replay · {asOf} · names and zones only, no contact details</p>
          <table>
            <thead><tr><th scope="col">#</th><th scope="col">Farmer</th><th scope="col">Zone</th><th scope="col">Why</th><th scope="col">Reached?</th><th scope="col">Time</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.farmerId}>
                  <td>{r.order}</td><td>{r.name} <small>{r.farmerId}</small></td><td>{r.zone}</td><td>{r.why}</td>
                  <td aria-label="Reached, to fill in by hand">☐</td><td aria-label="Time, to fill in by hand"></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
