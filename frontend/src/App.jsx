import { rememberPlan } from "./OfflineFarm.jsx";
import FieldPlanScreen from "./screens/FieldPlanScreen.jsx";
import React, { useCallback, useEffect, useRef, useState } from "react";
import AwsTrace from "./AwsTrace.jsx";
import HowItRuns from "./HowItRuns.jsx";
import {
  clearPrivateData,
  enqueueTap,
  LOGIN_KEY,
  PENDING_TAPS_KEY,
  pendingAfterSync,
  replayQueue,
  restoreQueue,
  syncSummary,
} from "./offlineQueue.js";
import { readLang, writeLang } from "./coordLabels.js";
import { DEPLOYMENT } from "./deployment.js";
import { STORY } from "./story.js";
import { skyFor } from "./sky.js";
import { FARM, OFFICIAL_TAB_IDS, FARMER_PROFILES, REPLAY_TICKS, linkedView } from "./replayConfig.js";
import { formatTime12, readUiLang, uiText, writeUiLang } from "./copy.js";
import { LanguageProvider } from "./langContext.jsx";
import Masthead from "./shell/Masthead.jsx";
import PrimaryNav from "./shell/PrimaryNav.jsx";
import PresenterRail from "./shell/PresenterRail.jsx";
import DangerBanner from "./ui/DangerBanner.jsx";
import { Button, Disclosure, ErrorPanel, Icon } from "./ui/index.jsx";
import { clearDraft } from "./claimRecord.js";
import LoginScreen from "./screens/LoginScreen.jsx";
import AlertScreen from "./screens/AlertScreen.jsx";
import OverviewScreen from "./screens/OverviewScreen.jsx";
import ForecastScreen from "./screens/ForecastScreen.jsx";
import FarmerScreen from "./screens/FarmerScreen.jsx";
import CommunityScreen from "./screens/CommunityScreen.jsx";
import ReportScreen from "./screens/ReportScreen.jsx";
import MoreScreen from "./screens/MoreScreen.jsx";
import {
  confirmAlert,
  fetchAlert,
  fetchDashboard,
  fetchDecisions,
  fetchNight,
  openFarmAlert,
  startRun,
} from "./apiClient.js";

function viewFromAddress() {
  try {
    return linkedView(window.location.search);
  } catch {
    return { tickIndex: null, tab: null };
  }
}

function storyRequested() {
  try {
    return new URLSearchParams(window.location.search).has("story");
  } catch {
    return false;
  }
}

const replayKey = "pehle.alerts.v2";

function resumeRequest() {
  try {
    const saved = localStorage.getItem(replayKey) || sessionStorage.getItem(replayKey);
    if (saved) return saved;
  } catch {
    // Storage can be disabled in private browsing.
  }
  return `forecast-${crypto.randomUUID()}`;
}

const DEPLOYMENT_LABEL = DEPLOYMENT === "aws" ? "AWS demo · synthetic data" : "Simulated · local replay";

