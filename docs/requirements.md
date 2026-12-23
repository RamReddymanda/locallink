# Local Link Product Requirements

**Status:** Draft for implementation review  
**Intended repository path:** `docs/requirements.md`  
**Audience:** Project owner, Codex implementation and review sessions, and challenge reviewers

## 1. Problem and product outcome

Customers need to find a nearby professional who can do the job, is available when needed, and offers a price they can assess before requesting a booking. Professionals need a place to publish several skills under one account, show examples of work, control availability, and respond to bookings.

Local Link lets customers search for a skill, ask the app to choose, or describe a problem to an AI assistant by chat or voice. All three paths use the same approved listings, availability, pricing and booking rules. A successful booking ends with both parties seeing the same confirmed time, then recording completion and payment. The customer can leave a rating and comment for the skill used.

The tutoring scenarios in this document are project-owner requirements examples. The additional service scenarios are fictional examples that exercise the same rules.

## 2. Roles and primary screens

| Role | Primary screens | Responsibilities |
|---|---|---|
| Customer | Search and results, professional listing, AI assistant, booking details and history | Describe a job, choose criteria, request or cancel a booking, review a revised quote, pay, and review completed work |
| Professional | Profile and skill listings, calendar, incoming requests, jobs and payment history | Maintain listings, upload proof, publish availability, accept or decline requests, and record work and payment |
| Admin | Skill review queue and listing details | Review evidence, approve or reject individual listings, request corrections, and hide a listing when necessary |

## 3. Professional onboarding and approval

| ID | Requirement |
|---|---|
| **PRO-01** | A professional can register and publish one or more distinct skill listings under one account. Each listing includes a category, services, description, experience, service area, one or more pricing options (optional hourly rates, fixed services or packages, or custom estimates), and any service-specific details needed to match a job. |
| **PRO-02** | Professionals can attach photos or certificates for review. Allow the professional to designate approved portfolio photos for public display on customer discovery cards and appointment results. Keep certificate files and private contact details accessible only to their owner and authorized reviewers. |
| **PRO-03** | An admin can approve, reject, request changes to, or hide each listing independently. Record the decision, reason when applicable, and date. Only approved, active listings appear in search or AI recommendations. Approval of one skill does not change the status of other skills. |
| **PRO-04** | Categories are data that can be extended without changing the matching logic. A professional can suggest a skill category for admin review when it is missing. |
| **PRO-05** | A professional can publish or pause availability. Display availability based on their commitments across all skill listings. Pausing openings prevents new requests for them. Existing confirmed appointments stay in the booking history and follow the cancellation flow. |

## 4. Request details and matching

### Customer inputs

| ID | Requirement |
|---|---|
| **MAT-01** | Collect the required skill or service, a short job description, service area, appointment date and time, and booking preference. Let the customer specify a budget with its unit and an optional minimum experience. Use the service area's time zone when displaying appointment times. |
| **MAT-02** | Let the customer choose a fixed appointment or provide a flexible window and appointment duration. A fixed appointment requires full coverage of the chosen interval. A flexible appointment requires a free, contiguous slot of the requested duration within the window. Show the actual proposed start and end before booking. |
| **MAT-03** | Show the applicable price, pricing unit, estimated total when calculable, and what is included. For hourly work, calculate the estimate using the selected duration. For a fixed service or package, show the scoped price and quantity. Show a separately disclosed assessment fee where applicable. For custom work, let the professional submit an itemized estimate after reading the job. Compare an hourly cap with an hourly rate and a total cap with a comparable total. A visit fee alone cannot establish compliance with a total job budget. |

### Eligibility and ranking

Apply eligibility first. The listing must be approved and active, offer the required service, cover the area, and have a suitable slot free of confirmed commitments. Apply any supplied maximum budget and minimum experience as inclusive limits. When a strict budget is set and the comparable price is unknown, label the listing as requiring a quote and keep it out of automatic selection for that request.

| ID | Preference | Ranking for eligible results |
|---|---|---|
| **MAT-04** | Lowest price | Lower comparable price first, then more experience, then earlier suitable start. |
| **MAT-05** | Most experience | More experience first, then lower comparable price, then earlier suitable start. |

Use a stable ordering for any remaining ties. An experience threshold filters results. The selected ranking preference decides which eligible professional is first. For Auto-match, ask the customer to choose a preference if one has not been set.

**MAT-06.** Show why each eligible professional matches. If nobody qualifies, explain the relevant constraint and let the customer change it. Apply budget, time and experience changes only with the customer's instruction.

