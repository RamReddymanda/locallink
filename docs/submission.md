# Local Link · Build with Codex

**Solo project** · [Public source](https://github.com/RamReddymanda/locallink) · [55-second MP4](locallink-demo.mp4) · [Customer site](https://locallink-demo-k2ku.onrender.com/customer/search) · [Professional workspace](https://locallink-demo-k2ku.onrender.com/workspace/)

## Project description

Local Link helps people book nearby professionals who can cover the time they need at a price they understand. Customers can search, use Auto-match or describe the job in English or Telugu. A professional can publish several skills, each reviewed separately, and manage one calendar. Both parties see when a request becomes a confirmed job. After completion, they can record a direct payment and confirm receipt. Money stays outside the app.

## Understand the problem

In the owner's [AC-01 example](requirements.md), Arjun needs a tutor from 9 a.m. to noon on Saturday at up to ₹500 an hour. Shakti costs ₹450 but leaves half an hour uncovered. Ram covers the time but charges ₹600. Abhi covers all three hours at ₹480 an hour, a total of ₹1,440. Sorting only by price would put Shakti first. Local Link checks the entire slot and the price cap before ranking. The [matching test](../tests/test_matching.py) checks that Abhi wins under both ranking preferences. These are fictional examples, with no claim of measured customer savings.

## Watch or reproduce the demo

The silent, captioned walkthrough uses local Chrome screenshots at mobile widths with fictional data. It shows two examples.

| Time | What to check |
| --- | --- |
| 0–15 s | Choose a one-hour tutoring visit in Demo North, compare the ₹480 offer and review the address. |
| 15–30 s | The tutor sees the request without the address. Acceptance confirms the booking and releases the address to the tutor. |
| 30–55 s | On a separate completed lesson, the customer reports ₹480. The tutor confirms receipt. Reloading preserves the record. |

For a repeatable run, follow the [setup and browser instructions](../README.md) and run the two [Chrome scenarios](../tests/navigation.spec.js) named “Two site sessions” and “Direct payment”. The temporary server provides the completed lesson. Hosted sign-in requires privately supplied demo access. Use only fictional data.

## How Codex contributed

Codex translated the scenarios into matching fixtures, checked independent role sessions, and tested changes to the booking and receipt rules. The [chronological log](codex-evidence.md) links decisions to tests and releases. The [architecture diagram](current-system.svg) shows where the two sites share rules. See [AGENTS.md](../AGENTS.md) for repository instructions and [GitHub Actions](../.github/workflows/backend-api.yml) for automated checks.

## Release review · 23 December 2026

[Payment release](https://github.com/RamReddymanda/locallink/commit/3657b22d27230ce46dc5cc7918a9afc845352b68) · [PostgreSQL and API CI](https://github.com/RamReddymanda/locallink/actions/runs/51242757731)

- Both builds passed. Local results were 116 non-integration Python tests, 14 chat tests and 17 Chrome scenarios. GitHub Actions ran the PostgreSQL booking tests. The browser suite uses simulated speech and location where needed.
- The [route dependencies](../locallink/booking_api.py) check roles. [Booking rules](../locallink/bookings.py) check ownership and the approved revision under lock. [Regression tests](../tests/test_direct_payments.py) cover stale quotes, non-owners, retries and zero amounts. Ruff and pip check passed. npm audit reported zero known vulnerabilities. This was a focused code and dependency review.
- Render served both matching JavaScript builds and advertised the payment routes. Anonymous requests to report and confirm returned 401 on both sites. Signed-in receipt confirmation was verified locally only. Physical phone, GPS and microphone trials remain unverified.
- Three evidence rows had more cells than the table header. Merging the result and verification cells restored the proof column. Historical missing model settings remain unverified. The problem analysis above supplies context for Understand without backdating a session.
