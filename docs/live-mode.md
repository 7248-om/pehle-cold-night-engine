# Live mode (Track H)

Live mode is the real website: people sign in with their own email, admins and coordinators set up villages, weather zones, farmers and farms, and tonight's **real Open-Meteo forecast** runs the same frost engine as the demo. It opens at `/?app=live`. The scripted demo at `/` is unchanged.

**Status (18 Dec 2026): works on one machine.** It is not deployed to AWS yet (see *What is not done*).

## Run it on this machine

```bash
cd backend && .venv/bin/python local_demo.py bootstrap-admin you@example.org "Your Name"
```

```bash
scripts/demo.sh
```

Then open <http://localhost:5173/?app=live> (or press *Sign in with your account* on the demo login).

- `bootstrap-admin` works once, on an empty store. After that, invite people from **People**, or let farmers register.
- Data is kept in `backend/.live/store.json` (git-ignored, file mode 600). Delete the folder to start over.
- **Sign-in codes print in the API server's terminal** (`[pehle live] sign-in code for …`). To email them from this machine, put `GMAIL_USER` and a Google [app password](https://myaccount.google.com/apppasswords) as `GMAIL_APP_PASSWORD` in `.env` and restart. Alerts and invites are then emailed too. The hosted site uses Amazon SES (below).
- The server fetches every zone's forecast once an hour from 3 PM to 7 AM IST and re-checks its farms. Set `PEHLE_LIVE_REFRESH_MINUTES=0` to turn this off, or another number of minutes. Staff can also press **Fetch forecast** on the Tonight board.

## How farmers join

Two ways:

1. **Invited:** an admin or coordinator adds them under **People → Invite someone**.
2. **Self-registration:** on the sign-in page the farmer presses **New farmer? Register**, enters their name, email, village and language, and accepts the data notice. Then:
   - They enter the 6-digit code sent to that email. This proves the address is theirs; until then no account exists, and an unconfirmed registration is forgotten after an hour.
   - They see **Waiting for approval** and cannot open any farm data.
   - The request appears under **People → Registration requests** (and as a count on the Tonight board) for admins and for coordinators of that village. **Approve** or **Reject**; both go in the audit log. Rejected people cannot sign in.
   - Once approved, the farmer adds their own farm and fields under **My farm** (up to 3 farms) and gets tonight's check.

Registration gives the same answer for new and existing emails, never changes an existing account, and stops accepting new requests past 200 unconfirmed or 500 waiting (against bulk spam).

### What an invitation does

Pressing **Invite** under **People** creates an active account and emails the person, in their language: who added them, their role and village, and an **Open Pehle** button when `PEHLE_SITE_URL` is set. The email holds no code; signing in still needs the one-time code sent to their own address.

The admin sees whether the email went out. If it could not be sent (for example an address that Amazon SES may not send to yet), the account still exists and the same text can be copied and passed on by hand. **Send invitation to <name>** repeats it for anyone who has not signed in, at most once every 10 minutes after a delivered one. Each attempt is in the audit log as `user.invite`. Invitations are not alert emails, so the pause switch does not stop them.

## Demo sign-in without an account

The sign-in page offers **Try as a farmer** and **Try as an admin**, for judges and anyone without a verified email. `backend/live/guest.py` gives each visitor a private copy: two made-up farms (one with a practice frost alert, one waiting for a real forecast), and a registration to approve. **See as admin / See as farmer** changes sides inside the same copy.

- The copy runs the normal live code on a store that can only see its own `GUEST#<id>#` keys, so it cannot read or change a real person's data.
- It has no email sender, no phone messages and no plant photo AI.
- Everything expires after 24 hours (DynamoDB TTL). Demo photos are deleted after two days by a bucket rule for `live-photos/guest-` only.
- At most 1000 copies are open at once. Set `PEHLE_LIVE_GUESTS=off` on the function to remove it.

## Two languages everywhere

