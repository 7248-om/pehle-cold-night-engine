import React, { useState } from "react";
import { callList } from "./callList.js";
import { label } from "./coordLabels.js";

// Print a paper call list. Printing marks the page so only this list is printed.
export function printOnly(target) {
  document.body.dataset.print = target;
  const clear = () => { delete document.body.dataset.print; window.removeEventListener("afterprint", clear); };
  window.addEventListener("afterprint", clear);
  window.print();
}

export default function CallList({ dashboard, dispatch, asOf, lang = "en" }) {
  const t = (key, vars) => label(lang, key, vars);
  const [open, setOpen] = useState(false);
  const rows = callList(dashboard, dispatch);
  if (rows.length === 0) return null;
  return (
    <section className="call-list" aria-labelledby="call-list-title" lang={lang}>
      <div className="call-list-head">
        <h3 id="call-list-title">{t("callList", { n: rows.length })}</h3>
        <div className="call-list-buttons">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{t(open ? "hideList" : "showList")}</button>
          <button type="button" onClick={() => { setOpen(true); setTimeout(() => printOnly("calls"), 0); }}>{t("printList")}</button>
        </div>
      </div>
      {open && (
        <>
          <p className="call-list-meta">{t("callMeta", { time: asOf })}</p>
          <table>
            <thead><tr><th scope="col">#</th><th scope="col">{t("colFarmer")}</th><th scope="col">{t("colZone")}</th><th scope="col">{t("colWhy")}</th><th scope="col">{t("colReached")}</th><th scope="col">{t("colTime")}</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.farmerId}>
                  <td>{r.order}</td><td>{r.name} <small>{r.farmerId}</small></td><td>{r.zone}</td><td>{t(`why_${r.status}`)}</td>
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
