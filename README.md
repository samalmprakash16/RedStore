# RedStore India

RedStore is served by one Express application. Product records, catalog searches, product pricing, stock, user accounts, OTP state, feedback, account-deletion audit entries, and uploaded product media are managed by the backend; the browser does not persist catalog data or user preferences.

## Run locally

1. Install Node.js 20.19 or newer and use MongoDB Atlas or MongoDB Community Server.
2. Copy `.env.example` to `.env` and set `MONGODB_URI` to your database connection string.
3. Set `JWT_SECRET` to a new random value of at least 32 characters. Optionally set `DEVELOPER_EMAIL` and `DEVELOPER_PASSWORD` to bootstrap the first developer account.
4. Run `npm install`, then `npm start`.
5. Open `http://localhost:5000`.

The first successful database connection inserts the starter catalog from `server/seed-products.json`. Public registration always creates a customer; configuring an existing account's email as `DEVELOPER_EMAIL` grants it developer access, or a user's database role can be changed directly.

## Account verification and Google sign-in

New password accounts are saved as unverified. After registering, sign in with the same email and password; RedStore sends a 6-digit email code, valid for 10 minutes. Codes are hashed in MongoDB, expire automatically in application logic, allow at most five guesses, and are limited to five sends per 15-minute window with a 60-second resend delay. A successful code marks the account verified and creates a database-backed session. Sign-outs update the user record and session history; account deletion requires an active sign-in, deletes the user, and records a pseudonymized deletion audit entry.

Configure SMTP in `.env` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`) to deliver verification emails and feedback notifications. Feedback is saved in MongoDB even if email delivery fails; the API records the notification status and reports that failure to the visitor. The notification recipient defaults to `samalmprakash16@gmail.com` and can be changed with `FEEDBACK_TO`. OTP sending reports a configuration error until valid SMTP settings are provided.

For Google sign-in, create an OAuth 2.0 **Web application** client in Google Cloud, add `http://localhost:5000` to its authorized JavaScript origins (and your production origin when deployed), and set its client ID as `GOOGLE_CLIENT_ID`. Only the client ID is exposed to the browser; do not put a Google client secret in frontend code. Google sign-in stays unavailable until this value is configured.

The navbar settings panel provides light/dark appearance, terms, and help/feedback. The selected mode is applied immediately; signed-in users also save it to MongoDB, while guest preferences remain in memory for the current page only. OTP challenge state is stored in the `otpCodes` collection; feedback submissions and notification status are stored in `feedbacks`. Account removals leave a deletion audit entry containing a keyed email hash rather than the original email address.

Set `DEV_PASSKEY` to a private random passkey of at least 16 characters for the in-page developer unlock. The passkey is checked by the server, not embedded in the frontend.

Product photos and optional videos are written under `storage/media/` and served from `/media/`. Back up this directory with MongoDB. For a multi-instance deployment, replace the local disk upload adapter with a private object-storage bucket and configure its public-read/CDN URLs.

## API

- `GET /api/products/search?q=&category=&storeCategory=&page=&pageSize=` returns ranked, honest database-backed pagination.
- `GET /api/products/:id` returns the current product, including media and inventory.
- `POST /api/products` accepts multipart vendor intake and is restricted to developer/admin sessions.
- `PATCH /api/products/:id` updates INR price, M.R.P., and/or stock for developer/admin sessions.
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/otp/send`, and `POST /api/auth/otp/verify` manage password registration and email-verified sign-in.
- `POST /api/auth/google` verifies a Google identity token; `POST /api/auth/logout` persists sign-out; `DELETE /api/auth/account` permanently deletes the signed-in account; `GET /api/auth/me` reads the active database-backed session.
- `PATCH /api/auth/preferences` saves the signed-in user's appearance preference.
- `POST /api/feedback` validates, stores, and emails a support/feedback message.
- `GET /api/auth/config` returns the public Google client ID needed by the browser sign-in button.
- `POST /api/auth/developer-unlock` checks the server-side `DEV_PASSKEY` and issues a developer session.
- `GET /api/health` reports whether MongoDB is connected.

Run the focused search and analyzer tests with `npm test`.