- **Website:** the हिन्दी / English switch is on every screen, including sign-in, the data notice and the waiting screen. The choice is kept on the device and saved to the person's account, so the next visit and their emails follow it. Server errors, reasons, crop names, dates and the audit log are translated in `frontend/src/live/hindi.js`. Names and notes that people typed stay as typed.
- **Emails:** every email has both languages, the person's own first and the other below it.
- **Messages:** stored in both languages and shown in whichever one is selected. Messages from before 20 Dec 2026 have only the language they were sent in.
- **Guards:** `frontend/tests/hindi.test.js` reads the server source and fails if a message people can meet has no Hindi. `live.spec.js` scans every farmer screen in both languages and the admin screens in Hindi.
- The Hindi wording is a draft and has not been checked by a fluent speaker.

## The live site has no demo

`scripts/aws-live.sh` builds with `VITE_HOME=live`, so every address on that site opens the real sign-in and the scripted Sita replay is left out of the build. `scripts/aws-direct.sh` and local runs do not set it: the submitted replay link and the README steps keep working. Practice weather keeps its labels, because a farmer must be able to tell it from a real warning.

## Crop photos

On **My farm**, a farmer can add photos of their crop (camera or gallery), optionally tied to one field and with a short note. Staff see them when they open the farm under **Farms**.

- The browser shrinks each photo to at most 1600 px on the long side and re-encodes it as JPEG, so uploads stay small on slow networks.
- The server accepts only JPEG of at most 2 MB and 4096 px a side, checks the file structure, and **removes every metadata block (EXIF, XMP, comments)** before saving. Phone photos often carry the GPS position of a home or field.
- Up to 30 photos per farm. Only the farm's farmer can add photos; the farmer, admins and the village's coordinators can view them; the farmer and staff can delete them. Adds and deletes are in the audit log.
- Stored in `backend/.live/photos/<farm>/` on this machine (git-ignored, file mode 600). `S3Photos` (private bucket, encrypted) is written for AWS but not deployed.
- Photos are records for people. Nothing analyses them automatically.

## Alert emails, reminders and the pause switch

- When tonight's check first finds frost risk on a farm, the farmer gets an **email** in their language, as well as the alert in the app. Locally the email is printed in the server terminal (`[pehle live] email to …`); on AWS it goes through SES.
- If the farmer has not opened the alert after **30 minutes**, one reminder email goes out. After **60 minutes** the farm is flagged **Needs a call** on the board, and the village's coordinators get one email each. Each step happens once per alert and is in the audit log. If the risk clears and then comes back, that is a new alert: unread again, with its own message, email and reminder. Real forecasts send at most 3 alert emails per farm and night; practice alerts and app messages have no limit.
- Reminders are checked with each hourly forecast refresh, so they can arrive up to an hour later than set.
- **Settings** (admin): pause every outgoing email with a reason shown on the board, turn alert emails off, and change the two timings. Alerts still show in the app while emails are paused, and the board still flags who has not read theirs.
- A failed email never stops the night's checks; it is recorded as `email.failed`.
- Every email has a plain-text part and a styled **HTML** part (`backend/live/email_html.py`): a header, the message, a practice banner when the weather is simulated, tonight's plan (for example "Cover the crop · Potato · finish by 1:00 AM") and an **Open Pehle** button when `PEHLE_SITE_URL` is set. Styles are inline and the layout is a 600 px table, so it works in Gmail and Outlook; farm, field and people's names are escaped. The sign-in code email has an HTML part too, in English and Hindi.
- Email is the only outgoing channel. WhatsApp and SMS are not built. The Hindi email wording has not been reviewed by a fluent speaker yet.

## Messages (farmer inbox)

Farmers have a **Messages** tab. Every frost alert, reminder and "all clear" for their farms appears there in their language, with the time, a *Practice* tag when the weather was simulated, and whether it was also emailed. Coordinators get their "farmer needs a call" messages in their own inbox (API only for now).

- Messages are saved even when alert emails are paused or turned off: the pause switch stops emails, not the app. The "all clear" is sent to the app only, never by email.
- **Tonight** shows "N new messages" with a button to open them.
- **I have read this** on a message marks tonight's alert as opened, so the board shows it as read and no reminder follows. Pressing it on the alert itself also marks the matching messages read.
- Each person sees only their own messages. They are included in **Download my data** and removed with **Delete my account**.

## Practice weather (training and demo videos)

