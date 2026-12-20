// A farm's night, hour by hour. Temperatures and frost hours come from the planner; the drawing around
// them is an illustration. It never shows what protecting a field would achieve.
// NightView draws any farm. NightScene feeds it the replay; LiveNight feeds it a real farm's forecast.
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { fetchFieldPlan } from "./apiClient.js";
import { CROP_META, formatTime12 } from "./copy.js";
import { useLang } from "./langContext.jsx";
import { buildNight, degrees, earlierForecast, isFrosty, liveNight, momentAt, plotLayout, positionOf, shortfall, tempAt, timeAt, workAt } from "./nightScene.js";
import { Button, Icon } from "./ui/index.jsx";
import "./nightScene.css";

const HOUR_MS = 1700; // playback time for one hour of the night
const STARS = [[40, 60], [96, 128], [150, 36], [214, 96], [286, 44], [342, 130], [398, 70], [470, 30], [538, 104], [602, 52], [668, 88], [742, 28], [806, 72], [862, 40]];
const FLAKES = [[.12, .2], [.34, .55], [.5, .18], [.62, .75], [.8, .35], [.9, .8], [.2, .85], [.45, .88]];

const inside = ([a, b, c, d], u, v) => [0, 1].map(k =>
  (1 - v) * ((1 - u) * a[k] + u * b[k]) + v * ((1 - u) * d[k] + u * c[k]));
const outline = quad => quad.map(p => p.join(",")).join(" ");
const part = (quad, share) => [quad[0], inside(quad, share, 0), inside(quad, share, 1), quad[3]];
const limitText = value => String(value).replace("-", "−") + "°C";
const istIso = ms => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 19) + "+05:30";

function Plant({ crop, x, y, size }) {
  if (crop === "wheat") return <path className="ns-wheat" d={`M${x} ${y}v${-12 * size}m0 2l3-4m-3 8l3-4m-3 0l-3-4m3 8l-3-4`} />;
  return <g className={`ns-plant ns-${crop}`}>
    <ellipse cx={x} cy={y - 4 * size} rx={7 * size} ry={5 * size} />
    {crop === "mustard" && [-4, 0, 4].map(dx => <circle key={dx} cx={x + dx * size} cy={y - (dx ? 8 : 11) * size} r={2.3 * size} />)}
  </g>;
}

// Everything that does not move with the clock, so playback redraws very little.
const Land = React.memo(function Land({ lamp }) {
  return <>
    <path d="M0 262 Q150 214 310 246 T620 178 T900 108 V460 H0Z" className="ns-hill-far" />
    <path d="M0 318 Q170 312 330 284 T640 214 T900 158 V460 H0Z" className="ns-hill" />
    {[[566, 224, 1], [590, 216, 1.3], [612, 212, .9]].map(([x, y, s]) => <g key={x} className="ns-tree">
      <path d={`M${x} ${y}v${-18 * s}`} /><ellipse cx={x} cy={y - 26 * s} rx={11 * s} ry={15 * s} /></g>)}
    <g className="ns-house">
      <circle cx="308" cy="266" r="34" className="ns-glow" fill={lamp} />
      <path d="M282 260 l26 -20 l26 20 v26 h-52z" /><path d="M276 262 l32 -26 l32 26" className="ns-roof" />
      <rect x="301" y="260" width="14" height="13" rx="1" className="ns-window" />
    </g>
  </>;
});

const Crops = React.memo(function Crops({ crop, quad, columns }) {
  return <>{[.2, .45, .7, .95].flatMap((v, r) => Array.from({ length: columns }, (_, c) => {
    const [x, y] = inside(quad, (c + .6) / (columns + .2), v);
    return <Plant key={r + "-" + c} crop={crop} x={x} y={y} size={.8 + v * .35} />;
  }))}</>;
});

