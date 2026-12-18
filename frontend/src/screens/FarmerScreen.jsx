import React from "react";
import FarmerPhone from "../FarmerPhone.jsx";
import FarmerPicker from "./FarmerPicker.jsx";
import { Button, Disclosure, EmptyState, Section, Skeleton, StatusChip } from "../ui/index.jsx";
import { CROP_META, FARMER_DISPLAY, formatTime12 } from "../copy.js";
import { useLang } from "../langContext.jsx";

export default function FarmerScreen({
  alert, forecast, dashboard, farmerId, onFarmer, practice, loading, busy, error, onDone,
  offline, setOffline, tapQueue, onSync,
}) {
  const { lang, t } = useLang();
  const info = FARMER_DISPLAY[farmerId];
  const crop = CROP_META[info?.crop];
  const farmerName = lang === "en" ? info?.nameEn : info?.nameHi;
  const cropName = lang === "en" ? crop?.en : crop?.hi;
  const farmerDecision = forecast?.decisions?.find(d => d.audience === "farmer");
  const queuedHere = alert ? tapQueue.filter(tItem => tItem.alertId === alert.alert_id).length : 0;
  const queuedElsewhere = tapQueue.length > 0 && !forecast?.read_only &&
    !tapQueue.some(tItem => tItem.alertId === alert?.alert_id && alert.status !== "CLEARED");

  const stageLabel = {
    PENDING: ["open", lang === "en" ? "Sent · Waiting for Done" : "संदेश भेजा · जवाब का इंतज़ार"],
    SENT: ["open", lang === "en" ? "Sent · Waiting for Done" : "संदेश भेजा · जवाब का इंतज़ार"],
    REMINDED: ["attention", lang === "en" ? "Reminded" : "दोबारा याद दिलाया"],
    FLAGGED: ["attention", lang === "en" ? "Needs call" : "कॉल करना है"],
    CONFIRMED: ["done", t("doneConfirmed")],
    CLEARED: ["cleared", lang === "en" ? "Cleared" : "सुरक्षित"],
  };
  const [chipState, chipLabel] = stageLabel[alert?.status] ?? ["waiting", lang === "en" ? "No alert" : "कोई संदेश नहीं"];

  let phone;
  if (loading && !alert) phone = <Skeleton blocks={2} />;
  else if (alert?.status === "CLEARED") {
    phone = (
      <EmptyState icon="check" title={t("alertClearedTitle")}>
        <p>{t("alertClearedBody")}</p>
      </EmptyState>
    );
  } else if (alert) {
    phone = (
      <div className="phone-shell" data-story-focus="phone">
        <div className="phone-notch" aria-hidden="true" />
        <FarmerPhone key={alert.alert_id} alert={alert} forecast={forecast}
          communityTotal={dashboard?.community_size ?? dashboard?.total} communityConfirmed={dashboard?.confirmed}
          busy={loading || busy} onDone={onDone}
          network={{ offline, queued: queuedHere, setOffline, onSync }} />
      </div>
    );
  } else if (!practice && forecast && !forecast.read_only && !error) {
    phone = (
      <EmptyState title={t("noAlertForFarmer", { name: farmerName || "Farmer" })}>
        <p>{t("noAlertCropBody", { crop: cropName || "" })}</p>
        <p>{farmerDecision?.first_crossing
          ? (lang === "en" ? "The safe review time ended before an alert was sent." : "संदेश भेजने का समय समाप्त हो गया था।")
          : (lang === "en" ? "Cold risk has not reached the danger level for this crop." : "इस फसल के लिए खतरा अभी सीमा तक नहीं पहुँचा है।")}</p>
      </EmptyState>
    );
  } else {
    phone = (
      <EmptyState title={t("availableAfter9")}>
        <p>{t("moveTimeTo915")}</p>
      </EmptyState>
    );
  }

  return (
    <div className="stack">
      <div className="screen-head">
        <div>
          <h2>{t("farmerTitle")}</h2>
          <p>{t("farmerSub")}</p>
        </div>
      </div>

      {queuedElsewhere && (
        <div className="notice" data-tone="warn" role="status">
          <span>
            {lang === "en"
              ? `${tapQueue.length} Done ${tapQueue.length === 1 ? "tap is" : "taps are"} saved offline.`
              : `${tapQueue.length} जवाब फ़ोन में सहेजे गए हैं।`}
          </span>
          <Button disabled={busy || loading} onClick={onSync}>
            {lang === "en" ? `Send saved replies (${tapQueue.length})` : `सहेजे जवाब भेजें (${tapQueue.length})`}
          </Button>
        </div>
      )}

      <div className="farmer-layout">
        <div className="stack">
          {phone}
          <Section title={t("switchFarmer")} level={3}>
            <FarmerPicker value={farmerId} onChange={onFarmer} disabled={busy} />
          </Section>
        </div>

        <Disclosure summary={t("moreStatusDetails")}>
          <div className="meaning">
            {alert && <p><StatusChip state={chipState}>{chipLabel}</StatusChip></p>}
            <dl>
              <div>
                <dt>{t("farmerAndCrop")}</dt>
                <dd>{farmerName} · {crop?.icon} {cropName}</dd>
              </div>
              {alert && (
                <div>
                  <dt>{t("replyWindow")}</dt>
                  <dd>{formatTime12(alert.send_time)} – {formatTime12(alert.action_by)}</dd>
                </div>
              )}
              {alert?.confirmed_at && (
                <div>
                  <dt>{lang === "en" ? "Confirmed at" : "पुष्टि समय"}</dt>
                  <dd>{formatTime12(alert.confirmed_at)}</dd>
                </div>
              )}
              <div>
                <dt>{lang === "en" ? "If no reply" : "जवाब न आने पर"}</dt>
                <dd>{lang === "en"
                  ? "One reminder at 10:00 PM, then a call list for village helpers at midnight."
                  : "रात 10:00 बजे एक याद दिलाई जाती है, फिर 12:00 बजे कॉल सूची बनती है।"}</dd>
              </div>
            </dl>
          </div>
        </Disclosure>
      </div>
    </div>
  );
}