**MAT-07.** Offer device location with permission and an editable service locality. Keep phone coordinates on the device. When the locality is mapped, default manual search to nearest work area. Rank eligible results by approximate distance between locality centres, then use price ordering for ties. Put unknown distances last. A work base is a professional-selected covered locality, independent of their current position. Preserve explicit ranking preferences.

**BKG-ADDR.** Require a street address for each new visit across manual, Auto-match and chat requests. Show it to the customer and, only while the booking is confirmed, to the assigned professional. Keep it out of discovery, matching, job descriptions, URLs and notifications.

## 5. Booking paths

| ID | Path | Customer experience |
|---|---|---|
| **BKG-01** | Manual | Show eligible matches with skill, experience, time and price. The customer chooses a professional and selects **Request booking**. |
| **BKG-02** | Auto-match | Show the criteria and preference. When the customer selects **Auto-match and request**, choose the top eligible professional and send a request. Tell the customer who was chosen, why, and the current request status. |
| **BKG-03** | AI chat or voice | Convert the customer's description into booking criteria. Ask for missing or ambiguous details. Use the shared matching service to retrieve provider details, current availability and pricing. Show or read back the proposed professional, appointment and estimate before sending, unless the customer has already explicitly authorized the assistant to choose and submit within those agreed criteria. |
| **BKG-04** | Shared booking rules | Recheck listing status, price and availability when submitting. If the offered price or time changes, show the new terms and collect approval before submitting. Require customer approval of the exact quote revision before confirming a custom estimate or changed submitted price. A duplicate submission or retry must not generate duplicate requests, approvals, or reservations. |

### Booking status and actions

| Status | When it applies |
|---|---|
| **Requested** | A customer sends a request. The professional receives it and the customer sees that confirmation is pending. |
| **Awaiting customer approval** | The professional proposes a new or changed estimate. No time is reserved. |
| **Confirmed** | The professional accepts the submitted price unchanged, or the customer approves the professional’s current estimate. The system rechecks and reserves the time atomically. |
| **Declined** | The professional declines. The customer can request another match. |
| **Expired** | The appointment window starts or the configured response deadline passes before confirmation. The customer can search again. |
| **Cancelled** | The customer or professional cancels an active booking before the appointment starts. Record who cancelled and notify the other party. Release the slot if it was confirmed and the professional still offers that time. |
| **Completed** | The professional records that the work is finished. The customer can view the final amount and leave a review. Payment status is tracked separately. |

**BKG-05.** Prevent overlapping confirmed appointments for a professional across all their skills. If two requests compete, only one acceptance can succeed. The losing request should show that the slot was taken and give the customer a way to choose another option. Adjacent bookings can share a boundary, such as one ending at 11 a.m. and another starting at 11 a.m.

**BKG-06.** Notify the relevant party in the app when a request arrives or its status changes. Give each customer and professional access to their own booking history.

## 6. Completion, payments, reviews and fees

**Current release scope (2026-12-21).** Local Link is free to use. Support direct payment reporting and receipt confirmation for completed work (PAY-01 and PAY-03). Money changes hands outside Local Link. In-app checkout, professional joining fees, subscriptions and platform fee collection remain deferred.

| ID | Requirement |
|---|---|
| **PAY-01** | The professional records completed work and the final amount. If the amount differs from the agreed estimate or quote, keep the earlier terms in history and require customer approval of the exact revision before recording payment against the new amount. Estimates may vary with work or materials. The estimate notice explains the approval rule. |
| **PAY-02** | Support in-app checkout and mark an in-app payment complete only after the payment service confirms it. Failed or retried attempts retain a clear status and must not record duplicate payments. The challenge build can demonstrate this with clearly labeled test-mode payments. |
| **PAY-03** | For direct payment, let the customer record that they paid and the professional confirm receipt. Show pending confirmation until both actions are recorded. Require a positive approved final amount. Record the full amount once against the accepted quote revision. Notify the other party at each step and keep the booking completed. These declarations do not verify a bank transfer. |
| **REV-01** | The customer who booked can leave one rating and comment as soon as the job is marked complete, regardless of payment status. The customer can edit both fields. Attribute the review to the booked skill listing, show individual reviews grouped by listing on the worker profile, and show each listing's average rating and review count in search. |
| **FEE-01** | Keep the work amount, customer payment, and platform fee as separate records. When enabled, fees are charged to the professional for eligible work and can apply to direct-payment and in-app jobs. Save the fee applied to each job so future rate changes preserve past amounts. Rates, eligible events and collection rules remain open. Disable fee assessment and collection until those decisions are made. |