function Work({ kind, quad, share, lamp }) {
  const [x, y] = inside(quad, .06, 1.02);
  const person = dx => { const [px, py] = inside(quad, .5, 1.02); return <g key={dx} transform={`translate(${px + dx} ${py})`}>
    <circle cy="-25" r="4.5" /><path d="M-5 0 L-4 -19 H4 L5 0Z" /></g>; };
  return <>
    <polygon points={outline(part(quad, share))} className="ns-sheet" data-on={kind === "cover"} />
    {kind === "cover-waiting" && <g className="ns-crew">
      <circle cx={inside(quad, .5, 1)[0]} cy={inside(quad, .5, 1)[1] - 10} r="30" className="ns-glow" fill={lamp} />{[-21, 0, 21].map(person)}</g>}
    {kind?.startsWith("pump") && <g className="ns-pump" data-on={kind === "pump"}>
      {[.3, .55, .8].map(v => <path key={v} className="ns-water"
        d={`M${inside(quad, .05, v).join(" ")} L${inside(quad, .97, v).join(" ")}`} />)}
      <path d={`M${x} ${y - 8} L${inside(quad, .05, .3).join(" ")}`} className="ns-pipe" />
      <rect x={x - 13} y={y - 18} width="26" height="17" rx="3" /><circle cx={x} cy={y - 10} r="5" className="ns-wheel" />
    </g>}
  </>;
}

// The newest forecast known at `asOf`, plus the one before it when the newest starts after 9 PM.
async function loadNight(runId, asOf, conservative) {
  const plans = [await fetchFieldPlan(runId, { asOf, conservative })];
  for (let before = earlierForecast(plans[0]); before && plans.length < 5; before = earlierForecast(plans[0])) {
    plans.unshift(await fetchFieldPlan(runId, { asOf: before, conservative }));
  }
  return buildNight(plans);
}

export default function NightScene({ runId, asOf, night }) {
  const { lang, t } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const crop = key => CROP_META[key]?.[lang] ?? key;
  const conservative = !!night?.conservative;
  const [scene, setScene] = useState(null);
  const [failed, setFailed] = useState(false);
  const [showNew, setShowNew] = useState(false);

  useEffect(() => {
    if (!runId) return;
    let current = true;
    setFailed(false);
    loadNight(runId, asOf, conservative).then(built => {
      if (current) setScene(built && { ...built, now: asOf });
    }).catch(() => { if (current) { setScene(null); setFailed(true); } });
    return () => { current = false; };
  }, [runId, asOf, conservative]);

  // A new hour or a new plan starts from what was saved, not from the last comparison.
  useEffect(() => setShowNew(false), [asOf, night?.plan_id]);

  // Plans belong to one moment of the night. Ignore them while the screen is still catching up.
  const current = night && Date.parse(night.now) === Date.parse(asOf) ? night : null;
  const proposal = current?.proposal;
  const saved = current?.tasks;
  const short = useMemo(() => scene && shortfall(saved, proposal?.tasks, scene, current?.resources), [scene, saved, proposal, current]);

  if (failed) return <p role="status" className="small muted">{say("The night view could not load. The plan below still works.", "रात का चित्र नहीं खुला। नीचे की योजना देखी जा सकती है।")}</p>;
  if (!scene) return null;

  return <NightView scene={scene} lang={lang} tasks={(showNew && proposal ? proposal.tasks : saved) ?? []}
    stuck={showNew ? null : short} completed={night?.completed}
    badge={t("simulatedData") + " · " + say("forecast of", "पूर्वानुमान") + " " + formatTime12(scene.forecastAt)}>
    {proposal && saved && <div className="ns-change">
      <p><strong>{say("The forecast changed.", "पूर्वानुमान बदल गया।")}</strong> {short && say(
        `Covering the ${crop(short.crop).toLowerCase()} needs ${short.need} work hours. Only ${+short.left.toFixed(1)} are left before ${formatTime12(short.by)}.`,
        `${crop(short.crop)} ढकने में ${short.need} घंटे का काम है। ${formatTime12(short.by)} से पहले केवल ${+short.left.toFixed(1)} घंटे का काम हो सकता है।`)}</p>
      <div role="group" aria-label={say("Plan shown", "दिखाई गई योजना")}>
        {[false, true].map(v => <button key={String(v)} type="button" aria-pressed={showNew === v} onClick={() => setShowNew(v)}>
          {v ? say("New plan", "नई योजना") : say("Old plan", "पुरानी योजना")}</button>)}
      </div>
    </div>}
  </NightView>;
}

