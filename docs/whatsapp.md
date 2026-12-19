# Frost alert on a real phone

The local app can send a frost alert to one real phone that you own. It is off by default. The hosted website cannot send messages.

- **Farmer demo:** a new night finds the frost risk and sends Sita's practice alert.
- **Live mode:** a farm's frost alert is sent when it starts, or when the risk comes back after clearing. The admin's pause switch stops it.

## Quickest way: this Mac's Messages app

1. Sign in to Messages on this Mac.
2. In `.env`, set `PEHLE_WHATSAPP=imessage` and `WHATSAPP_TO` to the phone, with its country code. No other settings are needed. If the phone does not use iMessage, set `sms` instead; that needs an iPhone with **Text Message Forwarding** to this Mac, and normal SMS charges apply.
3. Run `backend/.venv/bin/python backend/whatsapp.py`. If the Mac asks to control Messages, allow it.

The message comes from your own Apple account or number, in our own words. Messages does not report back, so check the chat on this Mac: a red **Not Delivered** means it failed. A phone on the same Apple account as this Mac gets the message as one you sent yourself, usually without an alert.

## WhatsApp through Twilio

1. From the phone that should get alerts, send the join message shown in the Twilio Console's WhatsApp trial page (for example `join twilio-trial`) to the Twilio number. Wait for the reply.
2. In `.env`, set `PEHLE_WHATSAPP=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` (the Twilio number) and `WHATSAPP_TO` (the phone).
3. Run `backend/.venv/bin/python backend/whatsapp.py`. It sends one test alert and says whether it was delivered.

On a free trial the phone must be verified in the Twilio Console, and [Twilio's trial rules](https://www.twilio.com/docs/usage/trials/try-out-whatsapp) allow only its ready-made messages, so our own wording needs an upgraded account. On a trial, copy the `ContentSid` (`HX...`) of a ready-made message from the Console's **Try out WhatsApp** page into `TWILIO_CONTENT_SID`. That message does not mention frost; it only tells the farmer to look. We have not yet had a frost alert delivered this way.

Alerts reach the phone only within 24 hours of its last message to the Twilio number, so send the join message again shortly before a demo. If the screen or terminal says `join`, that is the fix.

## WhatsApp through Meta

This uses a free test number from [Meta's WhatsApp Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started), with `PEHLE_WHATSAPP=on`.

## How the message is made

WhatsApp only lets a business message someone first with a template Meta has approved. Pehle has its own Hindi template, `pehle_frost_alert`. Each alert fills in the crops at risk and the time to decide by, in the same words the app shows.

Until Meta approves the template, the same words go as plain text. Plain text reaches the phone only within 24 hours of its last message to the test number.

## Set it up once

1. Register at [Meta for Developers](https://developers.facebook.com/async/registration/) with your Facebook account.
2. In the [App Dashboard](https://developers.facebook.com/apps), choose **Create App**, then **Connect with customers through WhatsApp**. Create a business portfolio if it asks.
3. Click **Start using the API** to open **API Setup**. Connect or create a WhatsApp account.
4. Under **To**, add your phone and enter the code WhatsApp sends you.
5. Click **Generate access token**, then **Send message**. Reply to that message from your phone.
6. Copy `.env.example` to `.env`. Git ignores this file. Fill in:

| Name | Value |
| --- | --- |
| `PEHLE_WHATSAPP` | `on` |
| `WHATSAPP_TOKEN` | The access token |
| `WHATSAPP_PHONE_ID` | Phone number ID. This is an ID, not the phone number |
| `WHATSAPP_ACCOUNT_ID` | WhatsApp Business account ID |
| `WHATSAPP_TO` | Your phone with its country code, such as `+91` and then the number |

Never paste the token into chat, a screenshot or a commit.

7. Send the template to Meta for review. Run the same command later to see its status. Review can take up to 24 hours.

```sh
backend/.venv/bin/python backend/whatsapp.py template
```

The first token expires quickly. For one that lasts, follow [Step 5 of Meta's guide](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started) to create a system user token.

## Try it

```sh
backend/.venv/bin/python backend/whatsapp.py
```

This sends one test alert. Then start the demo with `./scripts/demo.sh` and sign in as Sita. Signing in starts the night, the 9 PM check finds the frost risk and the alert is sent. **Reset demo** starts a new night and sends a new message.

## Rules it follows

- One message per night. Moving the clock, reloading or opening the alert never sends another.
- Only `WHATSAPP_TO` gets a message. The farmers are fictional and have no numbers.
- The message says it is practice and uses simulated data.
- At most 20 messages each time the server starts.
- With Twilio the screen says the message reached the phone only after Twilio confirms it. With Meta it only says accepted, because Meta reports delivery only to a public web address and this demo has none.
- The browser tests refuse to run while this is on.

The 10 PM reminder stays in the app. WhatsApp replies do not mark the alert as opened.

## If it does not arrive

| Screen or terminal says | Do this |
| --- | --- |
| Accepted as plain text, but nothing arrives | Message the test number from the phone, then try again. This stops mattering once the template is approved. |
| `keys` | The token expired or is wrong. Generate a new one, update `.env` and restart the demo. |
| `setup` | Check the two ID numbers in `.env`. |
| `not_allowed` | Add the phone under **To** on the API Setup page. |
| `limit` | Restart the demo. |
| `other` | Check the internet, then look up the code in [Meta's error list](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes). |

A real service needs a verified business, its own WhatsApp number and each farmer's consent.
