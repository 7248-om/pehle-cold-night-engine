import ShareAlert from "../ShareAlert.jsx";
import React, { useId } from "react";
import HindiAudio from "../HindiAudio.jsx";
import { Button, EmptyState, Icon, Section, Skeleton, StatusChip } from "../ui/index.jsx";
import { ageText, alertPhase, captureText, cropNames, messageNote } from "../alertView.js";
import { CROP_META, formatTime12 } from "../copy.js";
import { useLang } from "../langContext.jsx";

const cropName = (crop, lang) => CROP_META[crop]?.[lang === "en" ? "en" : "hi"] ?? crop;

function ForecastAge({ forecast }) {
  const { lang, t } = useLang();
  return (
    <div className="alert-source">
      <p><Icon name="clock" size={16} /> <span>{t("alertForecastFrom", {
        when: captureText(forecast.fetched_at, lang), age: ageText(forecast.age_minutes, lang),
      })}</span></p>
      <p className="tag">{t("simulatedData")}</p>
      {forecast.stale && <p className="notice" data-tone="warn" role="status">{t("alertForecastOld")}</p>}
    </div>
  );
}

function FieldList({ night }) {
  const { lang, t } = useLang();
  const others = night.fields.filter(f => !night.alert.fields_at_risk.some(r => r.field_id === f.field_id));
  return (
    <>
      <ul className="alert-fields">
        {night.alert.fields_at_risk.map(f => (
          <li key={f.field_id}>
            <span className="alert-crop" aria-hidden="true">{CROP_META[f.crop]?.icon}</span>
            <div>
              <strong>{t("alertFieldName", { crop: cropName(f.crop, lang), id: f.field_id })}</strong>
              <span>{t("alertFieldWhy", { met: f.models_met, total: f.model_count, limit: f.threshold_c })}</span>
              {f.threshold_is_placeholder && <span className="tag">{t("demoPlaceholder")}</span>}
            </div>
          </li>
        ))}
      </ul>
      {others.length > 0 && <p className="small muted">{t("alertOthers", { crops: cropNames(others, lang) })}</p>}
    </>
  );
}

function MessageStatus({ message }) {
  const { t } = useLang();
  const note = messageNote(message);
  return note && <p className="notice" data-tone={note.tone} role="status">{t(note.key)}</p>;
}

export default function AlertScreen({ night, loading, busy, beforeForecast, onFirstForecast, onOpen, onNext }) {
  const { lang, t, Listen, real } = useLang();
  const titleId = useId();
  const phase = alertPhase(night);

  if (phase === "waiting") {
    if (loading) return <Skeleton blocks={2} />;
    return beforeForecast ? (
      <div data-story-focus="alert">
        <EmptyState title={t("firstReportAt9")}
          action={<Button variant="primary" onClick={onFirstForecast}>{t("goTo9pm")}</Button>} />
      </div>
    ) : null;
  }

  if (phase === "quiet") {
    return (
      <div data-story-focus="alert">
        <Section title={t("alertQuietTitle")}>
          <p>{t("alertQuietBody", { crops: cropNames(night.fields, lang) })}</p>
          <ForecastAge forecast={night.forecast} />
        </Section>
      </div>
    );
  }

  const { alert } = night;
  if (phase === "new") {
    return (
      <section className="alert-card" data-story-focus="alert" data-phase="new" aria-labelledby={titleId}>
        <p className="alert-meta"><Icon name="alert" size={18} /> {t("alertFrom", { time: formatTime12(alert.sent_at) })}
          {alert.reminded_at && <StatusChip state="attention">{t("alertReminded", { time: formatTime12(alert.reminded_at) })}</StatusChip>}
        </p>
        <h2 id={titleId}>{t("alertTitle")}</h2>
        <p className="alert-lead">{t("alertPreview", { crops: cropNames(alert.fields_at_risk, lang) })}</p>
        <Button variant="primary" className="btn-lg alert-main" busy={busy} disabled={loading || night.read_only}
          onClick={onOpen}>{t("openMessage")}</Button>
        {Listen && <Listen text={lang === "en" ? alert.spoken_en : alert.spoken_hi} />}
        <MessageStatus message={night.message} />
        <p className="tag">{t("simulatedData")}</p>
      </section>
    );
  }

  return (
    <section className="alert-card" data-story-focus="alert" data-phase="open" aria-labelledby={titleId}>
      <p className="alert-meta"><Icon name="check" size={18} /> {t("alertOpened", { time: formatTime12(alert.opened_at) })}</p>
      <h2 id={titleId}>{t("alertTitle")}</h2>
      {alert.risk_passed && <p className="notice" data-tone="info" role="status">{t("alertRiskPassed")}</p>}
      <p className="alert-text" lang={lang}>{lang === "en" ? alert.text_en : alert.text_hi}</p>
      {Listen ? <Listen text={lang === "en" ? alert.spoken_en : alert.spoken_hi} />
        : <HindiAudio text={lang === "en" ? alert.text_en : alert.text_hi} rawHindi={alert.text_hi} url={alert.audio_url} />}
      <MessageStatus message={night.message} />
      {alert.action_by && (
        <p className="alert-deadline"><strong>{t("alertDecideBy", { time: formatTime12(alert.action_by) })}</strong>
          <span className="small muted">{alert.at_frost
            ? (lang === "en" ? "First likely frost hour" : "पाले का पहला संभावित घंटा") : t("alertDeadlineRule")}</span></p>
      )}
      {!alert.risk_passed && <ShareAlert lang={lang} simulated={!real} practice={!!Listen} text={lang === "en" ? alert.text_en : alert.text_hi} />}
      <h3>{t("alertFieldsTitle")}</h3>
      <FieldList night={night} />
      <ForecastAge forecast={night.forecast} />
      <Button variant="primary" className="btn-lg alert-main" onClick={onNext}>
        {t("alertNext")} <Icon name="arrow" size={18} />
      </Button>
      <p className="small muted">{t("alertAdvisory")}</p>
    </section>
  );
}
