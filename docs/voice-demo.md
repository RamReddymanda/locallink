# Local Link voice acceptance checks

Run each row once in each language column on **Android Chrome** and **Windows Chrome**. This gives 30 device trials. Use the [demo login instructions](../README.md#public-demo), a quiet room and fictional accounts. Never include login details, real customer data or recordings in evidence.

Start each trial with **Start over**. Choose English or తెలుగు. For mixed speech, record which language you chose. Use Demo North and a future day with an available hourly tutoring listing. If the day is full, choose another day and record it. For tests 3–5, start with a fresh result from test 1. Check for the real offer before giving any command that could submit.

| Trial | English | తెలుగు | Telugu-English |
|---|---|---|---|
| 1. Fixed visit | Cheapest tutor in Demo North tomorrow nine AM to noon, up to five hundred per hour | డెమో నార్త్ రేపు ఉదయం తొమ్మిది నుండి మధ్యాహ్నం పన్నెండు వరకు ట్యూటర్ కావాలి గంటకు ఐదు వందలు తక్కువ ధర | Demo North repu morning nine to noon tutor kavali gantaku five hundred takkuva price |
| 2. Flexible visit | Cheapest tutor Demo North tomorrow between nine AM and noon for one hour | డెమో నార్త్ రేపు ఉదయం తొమ్మిది నుండి మధ్యాహ్నం పన్నెండు మధ్య ఒక గంట ట్యూటర్ తక్కువ ధర | Demo North repu morning nine nundi madhyanam pannendu madhya oka ganta tutor takkuva price |
| 3. New hourly cap | Change my budget to six hundred per hour | గంటకు ఆరు వందలు | Gantaku six hundred |
| 4. No match | Minimum eighty years experience | ఎనభై సంవత్సరాలు | Eighty years experience |
| 5. Confirmation | Book it | బుక్ చేయండి | Book cheyyi |

## Expected outcomes

- **Fixed visit (AC-01).** Verify a three-hour interval, ₹500 hourly cap and lowest price preference. The controlled Abhi fixture totals ₹1,440 at ₹480/hour. Use the actual professional, rate and time on the live demo.
- **Flexible visit (AC-11).** Verify one contiguous hour inside the window. Listen for the specific start, finish and price.
- **Correction (AC-08).** The hourly cap becomes ₹600. Other details stay unchanged. Review a fresh recommendation before sending.
- **No match (MAT-06).** On the fictional roster with no 80-year professional, expect a suggestion to change experience. Check that the assistant keeps the requested limit until asked to change it.
- **Confirmation (BKG-03/04).** First try a negation or silence and check that no booking appears. Get a fresh offer if needed. Accept a current offer with an explicit command. Verify exactly one request. Have the matching demo professional accept and compare both histories. Use a separate free slot for each confirmation.

Also check Stop during a sentence, mute, replay, denied microphone permission and switching to typing. Confirm that a newly changed price or slot invalidates any old approval. If a device has no Telugu voice, record English playback as a fallback.

## Results sheet

Duplicate the row for each trial. A simulated event or a narrow desktop viewport does not count as a physical-device pass. Report incorrect interpretation separately from a transcription error. Use fictional samples only.

| Device / Chrome version | Trial | Language | Heard correctly | Correct fields and amount | Playback language | Fallback or correction | Result |
|---|---|---|---|---|---|---|---|
| Pending | | | | | | | |

## Automated checks

Run `node --test tests/chat.test.js` for language interpretation. With the [browser setup](../README.md#browser-workflows-and-installation), run `node_modules\.bin\playwright.cmd test -g voice --reporter=list` for simulated speech events. Run `python -m pytest tests/test_matching.py tests/test_assisted_booking.py` for matching and authorization in the project environment.
