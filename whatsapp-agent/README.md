# WhatsApp AI Agent

Answers WhatsApp messages with AI, and gives you a dashboard to read every conversation and take over when you want.

```
Customer writes on WhatsApp
  -> Meta calls POST /api/webhook
  -> message is saved in Supabase, Meta gets its 200
  -> AI reply is generated (OpenRouter), sent through Meta, and saved
  -> dashboard updates live
```

Built with Next.js 16, Supabase, OpenRouter and Tailwind CSS.

## Setup

### 1. Install

```bash
npm install
cp .env.example .env.local
```

Each step below gives you values for `.env.local`.

### 2. Supabase

1. Create a new project at https://supabase.com.
2. Open **SQL Editor**, paste all of `supabase-schema.sql`, and run it.
3. From **Project Settings > API Keys** copy the project URL, the anon (publishable) key and the service role (secret) key.

### 3. Create your login

1. In Supabase, open **Authentication > Users > Add user**, enter your email and a password, and tick **Auto confirm user**.
2. In **SQL Editor**, allow that user into the dashboard (use your email):

```sql
insert into operators (user_id)
select id from auth.users where email = 'you@example.com';
```

Repeat for each teammate. A login that is not in `operators` sees nothing.

### 4. OpenRouter

Create a key at https://openrouter.ai/keys. Set `AI_MODEL` to any model id from https://openrouter.ai/models.

`AI_MODEL` can list several models separated by commas. The app tries them in order: it moves on when one is busy or has not answered in 20 seconds, for up to 50 seconds in all. Every try may count towards the free daily requests. Free models (ids ending in `:free`) cost nothing, but OpenRouter allows 50 free requests a day until you have bought $10 of credit once (then 1,000 a day), they are slower, their Marathi and Hindi are weaker, and their providers may use the messages for training. For better answers use a paid model such as `anthropic/claude-haiku-5.5`.

### 5. Meta

1. At https://developers.facebook.com create a **Business** app and add **WhatsApp**.
2. **WhatsApp > API Setup**: copy the **Phone number ID**. With Meta's test number, also add your own phone under **To**.
3. **App settings > Basic**: copy the **App secret** into `META_APP_SECRET`.
4. The token on the API Setup page expires in 24 hours. For a permanent one, go to https://business.facebook.com/settings/system-users, add a system user, give it full control of the app and the WhatsApp account, and generate a token with `whatsapp_business_messaging` and `whatsapp_business_management`.
5. Make up a long random `WHATSAPP_VERIFY_TOKEN`.

### 6. Tell the AI about your business

Edit `src/lib/system-prompt.ts`. Until you fill in the business information, the AI will say it has to check with the team.

### 7. Run it

```bash
npm run dev
```

Open http://localhost:3000 and sign in. For Meta to reach your computer, expose it with [ngrok](https://ngrok.com/download): `ngrok http 3000`.

### 8. Connect the webhook

In **WhatsApp > Configuration > Webhook**:

1. Callback URL: `https://YOUR-URL/api/webhook`
2. Verify token: the same value as `WHATSAPP_VERIFY_TOKEN`
3. Verify and save, then subscribe to **messages**.

Send your WhatsApp number a message to test it.

### 9. Deploy

Import the project in https://vercel.com, add every variable from `.env.local`, and deploy. Then change the callback URL in Meta to the Vercel address.

### 10. Optional: use a number that is already in the WhatsApp Business app