// One real farm, from live mode's tonight check. Shows nothing until there is a forecast with hourly values.
export function LiveNight({ data, lang, tasks, completed, heading = "h3" }) {
  const say = (en, hi) => lang === "en" ? en : hi;
  const scene = useMemo(() => { const night = liveNight(data); return night && { ...night, now: data.as_of }; }, [data]);
  if (!scene) return null;
  const source = !data.simulated ? say("Open-Meteo forecast", "Open-Meteo पूर्वानुमान")
    : data.forecast_source?.startsWith("Practice") ? say("Practice weather · simulated", "अभ्यास मौसम · नकली")
      : say("Test forecast", "परीक्षण पूर्वानुमान");
  return <NightView scene={scene} lang={lang} tasks={tasks ?? scene.tasks} completed={completed} heading={heading} checked
    badge={`${source} · ${data.forecast_age_h} ${say("h old", "घंटे पुराना")}${data.stale ? " · " + say("old forecast", "पुराना पूर्वानुमान") : ""}`}
    extraNote={say("Field temperatures are estimated from the area forecast with placeholder cooling values, not measured.",
      "खेत का तापमान इलाके के पूर्वानुमान से, अनुमानित मानों से निकाला गया है; मापा नहीं गया।")} />;
}

const GROUND = { low: ["low ground", "नीची ज़मीन"], middle: ["middle", "बीच"], high: ["high ground", "ऊँची ज़मीन"] };
const NOTHING = [];