export default function App() {
  const [linked] = useState(viewFromAddress);
  const [activeTab, setActiveTab] = useState(linked.tab ?? "alert");
  const [tickIndex, setTickIndex] = useState(2); // 21:15 IST default
  const [farmerId, setFarmerId] = useState("F07");

  const [runMeta, setRunMeta] = useState(null);
  const [decisionsData, setDecisionsData] = useState(null);
  const [prevDecisionsData, setPrevDecisionsData] = useState(null);
  const [alertData, setAlertData] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);

  const [offlineStatus, setOfflineStatus] = useState("");
  const [nightData, setNightData] = useState(null);
  const [signedIn, setSignedIn] = useState(() => {
    try { return localStorage.getItem(LOGIN_KEY) === FARM.farmerId; } catch { return false; }
  });
  const signIn = () => {
    try { localStorage.setItem(LOGIN_KEY, FARM.farmerId); } catch { /* the tab still works for now */ }
    setActiveTab(linked.tab ?? "alert");
    setSignedIn(true);
  };
  const signOut = () => {
    clearPrivateData(globalThis.localStorage, globalThis.sessionStorage);
    started.current = false;
    clearDraft();
    setStoryOn(false);
    setTapQueue([]);
    setNightData(null);
    setRunMeta(null);
    setSignedIn(false);
  };

  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState(null);
  const mainRef = useRef(null);
  // Simulated network switch for the farmer phone (N09). Off queues Done taps until Sync.
  const [offline, setOffline] = useState(false);
  const [tapQueue, setTapQueue] = useState([]);
  const [uiLang, setUiLangState] = useState(() => readUiLang(undefined, typeof window !== "undefined" ? window.location.search : ""));
  const [coordLang, setCoordLangState] = useState(readLang);
  const setCoordLang = lang => { setCoordLangState(lang); writeLang(lang); };
  const setUiLang = lang => {
    const next = lang === "en" ? "en" : "hi";
    setUiLangState(next);
    writeUiLang(next);
    setCoordLang(next);
  };
  const [actionNote, setActionNote] = useState("");
  const [storyOn, setStoryOn] = useState(storyRequested);
  const [storyIndex, setStoryIndex] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [traceVersion, setTraceVersion] = useState(0);

  const generation = useRef(0);
  const [initialRequest] = useState(resumeRequest);
  const confirming = useRef(false);
  const practice = runMeta?.scenario === "community.demo";
  const currentTick = REPLAY_TICKS[tickIndex];

  const selectFarmer = id => {
    setFarmerId(id);
    try {
      localStorage.setItem("pehle.demo.farmer", id);
    } catch {
      // Selection still works for the current page.
    }
  };

  // Story beats only navigate. Any write still needs an explicit click.
  const goToBeat = index => {
    const beat = STORY[index];
    if (!beat) return;
    setStoryIndex(index);
    setTickIndex(REPLAY_TICKS.findIndex(t => t.iso === beat.tick));
    setActiveTab(beat.tab);
    selectFarmer(beat.farmerId);
  };

  const loadRunState = useCallback(async (runId, asOfIso, selectedFarmer) => {
    const generationId = ++generation.current;
    setLoading(true);
    setError(null);
    setDecisionsData(null);
    setPrevDecisionsData(null);
    setAlertData(null);
    setDashboardData(null);
    setNightData(null);
    try {
      if (asOfIso === REPLAY_TICKS[0].iso) {
        throw { code: "FORECAST_UNAVAILABLE", message: "The first forecast arrives at 21:00 IST." };
      }
      const decRes = await fetchDecisions(runId, { asOf: asOfIso, farmerId: selectedFarmer });
      if (generationId !== generation.current) return;
      const farmer = decRes.decisions.find(d => d.audience === "farmer");
      const quiet = !practice && (!farmer?.first_crossing || !farmer.action_window);
      const tickPos = REPLAY_TICKS.findIndex(t => t.iso === asOfIso);
      const prevTickIso = tickPos === 4 || tickPos === 5 ? REPLAY_TICKS[tickPos - 1].iso : null;
      const prevReq = prevTickIso
        ? fetchDecisions(runId, { asOf: prevTickIso, farmerId: selectedFarmer }).catch(() => null)
        : Promise.resolve(null);
      const [prevDecRes, nightRes, [alertRes, dashRes]] = await Promise.all([
        prevReq,
        fetchNight(runId, { ...FARM, asOf: asOfIso }),
        decRes.read_only ? Promise.resolve([null, null]) : Promise.all([
          // Forecast-driven runs create an alert only inside an open window, so 404 means none was sent.
          quiet ? null : fetchAlert(runId, selectedFarmer.replace(/^F/, "A"), selectedFarmer)
            .catch(err => { if (!practice && err.status === 404) return null; throw err; }),
          fetchDashboard(runId),
        ]),
      ]);
      if (generationId !== generation.current) return;
      setDecisionsData(decRes);
      setPrevDecisionsData(prevDecRes);
      setAlertData(alertRes);
      setDashboardData(dashRes);
      setNightData(nightRes);
    } catch (err) {
      if (generationId !== generation.current) return;
      setError({
        status: err.status,
        code: err.code || "ERROR",
        message: err.message,
        retryable: Boolean(err.retryable),
      });
      if (err.code === "FORECAST_UNAVAILABLE") {
        setDecisionsData(null);
      }
    } finally {
      if (generationId === generation.current) {
        setLoading(false);
        setTraceVersion(v => v + 1);
      }
    }
  }, [practice]);

  const initDemoRun = useCallback(
    async (reqId) => {
      setLoading(true);
      setError(null);
      setActionNote("");

      try {
        const scenario = reqId.startsWith("practice-") ? "community.demo" : "community.forecast";
        const meta = await startRun(reqId, scenario);
        setOffline(false);
        let selected = "F07";
        let savedQueue = [];
        try {
          savedQueue = restoreQueue(localStorage, meta.run_id);
          if (localStorage.getItem(replayKey) === reqId) {
            const saved = localStorage.getItem("pehle.demo.farmer");
            if (FARMER_PROFILES.some(profile => profile.farmerId === saved)) selected = saved;
          }
          localStorage.setItem(replayKey, reqId);
          localStorage.setItem("pehle.demo.farmer", selected);
        } catch {
          // Continue with an in-memory replay when storage is unavailable.
        }
        const cursor = REPLAY_TICKS.findIndex(t => Date.parse(t.iso) >= Date.parse(meta.as_of));
        setTickIndex(linked.tickIndex ?? (cursor < 0 ? REPLAY_TICKS.length - 1 : Math.max(2, cursor)));
        setTapQueue(savedQueue);
        setFarmerId(selected);
        setRunMeta({ ...meta, scenario });
      } catch (err) {
        setError({
          status: err.status,
          code: err.code || "INIT_FAILED",
          message: err.message,
          retryable: Boolean(err.retryable),
        });
        setLoading(false);
      }
    },
    []
  );

  // The night starts at the first sign-in, because starting it can message a real phone.
  const started = useRef(false);
  useEffect(() => {
    if (!signedIn || started.current) return;
    started.current = true;
    initDemoRun(initialRequest);
  }, [signedIn, initDemoRun, initialRequest]);

  // Follow a WhatsApp message until WhatsApp accepts or refuses it.
  useEffect(() => {
    if (!nightData?.message?.pending || !runMeta?.run_id) return;
    let stale = false;
    const timer = setTimeout(() => {
      fetchNight(runMeta.run_id, { ...FARM, asOf: currentTick.iso })
        .then(next => { if (!stale) setNightData(next); }).catch(() => {});
    }, 2000);
    return () => { stale = true; clearTimeout(timer); };
  }, [nightData, runMeta?.run_id, currentTick.iso]);

  useEffect(() => {
    if (!runMeta?.run_id) return;
    setActionNote("");
    loadRunState(runMeta.run_id, currentTick.iso, farmerId);
  }, [runMeta?.run_id, currentTick.iso, farmerId, loadRunState]);

  useEffect(() => {
    if (!runMeta?.run_id) return;
    try {
      localStorage.setItem(PENDING_TAPS_KEY, JSON.stringify({ runId: runMeta.run_id, taps: tapQueue }));
    } catch {
      if (tapQueue.length) setActionNote("Browser storage unavailable. Sync before refreshing.");
    }
  }, [tapQueue, runMeta?.run_id]);

  useEffect(() => {
    if (!signedIn || !runMeta?.run_id) return;
    const preparation = rememberPlan(runMeta.run_id, nightData, uiLang);
    let current = true;
    setOfflineStatus(preparation ? "loading" : "");
    if (preparation) preparation.then(status => {
      if (current) setOfflineStatus(status);
    }).catch(() => { if (current) setOfflineStatus("failed"); });
    return () => { current = false; };
  }, [runMeta?.run_id, nightData, signedIn, uiLang]);

  const handleOpenAlert = async () => {
    if (!runMeta?.run_id || confirming.current) return;
    confirming.current = true;
    setActionBusy(true);
    const startedAt = generation.current;
    try {
      const opened = await openFarmAlert(runMeta.run_id, FARM);
      if (startedAt === generation.current) setNightData(opened);
    } catch (err) {
      setError({ status: err.status, code: err.code, message: err.message, retryable: err.retryable });
    } finally {
      confirming.current = false;
      setActionBusy(false);
      setTraceVersion(v => v + 1);
    }
  };

  const handleConfirmDone = async () => {
    if (offline && runMeta?.run_id && alertData && alertData.status !== "CONFIRMED") {
      setTapQueue(q => enqueueTap(q, { alertId: alertData.alert_id, farmerId: alertData.farmer_id, tappedAt: currentTick.iso }));
      setActionNote(`Network off (simulated): Done for ${alertData.alert_id} is queued on the phone.`);
      return;
    }
    if (!runMeta?.run_id || !alertData || alertData.status === "CONFIRMED" || confirming.current) return;
    confirming.current = true;
    setActionBusy(true);
    setActionNote("");
    try {
      const conf = await confirmAlert(runMeta.run_id, alertData.alert_id, alertData.farmer_id);
      setTapQueue(q => q.filter(t => t.alertId !== alertData.alert_id));
      setActionNote(`Confirmed ${conf.alert_id} at ${formatTime12(conf.confirmed_at)}.`);
      await loadRunState(runMeta.run_id, currentTick.iso, farmerId);
    } catch (err) {
      setError({ status: err.status, code: err.code, message: err.message, retryable: err.retryable });
    } finally {
      confirming.current = false;
      setActionBusy(false);
    }
  };

  const handleSync = async () => {
    if (!runMeta?.run_id || !tapQueue.length || confirming.current) return;
    confirming.current = true;
    setActionBusy(true);
    setOffline(false);
    try {
      const results = await replayQueue(tapQueue, t => confirmAlert(runMeta.run_id, t.alertId, t.farmerId));
      const s = syncSummary(results);
      const pending = pendingAfterSync(results);
      setTapQueue(pending);
      setActionNote(`Synced ${s.sent} of ${s.taps} queued ${s.taps === 1 ? "tap" : "taps"}: ` +
        `${s.confirmations} ${s.confirmations === 1 ? "confirmation" : "confirmations"} recorded` +
        (s.confirmedAt ? ` at ${formatTime12(s.confirmedAt)}` : "") +
        (s.sent > s.confirmations && s.deduplicated ? ". Repeat taps returned the same record, so nothing was counted twice." : ".") +
        (pending.length ? ` ${pending.length} still queued. Retry Sync.` : ""));
      await loadRunState(runMeta.run_id, currentTick.iso, farmerId);
    } finally {
      confirming.current = false;
      setActionBusy(false);
    }
  };

  const atEnd = tickIndex >= REPLAY_TICKS.findIndex(t => t.chip === "05:00");
  const cursorIndex = decisionsData?.read_only
    ? REPLAY_TICKS.findIndex(t => Date.parse(t.iso) >= Date.parse(decisionsData.cursor)) : -1;
  const sky = skyFor(decisionsData?.as_of ?? currentTick.iso);
  const flagged = dashboardData?.follow_up?.some(r => r.status === "FLAGGED");
  const newRun = () => initDemoRun(`${practice ? "practice" : "forecast"}-${crypto.randomUUID()}`);
  const goTo = tab => {
    setActiveTab(tab);
    window.scrollTo?.({ top: 0 });
    requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
  };

  let screen;
  if (activeTab === "alert") {
    screen = <AlertScreen night={nightData} loading={loading || !runMeta && !error} busy={actionBusy}
      beforeForecast={tickIndex === 0} onFirstForecast={() => setTickIndex(1)}
      onOpen={handleOpenAlert} onNext={() => goTo("fields")} />;
  } else if (activeTab === "overview") {
    screen = <OverviewScreen forecast={decisionsData} dashboard={dashboardData} practice={practice}
      atEnd={atEnd} busy={actionBusy} onGo={goTo} onFirstForecast={() => setTickIndex(1)} />;
  } else if (activeTab === "forecast") {
    screen = <ForecastScreen runId={runMeta?.run_id} forecast={decisionsData} previous={prevDecisionsData} farmerId={farmerId}
      onFarmer={selectFarmer} practice={practice} tickKey={currentTick.iso} onFirstForecast={() => setTickIndex(1)} />;
  } else if (activeTab === "fields") {
    screen = <FieldPlanScreen offlineStatus={offlineStatus} night={nightData} onSaved={setNightData} loading={loading || actionBusy} onReset={newRun} key={runMeta?.run_id} runId={runMeta?.run_id} asOf={currentTick.iso} />;
  } else if (activeTab === "farmer") {
    screen = <FarmerScreen alert={alertData} forecast={decisionsData} dashboard={dashboardData} farmerId={farmerId}
      onFarmer={selectFarmer} practice={practice} loading={loading} busy={actionBusy} error={error} onDone={handleConfirmDone}
      offline={offline} setOffline={setOffline} tapQueue={tapQueue} onSync={handleSync} />;
  } else if (activeTab === "community") {
    screen = <CommunityScreen dashboard={dashboardData} forecast={decisionsData} practice={practice}
      loading={loading} lang={uiLang} onLang={setUiLang} asOf={formatTime12(decisionsData?.as_of || currentTick.iso)} />;
  } else if (activeTab === "more") {
    screen = <MoreScreen dashboard={dashboardData} onGo={goTo} onSignOut={signOut}
      storyOn={storyOn} onToggleStory={() => { if (storyOn) setStoryOn(false); else { setStoryOn(true); goToBeat(0); } }}
      onOpenDemo={() => { setDrawerOpen(true); window.scrollTo?.({ top: 0 }); }} />;
  } else {
    screen = <ReportScreen runId={runMeta?.run_id} forecast={decisionsData} dashboard={dashboardData} practice={practice}
      atEnd={atEnd} busy={actionBusy} onDawn={() => setTickIndex(REPLAY_TICKS.length - 1)} />;
  }

  if (!signedIn) {
    return <LanguageProvider value={{ lang: uiLang, setLang: setUiLang }}><LoginScreen onSignIn={signIn} /></LanguageProvider>;
  }

  const isFarmerScreen = activeTab === "overview";
  const isOfficialScreen = OFFICIAL_TAB_IDS.has(activeTab);

  return (
    <LanguageProvider value={{ lang: uiLang, setLang: setUiLang }}>
    <div className="app" lang={uiLang}>
      <a className="skip-link" href="#main">{uiText(uiLang, "skipToContent")}</a>
      <Masthead sky={sky} practice={practice} busy={actionBusy} loading={loading}
        storyOn={storyOn} onToggleStory={() => { if (storyOn) setStoryOn(false); else { setStoryOn(true); goToBeat(0); } }}
        onReset={newRun} onScenario={mode => initDemoRun(`${mode}-${crypto.randomUUID()}`)}
        tickIndex={tickIndex} onTick={i => { if (i >= 0 && i < REPLAY_TICKS.length) setTickIndex(i); }} decisions={decisionsData}
        drawerOpen={drawerOpen} onToggleDrawer={() => setDrawerOpen(o => !o)} />
      <PrimaryNav active={activeTab} onSelect={goTo} attention={{ community: flagged }} />
      {storyOn && <PresenterRail index={storyIndex} onGo={goToBeat} onClose={() => setStoryOn(false)} disabled={actionBusy} />}

      <main id="main" ref={mainRef} tabIndex={-1} className="wrap screen" aria-busy={loading || undefined}
        data-updating={loading ? "true" : undefined}>
        {isOfficialScreen && (
          <div className="subscreen-back">
            <Button variant="secondary" onClick={() => goTo("more")}>
              <Icon name="back" size={16} /> {uiText(uiLang, "backToMore")}
            </Button>
          </div>
        )}
        {isFarmerScreen && <DangerBanner forecast={decisionsData} />}
        <div className="status-area">
          {decisionsData?.read_only && (
            <p className="notice" data-tone="info" role="status">
              <Icon name="clock" size={18} />
              <span>{uiText(uiLang, "earlierNotice", { time: formatTime12(decisionsData.cursor) })}</span>
              {cursorIndex >= 0 && <Button onClick={() => setTickIndex(cursorIndex)}>{uiText(uiLang, "backToTime", { time: REPLAY_TICKS[cursorIndex].label })}</Button>}
            </p>
          )}
          {error && (
            <ErrorPanel error={error} busy={loading}
              onRetry={() => runMeta?.run_id ? loadRunState(runMeta.run_id, currentTick.iso, farmerId) : initDemoRun(initialRequest)}
              onRestart={newRun} />
          )}
          {actionNote && (
            <div className="notice" data-tone="success" role="status">
              <Icon name="check" size={18} /><span>{actionNote}</span>
            </div>
          )}
        </div>
        {screen}
      </main>

      <footer className="app-footer">
        <div className="wrap">
          <p className="footer-info">
            <Icon name="info" size={16} /> <span><strong>{uiText(uiLang, "demoPill")}:</strong> {uiText(uiLang, "demoNote")}</span>
          </p>
          <Disclosure summary="For developers &amp; judges: how it runs &amp; live AWS trace">
            <div className="stack">
              <HowItRuns />
              <AwsTrace version={traceVersion} />
            </div>
          </Disclosure>
        </div>
      </footer>
    </div>
    </LanguageProvider>
  );
}