Meta calls this coexistence: the phone app and the bot share one number. Meta only allows it through a partner, so the app can use [YCloud](https://www.ycloud.com) instead of Meta directly.

1. In YCloud, open **WhatsApp accounts > Create Channel > WhatsApp Business APP Coexistence** and scan the QR code with the phone. You do not need to share your chat history. Meta also asks for business verification.
2. In **Developers > Webhook**, add `https://YOUR-URL/api/webhook/ycloud` with the events `whatsapp.inbound_message.received`, `whatsapp.smb.message.echoes` and `whatsapp.message.updated`. Copy the secret.
3. Set `YCLOUD_API_KEY`, `YCLOUD_WEBHOOK_SECRET` and `YCLOUD_PHONE_NUMBER`, and deploy again. From then on messages sent straight by Meta are ignored.
4. In the phone app, turn off the Greeting and Away messages. The app may report them as messages from you, which would silence the bot in every new chat.

When you write to someone from the phone, the bot stays out of that chat (Human mode) until you switch it back in the dashboard. Numbers in `AI_IGNORE_NUMBERS` are never answered or stored. YCloud can read the messages that pass through it.

## API

| Method | Route | What it does |
|---|---|---|
| GET | `/api/webhook` | Meta's verification |
| POST | `/api/webhook` | Receives messages (checked by signature) |
| POST | `/api/webhook/ycloud` | Receives messages through YCloud (checked by signature) |
| GET | `/api/conversations` | Conversations with last message and unread count |
| PATCH | `/api/conversations/[id]` | `{ "mode": "agent" \| "human" }`, `{ "read": true }` |
| GET | `/api/conversations/[id]/messages` | Latest 100 messages; `?before=<created_at>` for older |
| POST | `/api/conversations/[id]/send` | `{ "text": "..." }` sends a message yourself |

All routes except the webhooks need a signed-in operator.

## Good to know

- WhatsApp only allows normal replies within 24 hours of the customer's last message. After that Meta requires an approved template, which this app does not send.
- Photos, voice notes and files show up as `[image]`, `[audio]` and so on. The AI cannot open them.
- Common questions (greeting, rates, how to book, worker registration, the app, fees, contact, districts) get a ready answer from `src/lib/quick-answers.ts` and use no AI request. This only happens when every word of the message is in its word lists; anything else goes to the AI. When facts in `src/lib/system-prompt.ts` change, change them there too (rates are read from the prompt).
- A greeting in no clear language ("Hi") first gets three language buttons. After that, or for a greeting in a known language or the word "menu", comes a list of 9 options. WhatsApp counts each of these as one message. Each option is answered in full with one message and no AI request. "Talk to the team" also switches the chat to Human mode. "Thanks" and "ok" get an emoji reaction, which WhatsApp does not count. The options are in `OPTIONS` in `src/lib/quick-answers.ts`.
- If the AI cannot answer (model busy, free requests used up for the day, or WhatsApp refused the reply), the customer gets no reply, and the chat switches to Human mode so it shows as unread in the dashboard. The error is in the server log.
- AI replies are limited, so the AI never loops with another bot or runs up costs. A chat that gets 10 AI replies in 10 minutes, or any chat once 1,000 AI replies were sent this month, switches to Human mode and shows as unread. The month is counted in both UTC and Indian time, and the limit holds until both have restarted. Change these numbers with `AI_MAX_REPLIES_PER_CHAT`, `AI_CHAT_WINDOW_MINUTES` and `AI_MAX_REPLIES_PER_MONTH`. Replies you send from the dashboard are never limited. When a new month starts, switch the chats back to AI yourself.

## Troubleshooting

| Problem | Check |
|---|---|
| Webhook verification fails | `WHATSAPP_VERIFY_TOKEN` matches Meta; restart after editing `.env.local` |
| Webhook returns 401 | `META_APP_SECRET` is the secret of this same app |
| Message shows up, no AI reply | Conversation is in AI mode; `OPENROUTER_API_KEY`, `AI_MODEL` and OpenRouter credit; server log |
| A chat switched to Human by itself | An AI reply limit was reached ("AI reply limit reached" in the server log); see Good to know |
| Webhook `/api/webhook/ycloud` returns 401 | `YCLOUD_API_KEY` is set and `YCLOUD_WEBHOOK_SECRET` is the secret of this endpoint |
| "Ignored message for another phone number id" in the log | `WHATSAPP_PHONE_NUMBER_ID` (it is not the phone number itself) |
| "This account has no access yet" | Step 3, part 2 |
| Sending fails | The token has not expired, and the customer wrote in the last 24 hours |