## 7. Data and release requirements

- Keep separate records for users, professional skill listings, proof uploads and review decisions, availability, bookings, quotes, payments, reviews and any future platform charges. Record the selected skill, time, pricing terms and booking method on each request.
- Enforce permissions on the server. A customer can change their own requests, a professional can act on requests assigned to them, and admins can review proofs. Use coarse service areas in public listings and limit job contact details to the parties who need them.
- Verify slot conflicts at confirmation using an atomic server-side operation. Cover matching, booking ownership and state changes with repeatable tests.
- Provide a mobile-friendly demo with seeded roles, fictional profiles, and clear empty, pending and error states. Keep secrets and real contact or certificate data out of the public repo.

## 8. Acceptance scenarios

Treat the two tutoring fixtures as independent datasets. The experience values for Shakti and Ram differ between the owner's examples.

### AC-01 · Arjun's Saturday tuition booking

A parent needs a tutor Saturday from **9 a.m. to noon** with a maximum of **₹500 per hour**. All three tutors serve his area and are approved.

| Tutor | Availability | Rate | Experience |
|---|---|---|---|
| Shakti | 9–11:30 a.m. | ₹450/hr | 5 years |
| Ram | 9 a.m.–noon | ₹600/hr | 4 years |
| Abhi | 9 a.m.–noon | ₹480/hr | 2 years |

**Expected:** Abhi is the only eligible tutor. Show **₹480/hr and ₹1,440 estimated for three hours**. Manual search and the assistant agree on eligibility. Auto-match sends Abhi the request when authorized, and it becomes confirmed when Abhi accepts.

### AC-02 · Ramesh's Sunday tuition ranking

Ramesh's cap is **₹600 per hour**. The original examples used both **9–11 a.m.** and **9 a.m.–noon**, so keep both variants.

| Tutor | Availability | Rate | Experience |
|---|---|---|---|
| Shakti | 9–11:30 a.m. | ₹450/hr | 2 years |
| Ram | 9 a.m.–1 p.m. | ₹600/hr | 5 years |
| Abhi | 9 a.m.–2 p.m. | ₹400/hr | 3 years |
| Sahithi | 9 a.m.–noon | ₹500/hr | 5 years |

- **9–11 a.m.** qualifies all four. **9 a.m.–noon** qualifies Ram, Abhi and Sahithi.
- **Most experience** picks Sahithi for either window. She ties Ram on experience and costs less. Ram still qualifies at the budget ceiling.
- **Lowest price** picks Abhi for either window.
- **Minimum three years** keeps Abhi eligible. Combined with **Most experience**, it picks Sahithi. Combined with **Lowest price**, it picks Abhi.

### AC-03 to AC-05 · Other services

| ID | Request and fictional providers | Expected result |
|---|---|---|
| **AC-03** | Electrician, Saturday 2–3 p.m., at most ₹700 labour, most experience. Kiran offers 2–3 p.m. for ₹650 with 6 years. Dev offers 2–3 p.m. for ₹550 with 3 years. Manoj offers 2:30–3:30 p.m. for ₹600 with 8 years. | Kiran ranks first. With lowest price, Dev ranks first. Manoj lacks full coverage. |
| **AC-04** | Plumber, Sunday 10–11 a.m., at most ₹600 labour, lowest price. Farhan offers 10–11 a.m. for ₹500. Suresh offers 10–11 a.m. for ₹650. Ravi offers 10–10:30 a.m. for ₹400. | Farhan is selected. Show whether parts are included. |
| **AC-05** | At-home hairstylist, Sunday 4–5 p.m., at most ₹800, minimum 3 years. Nisha serves the area at ₹700 with 4 years. Priya serves the area at ₹650 with 2 years. Anu charges ₹600 and has 5 years but serves another area. All three list the requested time. | Nisha is selected. Priya misses the experience requirement and Anu is outside the area. |

### Additional release checks

| ID | Given | Expected |
|---|---|---|
| **AC-06** | One professional has two skills. The admin approves one listing and leaves one pending. | Only the approved listing appears in all customer paths. Certificate files remain private. |
| **AC-07** | The same professional accepts overlapping requests for two different skills. | At most one confirms. The other customer can find another match. |
| **AC-08** | An AI request omits the date, or the offered slot changes before submission. | Ask for the date or show the changed terms. Submit only after the required information and authorization are present. |
| **AC-09** | A professional proposes a changed amount after work. The customer accepts and pays directly. | Keep the original terms in history and show direct payment pending until the professional confirms receipt. The customer can leave one review as soon as the job is marked complete. |
| **AC-10** | A test checkout succeeds and its confirmation is delivered twice. | Record one successful in-app payment. Keep the test checkout visibly distinguished in the demo. |
| **AC-11** | A user supplies a 9 a.m.–noon flexible window and requests one hour. The professional is free for two hours inside that window. | Offer a valid one-hour appointment within the window and show its actual start, end and estimate. |

