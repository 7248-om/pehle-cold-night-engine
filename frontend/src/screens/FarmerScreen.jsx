import React from "react";
import FarmerPhone from "../FarmerPhone.jsx";
import FarmerPicker from "./FarmerPicker.jsx";
import { Button, EmptyState, Section, Skeleton, StatusChip } from "../ui/index.jsx";
import { FARMER_PROFILES } from "../replayConfig.js";
import { formatIst } from "../format.js";

const STAGE = {
  PENDING: ["open", "Sent · waiting for Done"],
  SENT: ["open", "Sent · waiting for Done"],
  REMINDED: ["attention", "Reminded once"],
  FLAGGED: ["attention", "Flagged for a call"],
  CONFIRMED: ["done", "Confirmed"],
  CLEARED: ["cleared", "Cleared by the forecast"],
};

export default function FarmerScreen({
  alert, forecast, dashboard, farmerId, onFarmer, practice, loading, busy, error, onDone,
  offline, setOffline, tapQueue, onSync,
}) {
  const profile = FARMER_PROFILES.find(f => f.farmerId === farmerId);
  const farmerDecision = forecast?.decisions?.find(d => d.audience === "farmer");
  const queuedHere = alert ? tapQueue.filter(t => t.alertId === alert.alert_id).length : 0;
  const queuedElsewhere = tapQueue.length > 0 && !forecast?.read_only &&
    !tapQueue.some(t => t.alertId === alert?.alert_id && alert.status !== "CLEARED");
  const [chipState, chipLabel] = STAGE[alert?.status] ?? ["waiting", "No alert"];

  let phone;
  if (loading && !alert) phone = <Skeleton blocks={2} />;
  else if (alert?.status === "CLEARED") {
    phone = <EmptyState icon="check" title="Alert cleared"><p>The updated forecast cleared this alert. Follow-up has stopped.</p></EmptyState>;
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
      <EmptyState title={`No alert sent · ${profile?.label}`}>
        <p lang="hi">अभी कोई चेतावनी नहीं है।</p>
        <p>{farmerDecision?.first_crossing
          ? "The crop rule crossed, but its review window closed before the replay created an alert."
          : "The crop rule has not opened an action window."} No confirmation or follow-up is needed.</p>
      </EmptyState>
    );
  } else {
    phone = <EmptyState title="Unavailable for this replay time"><p>Move the clock to 21:15 or later to see the farmer’s phone.</p></EmptyState>;
  }

  return (
    <>
      <div className="screen-head">
        <div>
          <h2>Farmer phone</h2>
          <p>What the farmer sees, in Hindi first. Done records that they reviewed the advice, not that the crop is safe.</p>
        </div>
        <FarmerPicker value={farmerId} onChange={onFarmer} disabled={busy} />
      </div>

      {queuedElsewhere && (
        <div className="notice" data-tone="warn" role="status">
          <span>{tapQueue.length} Done {tapQueue.length === 1 ? "tap is" : "taps are"} queued on a phone that was offline.</span>
          <Button disabled={busy || loading} onClick={onSync}>Sync queued confirmations ({tapQueue.length})</Button>
        </div>
      )}

      <div className="farmer-layout">
        <div>{phone}</div>
        <Section title="As the coordinator sees it" className="meaning" level={3}
          actions={alert && <StatusChip state={chipState}>{chipLabel}</StatusChip>}>
          <dl>
            <div>
              <dt>Who</dt>
              <dd>{profile?.label}{alert ? ` · alert ${alert.alert_id}` : ""}</dd>
            </div>
            {alert && (
              <div>
                <dt>Review window</dt>
                <dd>{formatIst(alert.send_time)} → {formatIst(alert.action_by)}</dd>
              </div>
            )}
            {alert?.confirmed_at && (
              <div>
                <dt>Confirmed</dt>
                <dd>{formatIst(alert.confirmed_at)}</dd>
              </div>
            )}
            <div>
              <dt>What the message says</dt>
              <dd>The crop advice for tonight in Hindi, with a Listen button. The farmer taps Done once they have read or heard it.</dd>
            </div>
            <div>
              <dt>Ways to reply</dt>
              <dd>Tap Done in the app, or press 1 on the keypad call for phones without apps. Both are simulated; no call or SMS leaves this computer.</dd>
            </div>
            <div>
              <dt>If there is no reply</dt>
              <dd>One reminder at 22:00, then the coordinator is asked to call at midnight.</dd>
            </div>
          </dl>
        </Section>
      </div>
    </>
  );
}
