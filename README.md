# MarketMadeEasyAbj

React and Vite application backed by Firebase Authentication and Cloud Firestore.

## Local development

Requires Node.js 24+.

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Fill the `VITE_FIREBASE_*` entries in `.env`, then open `http://localhost:3000`.

## Firebase

- Email/password accounts are managed by Firebase Authentication.
- Application data and realtime subscriptions use Cloud Firestore.
- Security rules live in `firestore.rules` and must be deployed before using the app.
- The bootstrap admin must verify the configured email address. Additional admins are stored in `adminGrants` by UID.

Deploy rules and indexes with an authorized Firebase account:

```powershell
npx firebase-tools deploy --only firestore:rules,firestore:indexes
```

## Commands

- `npm run dev` — start the website locally.
- `npm run lint` — type-check the application.
- `npm run build` — create a production build.
- `npm run preview` — preview the production build.

## Payments

Payment initialization remains disabled until a provider is selected. Provider secrets and webhook verification must run in a trusted server function and must never be stored in `VITE_*` variables or browser code.

## Current video limitation

Live market cameras use LiveKit Cloud. The frontend never receives the LiveKit API secret: the Vercel function at `api/livekit-token.ts` verifies the Firebase ID token, checks that the Firestore camera session exists and is live, and mints a short-lived room token.

Configure these Vercel environment variables:

- `LIVEKIT_URL` — the LiveKit Cloud WebSocket URL (`wss://...livekit.cloud`)
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `FIREBASE_SERVICE_ACCOUNT_JSON` — the Firebase service-account JSON used by the token function
- `ALLOWED_ORIGIN` — the deployed site origin, if the function is called cross-origin

Leave `VITE_API_URL` empty when the function is deployed with this project. Vercel automatically exposes the endpoint at `/api/livekit-token`.

The current app still creates camera sessions from the Admin Console, so the authorized admin is the current camera publisher. A future shopper role can use the same endpoint by replacing the existing admin check with a UID-based staff/order assignment check.

## Email notifications

Order and live video request emails are sent by Vercel API functions through Brevo. Configure these server-only variables in Vercel (and in `.env` for local API testing):

- `BREVO_API_KEY` — Brevo API key.
- `ORDER_EMAIL_FROM` — verified sender email address in Brevo.
- `ADMIN_NOTIFY_EMAILS` — comma-separated admin recipient addresses.
- `FIREBASE_SERVICE_ACCOUNT_JSON` — Firebase Admin service-account JSON.
- `ALLOWED_ORIGIN` — deployed site origin; used for CORS and the Admin Console link.

The browser sends only an order ID or video request ID. The API verifies Firebase Authentication, reads the relevant Firestore document, and stores delivery/deduplication state in server-only notification collections. Failed notifications do not roll back Firestore writes; an authorized repeat request retries a failed notification.