function NightView({ scene, lang, tasks = NOTHING, stuck = null, completed, badge, heading: Heading = "h2", checked = false, extraNote, children }) {
  const say = (en, hi) => lang === "en" ? en : hi;
  const uid = useId().replace(/[^\w-]/g, ""), lamp = `url(#${uid}-lamp)`;
  const crop = key => CROP_META[key]?.[lang] ?? key;
  // A farmer's own field name when there is one; otherwise the crop.
  const called = id => { const f = scene.fields.find(x => x.id === id); return f.name ?? (lang === "en" ? crop(f.crop).toLowerCase() : crop(f.crop)); };
  const the = id => (scene.fields.find(x => x.id === id).name ? "" : "the ") + called(id);
  const list = ids => ids.slice(0, 2).map(called).join(", ")
    + (ids.length > 2 ? say(` and ${ids.length - 2} more`, ` और ${ids.length - 2} अन्य`) : "");
  const [at, setAt] = useState(() => positionOf(scene, scene.now));
  const [playing, setPlaying] = useState(false);
  const position = useRef(at);
  const move = value => { position.current = value; setAt(value); };
  const layout = useMemo(() => plotLayout(scene.fields), [scene]);
  const cards = scene.fields.length > 3; // too many to float over the drawing: numbered cards below it
  const named = scene.fields.some(f => f.name); // longer labels: on a phone these use the cards too

  useEffect(() => { setPlaying(false); move(positionOf(scene, scene.now)); }, [scene]);
  const last = scene.hours.length - 1;
  useEffect(() => {
    if (!playing) return;
    const go = value => { move(Math.min(value, last)); if (value >= last) setPlaying(false); };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const timer = setInterval(() => go(Math.floor(position.current) + 1), HOUR_MS);
      return () => clearInterval(timer);
    }
    let frame, before;
    const tick = now => {
      const value = position.current + (before ? Math.min(now - before, 100) : 0) / HOUR_MS;
      before = now;
      go(value);
      if (value < last) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, last]);

  const ms = timeAt(scene, at), now = Date.parse(scene.now);
  const clock = formatTime12(istIso(Math.floor(ms / 900000) * 900000));
  const moment = momentAt(scene, tasks, at), ids = moment.ids ?? [];
  const capital = text => text[0].toUpperCase() + text.slice(1);
  const caption = {
    start: () => say("Cold air is heavy. On calm, clear nights it sinks to the lowest ground first.", "ठंडी हवा भारी होती है। शांत, साफ़ रात में वह पहले निचली ज़मीन पर उतरती है।"),
    sinking: () => say(`Cold air is settling on your lowest ground: ${list(ids)}.`, `ठंडी हवा निचली ज़मीन पर जमा हो रही है: ${list(ids)}।`),
    clear: () => say("Every field is above its danger level at this hour.", "इस समय हर खेत खतरे की सीमा से ऊपर है।"),
    frost: () => say(`Frost danger begins: ${list(ids)}.`, `पाले का खतरा शुरू: ${list(ids)}।`),
    cold: () => say(`Frost danger continues: ${list(ids)}.`, `पाले का खतरा जारी: ${list(ids)}।`),
    safe: () => say(`Still above the danger level: ${list(ids)}.`, `अब भी खतरे की सीमा से ऊपर: ${list(ids)}।`),
    pump: () => say(`Planned: start the pump on ${the(ids[0])}.`, `योजना: ${called(ids[0])} में पंप चलाएँ।`),
    cover: () => stuck ? say(capital(`${the(ids[0])} cannot be fully covered in time.`), `${called(ids[0])} को समय पर पूरा नहीं ढका जा सकता।`)
      : say(`Planned: finish covering ${the(ids[0])} by now.`, `योजना: ${called(ids[0])} अब तक ढक जाए।`),
    end: () => say("The forecast ends here. Later hours are unknown.", "पूर्वानुमान यहीं तक है। आगे की जानकारी नहीं है।"),
  }[moment.kind]();
  const tag = kind => ({
    pump: say("Plan: pump on", "योजना: पंप चालू"), "pump-waiting": say("Pump planned", "पंप तय"),
    cover: say("Plan: covered", "योजना: ढका हुआ"), "cover-waiting": say("Cover planned", "ढकना तय"),
    "cover-missed": say("Not marked done", "काम दर्ज नहीं"),
  })[kind];
  const chill = Math.min(1, Math.max(0, (5.5 - Math.min(...scene.fields.map(f => tempAt(f, at)))) / 7));
  const rows = scene.fields.map((f, i) => {
    const task = tasks.find(x => x.field_id === f.id);
    const kind = workAt(task, ms, completed?.[f.id], now);
    return { ...f, ...layout[i], number: i + 1, kind, temp: degrees(tempAt(f, at)), frosty: isFrosty(f, at), part: stuck?.id === f.id };
  });

  return <section className="night-scene" aria-labelledby={uid + "-title"} data-playing={playing}>
    <header>
      <div><Heading id={uid + "-title"}>{say("Tonight on your farm", "आज रात आपके खेत")}</Heading>
        <span className="ns-sim">{badge}</span></div>
      <p className="ns-clock"><strong data-testid="scene-clock">{clock}</strong>
        <span>{Math.abs(ms - now) < 900000 ? (checked ? say("When checked", "जाँच के समय") : say("Now", "अभी")) : ms > now ? say("Forecast", "पूर्वानुमान") : say("Earlier", "पहले")}</span></p>
    </header>
    <div className="ns-view" data-cards={cards} data-named={named}>
      <svg viewBox="0 50 900 390" aria-hidden="true">
        <defs>
          <filter id={uid + "-blur"} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="16" /></filter>
          <radialGradient id={uid + "-lamp"}><stop offset="0" stopColor="#ffd27a" stopOpacity=".75" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></radialGradient>
        </defs>
        {STARS.map(([x, y], i) => <circle key={x} cx={x} cy={y} r={1 + i % 3 * .45} className="ns-star" style={{ animationDelay: `${i * .4}s` }} />)}
        <g transform={`translate(${90 + at / (last || 1) * 540} ${122 - Math.sin(at / (last || 1) * Math.PI) * 30})`}>
          <path d="M0 -22 A22 22 0 1 0 20 10 A18 18 0 1 1 0 -22Z" className="ns-moon" /></g>
        <Land lamp={lamp} />
        {rows.map(f => <g key={f.id} className="ns-plot" data-crop={f.crop} data-frost={f.frosty}>
          <polygon points={outline(f.quad)} className="ns-soil" />
          <Crops crop={f.crop} quad={f.quad} columns={f.columns} />
          <polygon points={outline(f.quad)} className="ns-frost" />
          {FLAKES.map(([u, v], i) => { const [x, y] = inside(f.quad, u, v); return <path key={i} className="ns-flake" style={{ transitionDelay: `${i * 90}ms` }}
            d={`M${x - 7} ${y}h14M${x - 3.5} ${y - 6}l7 12M${x + 3.5} ${y - 6}l-7 12`} />; })}
          <Work kind={f.kind} quad={f.quad} share={f.part ? stuck.left / stuck.need : 1} lamp={lamp} />
          {(cards || named) && <g className="ns-number"><circle cx={f.label[0]} cy={f.label[1] - 12} r="17" /><text x={f.label[0]} y={f.label[1] - 6}>{f.number}</text></g>}
        </g>)}
        <g filter={`url(#${uid}-blur)`} opacity={chill * .6} className="ns-mist">
          <ellipse cx="150" cy="392" rx="210" ry="34" /><ellipse cx="300" cy="366" rx="170" ry="20" /><ellipse cx="470" cy="352" rx="150" ry="13" />
        </g>
      </svg>
      <ul>
        {rows.map(f => <li key={f.id} data-frost={f.frosty} style={cards ? undefined : { left: `${f.label[0] / 9}%`, bottom: `${(440 - f.label[1]) / 3.9}%` }}>
          <span title={f.name ?? undefined}>{(cards || named) && <i className="ns-index">{f.number} · </i>}{f.name ?? crop(f.crop)}</span>
          {f.name && <small>{crop(f.crop)} · {say(...GROUND[f.position])}</small>}
          <strong>{f.temp}</strong>
          <small>{f.frosty ? <><b aria-hidden="true">❄</b> {say("Frost danger", "पाले का खतरा")}</> : say("Danger at ", "खतरा ") + limitText(f.limit)}</small>
          {f.kind && <em data-work={f.kind}>{f.part && f.kind === "cover" ? say("Not finished", "अधूरा")
            : f.kind === "cover" && completed?.[f.id] ? say("Covered", "ढका हुआ") : tag(f.kind)}</em>}
        </li>)}
      </ul>
    </div>
    <div className="ns-controls">
      <p role="status" data-testid="scene-caption">{caption}</p>
      <div className="ns-play">
        <Button variant="primary" onClick={() => { if (!playing && at >= last) move(0); setPlaying(!playing); }}>
          <Icon name={playing ? "pause" : "play"} size={16} /> {playing ? say("Pause", "रोकें") : say("Play the night", "रात चलाएँ")}</Button>
        <div className="ns-track">
          <input type="range" min="0" max={last} step="0.01" value={at} aria-label={say("Time of night", "रात का समय")} aria-valuetext={clock}
            onChange={e => { setPlaying(false); move(+e.target.value); }}
            onKeyDown={e => {
              const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
              if (!step) return;
              e.preventDefault(); setPlaying(false); move(Math.min(last, Math.max(0, Math.round(at) + step)));
            }} />
          <div className="ns-ticks" aria-hidden="true">{scene.hours.map((h, i) => i % 2 === 0 &&
            <span key={h} style={{ left: `${i / last * 100}%` }}>{formatTime12(h).replace(":00", "")}</span>)}</div>
        </div>
      </div>
      {children}
      <p className="ns-note">{say("Temperatures are the forecast without protection. The drawing is an illustration, not a prediction that work succeeds.",
        "तापमान बिना बचाव का पूर्वानुमान है। यह केवल चित्र है; इससे बचाव की गारंटी नहीं है।")}
        {[...new Set(scene.fields.filter(f => f.placeholder).map(f => f.crop))].map(key => " " + (extraNote  // only real farms pass a note; the replay keeps its demo label
          ? say(`${crop(key)} danger level: not yet checked by an expert.`, `${crop(key)} की खतरे की सीमा अभी विशेषज्ञ ने नहीं जाँची है।`)
          : say(`${crop(key)} danger level: demo placeholder.`, `${crop(key)} की खतरे की सीमा: केवल डेमो के लिए।`)))}
        {extraNote && " " + extraNote}</p>
    </div>
  </section>;
}
