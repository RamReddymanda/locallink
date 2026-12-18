# DATA-01 · Fictional matching demo design

[The profile manifest](matching-demo.json) defines 40 fictional people and 42 independently approved, active listings for the matching seed. It contains no credentials. Use the stable ID as the fixture identity even if a name changes. Each row follows the manifest's columns. Additional listings use owner ID, service, years, INR, kind and scope and inherit both localities and the owner's shift.

| Primary service | People | Price in INR | One unit includes |
|---|---:|---:|---|
| Tutoring | 10 | 300–1,000 per hour | One-to-one school maths instruction |
| Plumbing | 10 | 250–900 fixed | Labour to repair one leaking tap, excluding parts |
| Electrical repairs | 10 | 300–1,200 fixed | Labour to replace one switch, excluding parts |
| Computer repair | 5 | 400–1,500 fixed | One software troubleshooting session, excluding hardware work |
| Furniture assembly | 5 | 300–1,500 fixed | Labour to assemble one supplied desk, excluding materials |

## Calendar for DATA-03

Use 30 consecutive days beginning tomorrow in Asia/Kolkata. Repeat each shift daily except weekend shifts, which run only Saturday and Sunday. Split shifts are separate openings. Share each professional's openings across their listings. Use the first Saturday in the window as demo day. Planned reservations are owner ID, booked service and confirmed IST interval on that day. P01's tap repair blocks both skills. F04 is fully booked. Keep other demo-day commitments clear for the examples below. On Sunday add a pending P03 request, a cancelled P02 request and a declined P04 request at 11–12. None reserves time. Keep completed examples in past history.

## Expected results on demo Saturday

Use Hanamkonda, one unit and labour-only totals for repairs. Use the next Saturday strictly after today in India, as printed by the refresh command. Check the results before booking since extra reservations affect availability. The independent acceptance fixtures in [requirements](requirements.md) still apply.

| Request | Expected result |
|---|---|
| Tutor 09:00–12:00, ₹500/hour whole job | T03 Abhi, ₹1,440. T01 ends early and T02 exceeds the cap. |
| Plumbing 11:00–12:00, lowest price | P02 Suresh at ₹350 |
| Same time, most experience | P04 Farhan with 12 years |
| Same time, most experience up to ₹550 | P01 Ramesh with 8 years |
| Same time, lowest price with at least 5 years | P03 Ravi at ₹450 |
| Same time, ₹300 labour cap | No match. The ₹250 provider serves other areas. |
| Earliest hour in 09:00–12:00 | P03 Ravi at 09:00, cheaper than P01 at that time |
| Tap or switch repair 10:30–11:30 | P01 excluded from both. At 11:00 P01 is eligible again. |
| Switch repair 14:00–15:00, ₹700 cap | E01 Kiran by experience, E02 Dev by price. E03 starts too late. |

For a repeatable comparison, use the same date, locality, work and budget in manual search, Auto-match and chat. Compare the first eligible result before confirming a request. A live ASAP search moves with the clock.
