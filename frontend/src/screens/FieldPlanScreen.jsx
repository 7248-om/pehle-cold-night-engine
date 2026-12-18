import { errorNotice } from "../serviceNotice.js";
import React, { useEffect, useState } from "react";
import { fetchFieldPlan } from "../apiClient.js";
import { hour, money, schedule, fraction } from "../fieldPlan.js";
import FieldNightChart from "../FieldNightChart.jsx";

function Allocation({ plan, change }) {
  const {chosen, skipped, greedy, resources, sensitivity} = plan;
  return <section className="card stack">
    <h3>Best allocation · {money(plan.total_benefit_inr)}</h3>
    <p>Illustrative benefit using placeholder costs and model agreement. No measured savings.</p>
    {chosen.map(o => <div key={o.field_id}><strong>Field {o.field_id} · {o.action} · {money(o.benefit_inr)}</strong>
      <p>{o.crew_h} crew h · {o.pump_h} pump h · {o.why}</p></div>)}
    {skipped.map(o => <p key={o.field_id}><b>Skip {o.field_id}</b> · {o.why}</p>)}
    {["crew","pump"].map(kind => {
      const limit = resources[kind+"_hours"];
      const used = chosen.reduce((sum,o)=>sum+o[kind+"_h"],0);
      return <div key={kind}>
        <label>{used} of {limit} {kind} hours used
          <progress style={{display:"block",width:"100%",accentColor:"var(--brand)"}} value={fraction(used,limit)} max="1"/>
        </label>
        <button className="btn btn-secondary" disabled={limit>=24} onClick={()=>change(kind+"Hours",limit+1)}>+1 {kind} h</button>
        {" "}Gain {money(sensitivity["extra_"+kind+"_hour_gain_inr"])}
      </div>;
    })}
    <button className="btn btn-secondary" onClick={()=>change()}>Reset resources</button>
    <details><summary>Why not greedy?</summary>
      <p>Ranking by benefit per crew hour picks {greedy.chosen.map(o=>o.action+" "+o.field_id).join(", ") || "no action"} for {money(greedy.total_benefit_inr)}. Checking feasible combinations adds {money(plan.total_benefit_inr-greedy.total_benefit_inr)}.</p>
    </details>
  </section>;
}

export default function FieldPlanScreen({runId, asOf, onReset}) {
  const [options,setOptions] = useState({});
  const [index,select] = useState(0);
  const [result,setResult] = useState({});
  const [retry,reload] = useState(0);
  useEffect(()=>{
    if (!runId) return;
    let current = true;
    setResult({});
    fetchFieldPlan(runId,{asOf,...options}).then(data=>{
      if(current) setResult({data});
    }).catch(error=>{if(current) setResult({error});});
    return ()=>{current=false;};
  },[runId,asOf,options,retry]);
  const {data,error} = result;
  const notice = errorNotice(error);
  const field = data?.fields?.[index];
  const change = (key,value)=>setOptions(key ? {...options,[key]:value} : {conservative:options.conservative});
  return <div className="stack" data-story-focus="fields">
    <div className="screen-head"><div><h2>Field plan · Sita’s farm</h2>
      <p>Simulated night · Placeholder estimates · No actions dispatched</p></div>
      <label><input type="checkbox" checked={!!options.conservative} onChange={e=>change("conservative",e.target.checked)}/> Conservative margin</label>
    </div>
    {error ? <p role="alert">{notice.title} {notice.hint} {notice.detail}
      {notice.action === "restart"
        ? <button className="btn btn-secondary" onClick={onReset}>Start a new run</button>
        : <button className="btn btn-secondary" onClick={()=>reload(retry+1)}>Retry plan</button>}</p>
      : !data ? <p role="status">Loading field plan…</p>
      : !field ? <p role="status">No forecast yet at {hour(asOf)}</p>
      : <>
      <div className="card-head">{data.fields.map((f,i)=><button key={f.field_id} className={"btn "+(i===index?"btn-primary":"btn-secondary")} aria-pressed={i===index} onClick={()=>select(i)}>{f.field_id} · {f.crop}</button>)}</div>
      <div className="grid-2">
        <section className="card stack">
          <h3>Field {field.field_id} · {field.position} ground</h3>
          <p>{field.stage.replaceAll("_"," ")} · {field.score_text} · Forecast {hour(data.forecast_fetched_at)} IST
          {Date.parse(asOf)-Date.parse(data.forecast_fetched_at)>10800000 && " · Stale forecast"}</p>
          <p>Crop cutoff {field.t_crit_c} °C {field.t_crit_is_placeholder && "(placeholder)"} · max margin {field.margin_c.toFixed(2)} °C</p>
          <FieldNightChart field={field}/>
          <strong>Frost window · {field.windows.map(w=>hour(w.from)+"–"+hour(w.to)).join(", ") || "None"}</strong>
          <p>Estimated pump run · {schedule(field.run)}</p>
          {field.start_passed && <b>Start time has passed</b>}
          {field.run && <p>Compared with {field.naive_hours} h overnight, this irrigation scenario uses an estimated {field.fuel_saved_l_estimate} L less ({money(field.fuel_saved_inr_estimate)}). {field.run.stop_rule_note}</p>}
        </section>
        <Allocation plan={data.plan} change={change}/>
      </div>
      <details className="card"><summary>Assumptions and limits</summary>{data.assumptions.map(a=><p key={a}>{a}</p>)}</details>
    </>}
  </div>;
}