## 9. Implementation order and open decisions

1. Deliver one manual booking from skill submission and admin approval through search, request and confirmation. Use **AC-01** to verify it end to end.
2. Add deterministic Auto-match and verify the ranking and category scenarios. Connect AI chat to the same matching and booking operations, then add voice input.
3. Complete proof and profile workflows and reviews. Add automated tests and verify the released demo. Revisit payment options and a test-mode checkout demo when the owner reopens payment scope.

Before enabling live payments or fee collection, the project owner must settle the payment provider, platform fee policy by profession, and how cancellations and refunds affect a fee. Make the response timeout configurable so the booking flow can be tested while the final policy is open. Review the proposed defaults for certificate privacy, full-slot matching, and price and experience tie-breaks before treating them as final.

## 10. Link to challenge evidence

Keep these requirements and scenarios in `docs/requirements.md`. Link to the relevant requirement or scenario from `docs/codex-evidence.md` when you actually use Codex to clarify a rule, make a design decision, implement it, or verify it. Record the actual model, reasoning effort, result and proof there. For example, an **Understand** entry can link to this specification, and a later **Test** entry can link to **AC-02** and the actual passing test run.

## 11. Account and catalog decisions from implementation planning

- Customers use a dedicated React and Vite site. Professionals and admins share a second React and Vite site with role-based screens. Both use the FastAPI API.
- A person can enroll as both Customer and Professional under one identity and use both sites concurrently. Admin access is provisioned through a trusted operator.
- **AUTH-01** Self-registration requires a single-use email code before creating an account. Existing self-registered accounts verify on their next sign-in. Distinguish operator-provisioned demo and admin identities from email-verified accounts. Limit login, code requests and verification attempts across sites.
- **AUTH-02** A signed-in person can view their own name, email, verification status and current site roles from My profile and sign out of that site.
- Each site requires its own sign-in. An authenticated session grants only that site's roles. Signing out of one site leaves the other site's session active.
- Professionals can propose custom service names while submitting a listing. Before approval, the admin must link each name to an existing catalog service or add a reusable service to the catalog.
- The starting catalog includes Technical, Education and Labour. Starter service assignments are configurable data. The initial implementation assigns electrical repairs to Technical and plumbing to Labour.
- Forms use React state and search filters use URL parameters. Redux can be reconsidered if a complex client-owned workflow is shared across multiple routes.

## 12. First manual booking milestone

- Warangal is the launch city. Customers select a locality and professionals choose the localities served by each listing. Display appointments in Indian Standard Time.
- Professionals publish openings on specific dates for selected skills. Customers choose a fixed interval. Weekly schedules and flexible appointments follow later.
- Preserve approved submitted terms when public prices change. Wait during listing reapproval with confirmation disabled. Keep the original deadline. Cancel unconfirmed requests for rejected or hidden listings, deactivated localities, and appointments that lose full opening coverage. Preserve confirmed reservations.
- Requested and Awaiting customer approval expire at the earlier of submission plus a configurable 24 hours and the appointment start. Requoting does not extend the deadline.
- Confirmation cancels overlapping unconfirmed requests for the same professional with a slot-taken reason and an in-app notification. Cancelled competitors can submit a fresh request.
- Custom estimates can be requested manually with a budget attached. Treat budget eligibility as unknown until quoted. Explicitly ask the customer to approve changed budget terms before confirmation.
- Preserve the reserved interval through completion. Track adjustments and final amount approval separately from work status and payment.

| ID | Scenario | Expected behavior |
| --- | --- | --- |
| **AC-12** | Fictional plumber reads a blockage assignment and submits an estimate. | Wait for customer approval. The current revision confirms only if the time remains free. |
| **AC-13** | The professional replaces a quote or revises a final amount. | Earlier terms remain visible. Only the current proposal can be approved. A rejected final amount leaves the job completed. |
| **AC-14** | Two customers approve competing quotes while the professional is free. | Exactly one appointment can confirm. The other request is cancelled and the customer is notified. |