On most nights the real forecast shows no frost, so nobody gets an alert. To train coordinators or record a demo video, an admin can press **Use practice cold night for <zone>** on the Tonight board.

- Only that zone's forecast is replaced, by a simulated cold night (it falls to about 1 °C by 5 AM). Accounts, registrations, farms, approvals, emails and the audit log stay real.
- The zone's farms are re-checked at once, so frost alerts and alert emails follow as on a real cold night.
- Everything is labelled: a yellow banner on the board, "practice weather" on each farm row and zone, "Practice weather: a simulated cold night for training. Not a real warning." on the farmer's screen, "Practice weather · simulated" on the farm drawing, and "[Practice]" / "[अभ्यास]" plus a line saying it is not a real warning in every email.
- **Use real weather for <zone>** switches back and re-checks at once; a practice alert is then cleared if the real forecast shows no frost. Both switches are in the audit log (`zone.weather`).
- Only admins can switch. Switch back after training or recording: farmers in that zone keep getting practice alerts until you do.

## Crop rules

**Crop rules** lists each crop stage's damage temperature, its source and whether it is still a placeholder. Admins can change the temperature, source and placeholder flag; each save needs a reason and becomes a new version (v1, v2, …) with who changed it and when. A value can only be marked as reviewed (not a placeholder) with an `https://` source link. The next check uses the new value. `crops.json` stays as version 0. Coordinators can see the rules and their history.

## Your data and deleting an account

- **My data → Download my report (PDF)**: a readable report in the person's language: their details, farms and fields, frost alerts and when they read them, plans and work done, morning checks and photo list. Staff get their details and latest actions instead. Each download is in the audit log.
- **Tonight board → Download report (PDF)** (staff): tonight's farms, unread alerts, people and villages. Emails are left out, and practice alerts are marked.
- The PDFs are made in the browser (`frontend/src/live/pdf.js`, no library). Pages are pictures, so Hindi always looks right; English text can also be searched and copied, Hindi text cannot. The full machine-readable copy stays available from `GET /v2/me/export`.
- **Delete my account** (type your email to confirm) removes the profile, the person's farms, their photos and nightly checks, and every session. Audit lines stay, with the person's and farm's ids replaced by `deleted-user` and `deleted-farm`. The email can register again as a new person.
- Admins can delete anyone from **People**, except the last active admin. A person waiting for approval can withdraw their registration from the waiting screen.

## Who can do what

| | Admin | Coordinator | Farmer |
|---|---|---|---|
| Villages and weather zones | Create, edit | See their own | See their own |
| People | Invite anyone, change role, disable, approve or reject registrations | Same for farmers in their villages | Register themselves |
| Farms and fields | Any farm | Farms in their villages | Add up to 3 own farms; edit their fields and resources |
| Crop photos | View, delete | View, delete in their villages | Add, view, delete on their own farm |
| Fetch forecast | Any zone | Zones in their villages | — |
| Tonight | Board for all farms | Board for their villages | Their own farms; mark the alert as read |
| Crop rules | Edit (new version) | View with history | — |
| Settings (pause, reminder timing) | Edit | — | — |
| Audit log | Yes | — | — |
| Own data | Download, delete account | Same | Same |
| Delete other people | Anyone except the last admin | — | — |

Everyone must accept the data notice (versioned, stored with a timestamp) before seeing farm data.

## How it works

