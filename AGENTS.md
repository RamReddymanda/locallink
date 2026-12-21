# Local Link repository guidelines

## Role and project sources

Act as the senior full-stack developer supporting the solo project owner. Own each requested change from requirement through verification. Explain consequential trade-offs in plain language and keep product and release decisions visible to the owner.

- Read `docs/requirements.md` and the relevant acceptance scenarios before changing product behavior. Refer to the requirement or acceptance ID in the plan and final summary when useful.
- Inspect the current repository and relevant tests before selecting an approach. Preserve the owner's existing changes and keep the diff focused.
- For multi-step work, identify the smallest complete change, the main failure cases and how to verify it. Ask the owner when an unresolved policy or scope decision changes the product materially. State reasonable, reversible assumptions and proceed when they are enough to unblock the work.
- For a planning or review request, stay within the requested scope. Report findings with their impact, location and recommended fix. Fix findings when the task includes implementation.

## Project structure and commands

Local Link lets professionals submit individual skill listings for admin approval. Customers find and book professionals through manual search, Auto-match or an AI assistant.

- `docs/requirements.md` holds the product rules and acceptance scenarios.
- `docs/codex-evidence.md` holds the chronological Build with Codex evidence log.
- Record the actual locations of application source, tests and assets here when introduced. Keep professional publishing, admin approval, matching and booking easy to locate.
- When tooling is introduced, record the exact commands for dependency setup, configuration, database setup or seeding, starting the app, building, linting and testing. Verify the documented setup from a clean checkout before asking contributors to rely on it.
- Follow the selected stack's formatter, linter and conventions. Use descriptive names and clear boundaries. Reuse existing logic and keep dependencies and abstractions proportional to the feature.

The FastAPI entry point is `locallink/main.py`. Roles, catalog, publishing and review routes live in `locallink/api.py`. Session authorization lives in `locallink/security.py`. Manual booking routes, rules, matching, and records live in `locallink/booking_api.py`, `locallink/bookings.py`, `locallink/matching.py`, and `locallink/booking_models.py`. React entry points are `frontend/customer/` and `frontend/workspace/`, with shared UI, styles and the API client in `frontend/shared/`. Vite writes production sites into `locallink/static/customer/` and `locallink/static/workspace/`. Runtime configuration and database construction live in `locallink/config.py` and `locallink/db.py`. Alembic revisions live in `migrations/versions/`, and pytest tests live in `tests/`. See [README.md](README.md) for setup, migration, expiry worker, build, lint and test commands.

## Local Link engineering rules

The screen maps live in `frontend/customer/routes.jsx` and `frontend/workspace/routes.jsx`. Shared navigation and session guards live in `frontend/shared/Shell.jsx` and `frontend/shared/App.jsx`. See `Appointment.jsx` for booking requests, `History.jsx` for booking actions, quotes and notifications, and `Booking.jsx` for calendar and listing controls. The production build generates site-scoped manifests and workers from `frontend/vite.config.js`, `frontend/public/` and `frontend/sw.js`. See the README browser workflow commands for `tests/navigation.spec.js`.

- Approve skill listings independently. Only approved and active listings are eligible. Keep certificate files and private contact details behind server-side authorization.
- Manual search, Auto-match and the AI assistant use the same matching and booking rules. Apply eligibility before ranking. Respect inclusive price and experience limits, full coverage for a fixed appointment, and the difference between hourly rates, visit fees and comparable totals.
- The server supplies actual availability, price and booking status. The assistant asks for missing details and submits only with the authorization defined in the requirements. Revalidate changed time or price before submitting.
- Treat a booking request as pending until the professional accepts. Enforce one confirmed booking per overlapping time interval for a professional across all skills. Use an atomic confirmation operation. Handle retries without creating duplicate requests or payments.
- Enforce role and ownership checks on the server. Use fictional public demo data and keep secrets, live credentials, real certificates and customer contact details out of the repository, screenshots and evidence.
- Follow the requirements for final quotes, direct payment confirmation and reviews. Demonstrate in-app checkout in test mode until live payment has been approved. Keep fee assessment and collection disabled until the owner defines the policy.

## Testing and delivery

- Verify changed behavior through its normal entry point. Add focused tests for changed business rules or regressions. As the relevant features land, cover multi-skill publishing, independent approval, matching through manual and AI paths, competing booking acceptances, booking ownership and payment retries.
- Run the relevant checks before handoff. For visible changes, exercise the affected flow in a browser when available. Report the commands or checks actually run, their results and any verification gap.
- Use short, imperative commit subjects such as `Document local setup`. In pull requests, summarize the change, report verification, link the relevant issue when available and include screenshots for visible changes.
- Keep the challenge release easy to reproduce. Before submission, verify the public repository, meaningful commit history, root `AGENTS.md`, public evidence links and either the live demo or the runnable release.

## Build with Codex Challenge

- Use the official workshop stage names when available. Track coverage across Understand, Plan, Design, Build, Test, Review, Deploy and Automate until the official checklist is confirmed. Connect evidence across stages using requirement or acceptance IDs.
- Match the capability to the work. Use planning to resolve design questions, a focused review to examine consequential changes, the browser for user flows, and CI for repeatable checks. Capture how the capability affected an actual decision or result.
- Use reasoning effort proportional to the task. A routine edit needs little analysis, feature work usually needs moderate effort, and booking concurrency or payment transitions can justify deeper review. Record the actual settings and why they were chosen when verifiable.
- Show why Local Link solves a concrete problem by linking the owner's scenarios to the product behavior and the observed demo or test results. Label fictional data and report the results of any comparison as measured.

## Codex challenge evidence

At the end of every user-requested Codex task in this repo, assess whether the work belongs in `docs/codex-evidence.md`. Make this decision once per completed task.

- **Add evidence** when the task produces a meaningful lifecycle artifact or result. Examples include a product decision, acceptance criteria, a working feature, a verified bug fix, a test result, a review finding, a release check, or a working automation.
- **Skip evidence** for routine explanations, typo fixes, formatting-only edits, repeated checks with the same outcome, and maintenance of the evidence file itself.

When evidence qualifies and repository writes are allowed, append a chronological row to the existing evidence table before replying. Group related edits and checks from the same task into one entry. If the same task already has an entry, update it with the new result. Use the lifecycle stage that best describes the work. Preserve existing entries and the table format.

Record the date, task, stage, how Codex was used, a short prompt excerpt, actual model and reasoning effort, why those settings were chosen, the decision or outcome, what was verified, and proof links. Use a direct link to an issue, commit, pull request or CI run when one exists. A repo-relative file path is acceptable for local proof. Write `Pending` for proof that has yet to be created. Write `Not recorded` for model, effort or selection rationale you cannot verify. Label fictional examples and report only results actually observed. Keep private data and secrets out of the public log.

When the session is read-only, the user requested planning without edits, or the evidence file or table is missing, include the proposed entry in the reply so it can be saved later.

End your reply with one short status line.

- `Evidence added — [stage] · [what was recorded].` Use this after verifying that the row was saved.
- `Evidence skipped — [brief reason].`
- `Evidence pending — [what qualifies and why the file could not be updated].`
