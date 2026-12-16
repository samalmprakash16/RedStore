# RedStore India

RedStore India is a full-stack e-commerce demo with a responsive storefront, an Express API, and MongoDB persistence. Product photos and videos are saved on the server under `storage/media`; product, user, OTP, feedback, and account-deletion records are stored in MongoDB.

## Requirements

- Node.js 20.19 or newer
- MongoDB locally, or a MongoDB Atlas cluster

## Run locally

In PowerShell, from the project directory:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` before starting the server:

- Set `MONGODB_URI` to your local MongoDB URI or Atlas connection string.
- Set `JWT_SECRET` to a private random value at least 32 characters long.
- Keep `COOKIE_SECURE=false` for local HTTP. Set it to `true` when serving over HTTPS.
- Keep all credentials in `.env`; do not commit or share them.

For Atlas, create a database user and allow your development machine in the cluster's network access settings. Put the Atlas connection string in `MONGODB_URI`; URL-encode special characters in the database username or password.

Start the app:

```powershell
npm start
```

Open the address printed by the server (the example `.env` uses `http://localhost:5000`). If `PORT` is unset, the server uses port `3000`.

The first successful database connection seeds the starter catalog if the `products` collection is empty. Optional `DEVELOPER_EMAIL` and `DEVELOPER_PASSWORD` values create a developer account on first startup. `DEV_PASSKEY` configures the separate developer-unlock flow and must be at least 16 characters.

For automatic server reloads during development:

```powershell
npm run dev
```

Run the test suite:

```powershell
npm test
```

## Deploy to Vercel

The root `index.js` exports the Express app for Vercel. The configured build command copies the storefront HTML and images into `public/`, which Vercel serves as static assets. Set these environment variables in the Vercel project settings for each environment you deploy:

- `MONGODB_URI`: your MongoDB Atlas connection string
- `JWT_SECRET`: a private random value at least 32 characters long
- `COOKIE_SECURE=true`: sessions use secure cookies over Vercel HTTPS

Add the optional SMTP, Google, and developer variables described above if you need those features. Do not commit environment secrets. `PORT` is managed by Vercel.

If `JWT_SECRET` is missing, the storefront can still load, but authentication endpoints return `503` until the variable is configured and the deployment is redeployed.

Vendor media uploads are intentionally disabled on Vercel until persistent object storage is configured; serverless local files are not durable. They continue to work with local disk storage when running the app yourself.

## Optional integrations

### Email (OTP and feedback notifications)

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` in `.env`. For Gmail, use `smtp.gmail.com`, port `587`, `SMTP_SECURE=false`, and a Google App Password (not your regular Gmail password). Set `FEEDBACK_TO` to the support inbox. Never put SMTP credentials in frontend code or share them in chat.

Without SMTP configuration, OTP email delivery is unavailable. Feedback is still stored in MongoDB, but its email notification is marked as failed and the API response reports that status.

### Google sign-in

Set `GOOGLE_CLIENT_ID` to a Google OAuth web client ID. Configure the local and production origins in the Google OAuth client settings.

## API overview

All API routes use the `/api` prefix. Authenticated requests use an HTTP-only session cookie.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Check server and MongoDB availability |
| `GET` | `/api/products/search?q=&category=&page=&pageSize=` | Search and paginate catalog products |
| `GET` | `/api/products/:id` | Get a product |
| `POST` | `/api/products` | Add a product with media (developer/admin only; multipart fields `front`, `side`, `back`, optional `video`) |
| `PATCH` | `/api/products/:id` | Update price, M.R.P., or stock (developer/admin only) |
| `POST` | `/api/auth/register` | Register a customer |
| `POST` | `/api/auth/login` | Start password sign-in and request OTP verification |
| `POST` | `/api/auth/otp/send` | Send or resend the email OTP |
| `POST` | `/api/auth/otp/verify` | Verify OTP and complete sign-in |
| `POST` | `/api/auth/google` | Sign in with a verified Google credential |
| `GET` | `/api/auth/config` | Return the public Google client ID for the storefront |
| `GET` | `/api/auth/me` | Read the current signed-in user |
| `POST` | `/api/auth/logout` | Sign out |
| `DELETE` | `/api/auth/account` | Delete the signed-in account |
| `PATCH` | `/api/auth/preferences` | Save the signed-in user's light/dark preference |
| `POST` | `/api/auth/developer-unlock` | Unlock the configured developer account |
| `POST` | `/api/feedback` | Save feedback and attempt a support email notification |

The database uses `products`, `users`, `otpCodes`, `feedbacks`, and `accountdeletions` collections. Guest appearance choices and cart contents are kept in page memory; catalog data and authenticated sessions are handled by the server.

Product media currently lives on the server's local disk in `storage/media`. Back up this directory alongside the database. For multi-instance or production deployments, use durable object storage instead of local disk.