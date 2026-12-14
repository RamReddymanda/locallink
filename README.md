# Local Link

Local Link is a marketplace for finding and booking nearby professionals. The [product requirements](docs/requirements.md) define the customer, professional, and admin workflows.

## Stack

- **Website:** Two independently built React and Vite sites, with shared UI and an Axios API client. Customer discovery lives at `/customer/`. Professional onboarding and admin review live at `/workspace/`. React state owns forms and URL parameters own filters. These workflows do not require Redux.
- **Backend:** Python 3.13, FastAPI, and Uvicorn. Keep matching and booking logic in backend services shared by manual search, Auto-match, and the AI assistant.
- **Database:** PostgreSQL 17 with SQLAlchemy, psycopg, and Alembic. Foreign keys and transactions fit the relationships between users, listings, bookings, and payments. For BKG-05 and AC-07, a future booking migration can use a PostgreSQL exclusion constraint on professional ID and a half-open appointment range, allowing adjacent bookings and preventing simultaneous confirmations from reserving overlapping slots. The initial migration enables `btree_gist` for that constraint.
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

Register through the site for your role. You can use the same account credentials in the other site and choose to enroll in its role. Each site requires its own sign-in and sign-out. One browser can hold both sessions at once, with the same account or different accounts. Existing shared sessions require a fresh sign-in after the update.

Provision an admin through the trusted local terminal. The password is requested interactively and stored as a salted scrypt hash.

```powershell
.\.venv\Scripts\python.exe -m locallink.manage admin
```

Public registration accepts Customer and Professional only. Admins can add catalog entries, resolve custom service names and review each listing. Professionals can correct and resubmit listings and attach PDF, PNG or JPEG proofs up to 2 MB. Certificates remain restricted to the owner and admins. A portfolio photo becomes public only when its owner requests display and the listing is approved. Edits or new proofs return a listing to pending review. File downloads use server authorization.

### Portfolio photo storage

Approved portfolio photos appear on discovery cards and appointment results. For Cloudflare R2, create a private **Standard** bucket, generate an Object Read & Write token restricted to that bucket, and set `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in the server environment. On Render, set the values in the web service's **Environment** tab. Apply migrations before starting the server.

Only new photos marked for public display go to R2. The application checks listing approval and consent before serving a photo. Private uploads and old photo bytes stay in PostgreSQL. A deployment without R2 settings stores new photos in PostgreSQL. Keep the R2 settings in place once photos are stored there. [Cloudflare R2 setup](https://developers.cloudflare.com/r2/get-started/s3/).

For frontend hot reload, run the API and the two commands below in separate terminals. Their API proxy targets port 8000.

```powershell
npm.cmd run dev:customer
npm.cmd run dev:workspace
```

Check frontend formatting with `npm.cmd exec prettier -- --check frontend package.json`.

The development URLs are `http://127.0.0.1:5173/customer/` and `http://127.0.0.1:5174/workspace/`. Production builds are served by FastAPI at one origin. Set `SECURE_COOKIES=true` when serving behind HTTPS. Keep API requests on that origin and do not enable permissive credentialed CORS. The API client supplies CSRF tokens on writes, preserves validation errors, and never automatically retries submissions.

Manual booking supports fixed appointments in Warangal, locality coverage by skill, and hourly, fixed package, and custom estimate pricing. Start by adding localities through the admin workspace, then submit and approve a listing and publish an opening for that skill. The customer can request the appointment and follow its status in booking history. Custom estimates and changed amounts require customer approval. Auto-match, AI, flexible windows, payments, and customer reviews follow in later milestones.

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

## Check and build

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
