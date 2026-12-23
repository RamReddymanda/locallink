# Local Link

A parent needs a maths tutor for one hour. Which nearby tutor can cover the full hour, what will it cost, and has the tutor agreed? Local Link shows the price and available time together, then keeps a request pending until the professional accepts. Professionals can offer several independently reviewed skills on one calendar.

[Try customer search](https://locallink-demo-k2ku.onrender.com/customer/search) · [Open the workspace](https://locallink-demo-k2ku.onrender.com/workspace/) · [Watch the demo](docs/locallink-demo.mp4) · [Review the submission](docs/submission.md) · [Codex evidence](docs/codex-evidence.md)

Use fictional details in the public demo. Sign-in is required for booking. See [demo access](#public-demo) and the [product rules](docs/requirements.md). Local Link is free. Customers pay professionals outside the app.

## Architecture

![Customer and workspace sites share one booking service and database](docs/current-system.svg)

Manual search, Auto-match and chat share [matching](locallink/matching.py) and [booking rules](locallink/bookings.py). Each site has its own session. Only the assigned professional can see the customer's visit address during a confirmed job. Completion unlocks reviews independently of the payment record.

## Stack

- **Website:** Two independently built React and Vite sites, with shared UI and an Axios API client. Customer discovery lives at `/customer/`. Professional onboarding and admin review live at `/workspace/`. React state owns forms and URL parameters own filters. These workflows do not require Redux.
- **Backend:** Python 3.13, FastAPI, and Uvicorn. Keep matching and booking logic in backend services shared by manual search, Auto-match, and the AI assistant.
- **Database:** PostgreSQL 17 with SQLAlchemy, psycopg, and Alembic. Foreign keys and transactions fit the relationships between users, listings, bookings, and payments. The [booking migration](migrations/versions/0004_bookings.py) uses a PostgreSQL exclusion constraint to prevent overlapping reservations across skills while allowing adjacent appointments (BKG-05, AC-07).
- **Development:** Docker Compose for a local database, pytest for smoke and integration tests, and Ruff for linting and formatting.

## Start locally

From the repo root in PowerShell, with Python 3.13, pip 25.1 or later, and Docker with Compose available:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e . --group dev
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait db
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m locallink.manage seed
npm.cmd ci
npm.cmd run build
.\.venv\Scripts\python.exe -m uvicorn locallink.main:app --reload
```

Create `.env` on first setup and keep any existing local settings on subsequent runs. If you already have PostgreSQL 17, you can use a dedicated empty database instead of running Compose. Set `DATABASE_URL` in `.env` to its SQLAlchemy `postgresql+psycopg://` connection URL and ensure the migration role can enable `btree_gist`. The sample credentials are for local development.

- [Customer site](http://127.0.0.1:8000/customer/)
- [Professional and admin site](http://127.0.0.1:8000/workspace/)
- [Interactive API docs](http://127.0.0.1:8000/docs)
- [Liveness](http://127.0.0.1:8000/health/live) and [database readiness](http://127.0.0.1:8000/health/ready)

Install Node.js 22.12+ or 24 before the frontend commands. The seed command can be repeated. It adds Technical, Education and Labour and starter services, with electrical repairs under Technical and plumbing under Labour. These assignments can be extended through the admin catalog.

### Email verification and profiles

Configure email delivery **before** running migration `0007_email_verification` on a shared database. It revokes existing non-admin sessions. Self-registered users must prove mailbox access on their next password login. Accounts with inaccessible or fictional email addresses cannot complete that step. Operator-created admins and seeded demo identities use passwords and show their provisioned status separately. Run the existing demo seed commands again after migration for previously seeded identities.

1. [Verify your Gmail address as a Brevo sender](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email). Set `BREVO_SENDER_EMAIL` to that address and `BREVO_API_KEY` to your API key in the ignored backend `.env` or Render's service environment. Local Link uses Brevo's HTTPS API on Render Free. Brevo can rewrite the From address for free email domains. Missing settings or failed delivery block verification.
2. Run `python -m alembic upgrade head`, rebuild both sites with `npm.cmd run build` and restart the API. Keep `SECURE_COOKIES=true` on HTTPS. Configure the server to trust forwarded client addresses only from your own proxy so IP limits work correctly.
3. Register with a mailbox you control. Enter the latest eight-digit code in the same form within ten minutes. Check **My profile**, sign out, and sign in again. The profile displays your name, email status and roles for the current site. It is read-only.

Registration and first-time legacy login return HTTP 202 with a challenge. Resubmit the original fields with that challenge and the emailed code. No signup account or session is created before verification. The API limits each email to 12 login submissions per five minutes, three sends and six code submissions per ten minutes across both sites. IP limits are ten times those counts. The test suite uses a simulated mailbox.

Register through the site for your role. You can use the same account credentials in the other site and choose to enroll in its role. Each site requires its own sign-in and sign-out. One browser can hold both sessions at once, with the same account or different accounts. Existing shared sessions require a fresh sign-in after the update.

Provision an admin through the trusted local terminal. The password is requested interactively and stored as a salted scrypt hash.

```powershell
.\.venv\Scripts\python.exe -m locallink.manage admin
```

Public registration accepts Customer and Professional only. Admins can add catalog entries, resolve custom service names and review each listing. Professionals can correct and resubmit listings and attach PDF, PNG or JPEG proofs up to 2 MB. Certificates remain restricted to the owner and admins. A portfolio photo becomes public only when its owner requests display and the listing is approved. Edits or new proofs return a listing to pending review. File downloads use server authorization.

### Portfolio photo storage

Approved portfolio photos appear on discovery cards and appointment results. For Cloudflare R2, create a private **Standard** bucket, generate an Object Read & Write token restricted to that bucket, and set `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in the server environment. On Render, set the values in the web service's **Environment** tab. Apply migrations before starting the server.

Run `python -m locallink.manage verify-portfolio` from the configured environment to upload a temporary PNG, compare the downloaded bytes and delete that object. The command exits with an error if settings are missing, the transfer fails or cleanup fails. If upload reports `AccessDenied`, check that the [R2 token](https://developers.cloudflare.com/r2/api/tokens/) has **Object Read & Write** for the configured bucket. A successful list operation alone does not verify uploads. Restart the application after changing settings. Local settings do not change Render.

Only new photos marked for public display go to R2. The application checks listing approval and consent before serving a photo. Private uploads and old photo bytes stay in PostgreSQL. A deployment without R2 settings stores new photos in PostgreSQL. Keep the R2 settings in place once photos are stored there. [Cloudflare R2 setup](https://developers.cloudflare.com/r2/get-started/s3/).

For frontend hot reload, run the API and the two commands below in separate terminals. Their API proxy targets port 8000.

```powershell
npm.cmd run dev:customer
npm.cmd run dev:workspace
```

Check frontend formatting with `npm.cmd exec prettier -- --check frontend package.json`.

The development URLs are `http://127.0.0.1:5173/customer/` and `http://127.0.0.1:5174/workspace/`. Production builds are served by FastAPI at one origin. Set `SECURE_COOKIES=true` when serving behind HTTPS. Keep API requests on that origin and do not enable permissive credentialed CORS. The API client supplies CSRF tokens on writes, preserves validation errors, and never automatically retries submissions.

Manual search, Auto-match and chat share visit settings. Choose a date and start time in IST or select **As soon as possible**, then set the duration in minutes. Manual search also supports custom estimates. Review the proposed time before sending. Custom estimates and changed amounts require customer approval.

### Direct payment confirmation

Apply migration `0009_direct_payments` using the setup command above and rebuild both sites. Open a completed booking with an approved positive final amount. The customer selects **I have paid** after paying the professional outside Local Link. The assigned professional checks the money arrived and selects **Confirm receipt**. Both actions require a second click showing the amount. A pending report stays pending until receipt is confirmed. Local Link records one full payment per booking and does not move money, verify transfers or collect fees.

### Nearby searches and visit addresses

Apply migration `0008_visit_location` with the upgrade command above and rebuild both sites together. Existing bookings may lack an address. New submissions require `visit_address` (8 non-space characters minimum, 300 characters maximum). On the professional skill form, select covered localities before choosing a work base. Refresh the fictional matching roster to populate missing demo bases from each profile's first covered locality.

On HTTPS or localhost, choose **Use my current location** in Search, appointment setup or booking chat. Check the suggested locality and correct it when necessary. The browser compares a fresh reading to the six approximate Warangal reference points in [locations.py](locallink/locations.py). Manual selection remains available if permission is denied, reported accuracy is worse than 1 km or no mapped locality is within about 4 km. These are suggestion thresholds. The selected locality determines service coverage. Distance estimates compare locality centres and do not measure travel time. New or renamed localities need a matching reference point for nearby ranking.

For the [40-person matching demo](docs/matching-demo.md), use a dedicated migrated local database and run these commands from the repository root in the project environment.

```powershell
python -m locallink.manage seed-booking-demo
python -m locallink.manage seed-matching-demo
python -m scripts.seed_matching_bookings
```

The matching script fills the next 30 days from tomorrow in India, including split and weekend shifts. It prints the next Saturday and Sunday, adds five dated booking examples each weekend and keeps one completed lesson. It preserves existing closures and skips occupied slots. Keep both login files under `.local/` private and retain them for reruns.

For automatic refresh on a dedicated local demo database, run `python -m locallink.manage matching-worker` alongside the server after catalog setup. It runs immediately and at midnight IST, retrying failures after 15 minutes. The demo Docker startup launches it automatically. Sleeping instances catch up on restart. Check logs for the Saturday date and any unavailable fixtures. Hosted matching passwords are derived separately per identity from the persistent offer key. No login files are written on the host. Changing that key requires a planned fixture credential migration. Identity mismatches roll back the matching refresh. Never run demo startup against a production database.

To add fictional localities for a demo and process unanswered requests locally, run the following commands. Run the worker in its own terminal alongside Uvicorn.

```powershell
.\.venv\Scripts\python.exe -m locallink.manage seed-booking-demo
.\.venv\Scripts\python.exe -m locallink.manage booking-worker
```

A deployment scheduler can run `python -m locallink.manage expire-bookings` once per minute. The API also checks expiry when handling requests. Set `BOOKING_TIMEOUT_HOURS` to change the default of 24 hours for future requests. Set the same persistent random `OFFER_SIGNING_KEY` on all API workers. A single local process can use its generated key.

## Public demo

The [Render Blueprint](render.yaml) provisions a free HTTPS web service and a separate PostgreSQL 17 database in Singapore. The database expires after 30 days. The web service sleeps when idle and can take about a minute to wake. Booking expiry runs once a minute while the app is awake and catches up on wake.

1. In the [Render Dashboard](https://dashboard.render.com/), select **New → Blueprint**, connect the repository, and select the branch containing the Dockerfile and Blueprint.
2. Render generates values for missing `DEMO_CUSTOMER_PASSWORD`, `DEMO_PROFESSIONAL_PASSWORD` and `DEMO_ADMIN_PASSWORD` settings. Find the generated values in the web service's **Environment** tab and share demo access privately with authorized reviewers. If you set values yourself before the first deploy, use three distinct passwords of 12–128 characters. Redeploys preserve existing account passwords.
3. Open `/health/ready`, `/customer/` and `/workspace/` on the HTTPS URL Render provides. Each site signs in independently.

The container builds both sites, migrates the database, and seeds fictional fixtures on startup. Use a dedicated demo database and fictional input throughout the walkthrough. The three role logins are `customer@locallink.example`, `professional@locallink.example`, and `admin@locallink.example`. Use one browser for the Customer site and either workspace role. To keep the professional and admin workspace open at the same time, use separate browser profiles for those two logins. The customer can search for **Tutoring** in **Demo North (fictional)**. The seeded tutor charges ₹480/hour and has 9 a.m.–5 p.m. IST openings for the next two weeks. A restart adds upcoming openings. The admin can review the separate pending **Computer help (fictional)** listing.

For a mobile demo, request an upcoming slot as the customer, accept it as the professional, and check the confirmed status in customer history. Once the appointment has started, mark it complete as the professional and post or edit the review as the customer.

## Auto-match and chat

Sign in as a customer and choose **Chat to book**. Try “My tap broke. I need a plumber ASAP.” Select the locality if asked. The catalogue needs an approved plumbing listing with a priced option and a published opening there. With the standard tutoring demo, try “I need a tutor ASAP” instead.

Chat uses a local service classifier, booking rules and English and Telugu phrases. It understands some mixed Telugu-English requests and Telugu written in English letters. It can miss unfamiliar wording. Review **Visit settings** to correct the interpretation. Only the booking details, including the job description, go to the professional when you submit. The chat history clears on reload.

### Try a voice booking

Open the [customer chat](https://locallink-demo-k2ku.onrender.com/customer/book/chat) over HTTPS or run on localhost. Use fictional demo data. Choose English or తెలుగు for the microphone and spoken replies. For mixed speech, try the dominant language first. Chrome can send audio to its speech provider. Local Link does not save raw recordings or require a paid speech API key. Type instead to avoid the microphone.

1. Tap **Speak** and allow microphone access. Speak one turn at a time. Try “Repu morning maths tutor kavali, gantaku five hundred lopu” or “రేపు ఉదయం ట్యూటర్ కావాలి గంటకు ఐదు వందలు”. The assistant should ask for a locality.
2. Say “Demo North”, then “nine AM to noon, cheapest”. Check tomorrow’s date in IST, full coverage, the hourly cap and the estimate. The fictional demo tutor charges ₹480 per hour, so three hours cost ₹1,440 if that offer is available. The live roster changes.
3. Try “Start at ten AM, still finish at noon”. Check the fresh offer and two-hour estimate. Use **Edit transcript** to correct speech or **Visit settings** for exact values. Stop cancels listening or playback. Mute silences automatic replies. Replay can read the reply in English if a Telugu voice is unavailable.
4. Only when ready, tap the mic after the readback and say “Book it”, “బుక్ చేయండి” or “Book cheyyi”. An explicit command can immediately send the current request. The **Send booking request** button and typed confirmation also work. For a different provider use manual search. If the offer changes, review it again.
5. Verify **Requested** in customer history. In the [professional workspace](https://locallink-demo-k2ku.onrender.com/workspace/), sign in as the matching fictional professional, check the same job and accept. Confirm both sides display the same time. If the response is interrupted, check history before repeating a request.

The browser and installed voices determine real speech support. If permission is denied, recognition fails or playback is unavailable, continue with the visible chat. See [voice acceptance checks](docs/voice-demo.md) for both Chrome targets.

ASAP searches the next 14 days starting 15 minutes ahead, with a 60-minute visit by default. Change the duration under **Edit visit**. For a fixed time, try “Saturday 9 am to noon, lowest price, up to ₹500 per hour.” Check the proposed appointment and estimate, then type “book it” or use **Send booking request**. A changed offer needs fresh approval.

For **Auto-match**, fill out **Find an appointment**, choose lowest price or most experience, search, then select **Auto-match and request**. Both paths use the same server checks as manual booking. Only the professional's acceptance or approval of a revised quote confirms the appointment.

## Check and build

### Browser workflows and installation

The customer and workspace builds each own their routes, manifest and service worker. Open `/customer/` or `/workspace/` from the FastAPI production build over HTTPS or localhost. Use the browser's install action or **Profile → Install this app** when offered. The offline shell caches build assets only. Sign-in, availability and booking actions require a connection. Reloading a partially completed request returns to the form because private drafts and offer tokens stay in memory.

After the Python and npm setup above, run the following in PowerShell with Google Chrome installed. Playwright starts a temporary FastAPI server on port 8130 using a disposable SQLite database and fictional accounts.

```powershell
npm.cmd run build
$env:Path = (Resolve-Path .venv\Scripts).Path + ';' + $env:Path
node_modules\.bin\playwright.cmd test --reporter=list
```

### API and chat checks

Run `node --test tests/chat.test.js` for chat interpretation and consent, and `python -m pytest tests/test_assisted_booking.py` in the project environment for assisted booking API scenarios.

The login and onboarding API tests call FastAPI directly and use a temporary SQLite database. Run them independently of the frontend build and PostgreSQL service.

```powershell
.\.venv\Scripts\python.exe -m pytest -v tests/test_auth.py tests/test_onboarding.py
```

The [Backend API CI workflow](.github/workflows/backend-api.yml) runs on branch pushes (including merges), pull requests and GitHub merge queue checks. It runs login and onboarding tests in one job, and matching, booking, reviews, demo seed and smoke tests against migrated PostgreSQL in the other.

```powershell
.\.venv\Scripts\python.exe -m pytest -m "not integration"
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m pip wheel --no-deps --wheel-dir dist .
```

Run `npm.cmd run build` before building the wheel. The wheel includes both compiled sites. The full test suite requires a running, migrated PostgreSQL database. API regression tests use an isolated temporary SQLite database. Apply Alembic migrations from the repository checkout.

The booking integration tests use randomly named schemas in the configured PostgreSQL database and clean them up on exit. The database role needs permission to create schemas. Use a disposable database when testing migrations. Revision `0004_bookings` preserves existing prices and listing IDs. Select locality coverage when updating older listings before offering them for appointment search.