- **Sign-in** (`backend/live/auth.py`): only invited emails receive a code; uninvited addresses get the same answer, so addresses cannot be probed. Codes are 6 digits, stored only as an HMAC, valid 10 minutes, 5 tries, 3 codes per 15 minutes. Sessions are random tokens stored as a SHA-256 hash, valid 12 hours, removed on sign-out, and refused at once for a disabled user.
- **Storage** (`backend/live/store.py`): `FileStore` locally, `DynamoStore` for the existing DynamoDB table (keys start with `LIVE#`, so they never touch replay runs). Every edit carries the revision it read; a stale edit gets **409** instead of overwriting someone else's change.
- **Forecast** (`backend/live/night.py`): Open-Meteo GFS and ICON for the zone's point, 9 PM–5 AM. If the provider fails, the last good forecast is kept and the board shows the failure.
- **Night scene**: the Tonight page draws the farm's own fields (up to 10) hour by hour from the same check. `tonight` returns each field's `hourly` planner temperatures before any protection; the drawing is an illustration.
- **Tonight's check**: the unchanged engine (`build_field_plan`) runs on the stored farm. Each farm gets at most one alert per night; it is updated if the forecast changes and marked *cleared* if the risk goes away. Farmers see it **in the app**.
- **API**: `/v2/public/villages`, `/v2/auth/{register,code,verify,sign-out}`, `/v2/me`, `/v2/me/consent`, `/v2/users`, `/v2/users/{id}/invite`, `/v2/villages`, `/v2/zones`, `/v2/zones/{id}/refresh`, `/v2/crops`, `/v2/farms`, `/v2/farms/{id}`, `/v2/farms/{id}/tonight`, `/v2/farms/{id}/photos` (GET list, POST raw JPEG with `?field_id=&caption=`), `/v2/farms/{id}/photos/{photo}` (GET image, DELETE), `/v2/farms/{id}/alert/opened`, `/v2/board`, `/v2/audit`, `/v2/settings` (GET, PUT), `/v2/crops/{crop}/{stage}` (PUT) and `/history`, `/v2/me/export`, `/v2/me/delete`, `/v2/messages` (GET), `/v2/messages/{id}/read` (PUT), `DELETE /v2/users/{id}`.
- **On AWS** (`backend/hosted_app.py`, `backend/lambdas/hosted.py`, `infra/live.yaml`): the same `/v2` API in the hosted Lambda with `DynamoStore`, `S3Photos` and `SesMailer`. The sign-in secret is read from SSM. EventBridge Scheduler invokes the Lambda hourly with `{"pehle_live": "refresh"}` (forecasts, then reminders); `{"pehle_live": "bootstrap-admin", …}` creates the first admin. Neither can come through API Gateway. Live routes keep working after the demo's expiry date. Tested with Moto only; not deployed. See [live-mode-deployment.md](live-mode-deployment.md).

## What is still a placeholder

Crop damage thresholds come from the cited sources in `crops.json`. **Field cooling by position, protection effectiveness and default per-acre costs are still the demo placeholders**, and every result says so. Crop value is the farmer's own estimate. None of this has been reviewed by an agronomist or tested with farmers.

## What is not done

| Item | Needs |
|---|---|
| Deploy live mode to AWS | The code and `infra/live.yaml` are ready and tested with Moto. Needs AWS access, the SSM secret and an SES sender: [live-mode-deployment.md](live-mode-deployment.md) |
| Email to real addresses | Amazon SES verified sender, and SES production access to email farmers outside the sandbox |
| WhatsApp or SMS alerts to farmers | Meta business verification and approved templates, or an SMS provider; farmer opt-in |
| Fluent review of the Hindi screens and emails | A fluent Hindi speaker |
| Agronomic review of placeholders | A KVK or agricultural university contact |

## Tests

- `backend/tests/test_live.py`: 43 tests (sign-in limits, sessions, roles, consent, validation, revisions, forecast outage, alerts, self-registration and approval, photo checks and location removal, alert emails, reminders, coordinator flags, pause, settings, crop rule versions, data export and account deletion, DynamoDB store with Moto).
- `backend/integration/test_hosted_live.py`: 6 tests of live mode through the hosted Lambda adapter with Moto (SES codes, DynamoDB, encrypted S3 photos, SSM secret, scheduler and bootstrap events, expiry). `test_template.py` checks `infra/live.yaml` (retained data, backups, scoped permissions, schedule).
- `frontend/e2e/live.spec.js`: browser tests (the farmer's message inbox; practice weather for a demo video; alert email, pause switch and crop rule versions; data download and account deletion; crop photo upload and delete, admin setup through the UI, farmer alert and read receipt, 360 px phone editing, wrong codes, role checks, self-registration through approval to tonight's alert, axe). The test server uses a throwaway store and a **synthetic** cold forecast, labelled *Test forecast* on screen; it never calls Open-Meteo or sends email (codes and notices go to a test file).
