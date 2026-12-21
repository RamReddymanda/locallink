// Normalize booking vocabulary only. Preserve names and keep the original job
// description separate from the words used to find catalogue entries.
const phrases = {
  plumber: "ప్లంబర్|ప్లంబింగ్|ప్లంబరు|కుళాయి|కుళాయి లీక్|kulaayi|kulayi|నల్లా|ట్యాప్|పైపు",
  tutor: "ట్యూషన్|ట్యూషను|ట్యూటర్|ట్యూషన్ టీచర్|మ్యాథ్స్|గణితం|చదువు",
  electrician: "కరెంట్|విద్యుత్|ఎలక్ట్రీషియన్|ఎలక్ట్రిషియన్|వైరింగ్|current|karentu|karent",
  laptop: "ల్యాప్‌టాప్|లాప్టాప్|ల్యాప్టాప్|ల్యాప్ టాప్|కంప్యూటర్",
  furniture: "ఫర్నిచర్|ఫర్నీచర్|అల్మారా",
  "demo north": "డెమో నార్త్",
  "demo south": "డెమో సౌత్",
  hanamkonda: "హనుమకొండ|హన్మకొండ|hanmakonda|hanamkonda",
  warangal: "వరంగల్",
  kazipet: "కాజీపేట",
  today: "ఈ రోజు|ఈరోజు|ivala|ee roju|eeroju",
  tomorrow: "రేపు|repu|repuu",
  asap: "వెంటనే|ఇప్పుడే|ippude|ventane",
  monday: "సోమవారం|somavaram",
  tuesday: "మంగళవారం|mangalavaram",
  wednesday: "బుధవారం|budhavaram",
  thursday: "గురువారం|guruvaram",
  friday: "శుక్రవారం|sukravaram",
  saturday: "శనివారం|sanivaram|shanivaram",
  sunday: "ఆదివారం|aadivaram|adivaram",
  morning: "ఉదయం|పొద్దున|udayam|podduna",
  afternoon: "మధ్యాహ్నం|మధ్యానం|madhyanam|madhyahnam",
  evening: "సాయంత్రం|sayantram|saayantram",
  night: "రాత్రి|ratri",
  to: "నుంచి|నుండి|nunchi|nundi",
  at: "గంటలకు|ki|కి",
  between: "మధ్య|madhya",
  hours: "గంటలు|గంట|gantalu|ganta",
  minutes: "నిమిషాలు|nimishalu",
  "per hour": "గంటకు|గంటకి|gantaku|gantaki|ganta ki|hourly",
  budget: "బడ్జెట్|బడ్జెటు",
  rupees: "రూపాయలు|రూపాయల|రూపాయలు లోపు|rupayalu|roopayalu",
  total: "మొత్తం|మొత్తానికి|mottam|mottham",
  labour: "కూలీ|కూలి|kooli",
  years: "సంవత్సరాలు|ఏళ్ళు|ఏళ్లు|years of",
  "most experience":
    "ఎక్కువ అనుభవం|అనుభవం ఎక్కువ|experience ekkuva|ekkuva experience|anubhavam ekkuva",
  cheapest:
    "చౌకగా|చౌక|తక్కువ ధరకు|తక్కువ ధర|తక్కువ రేటు|తక్కువ ఖర్చు|తక్కువ ధరలో|takkuva price|takkuva dhara|takkuva rate|low price",
  under: "లోపు|lopu",
};
const numbers = [
  "zero|సున్నా",
  "one|ఒకటి|ఒక|okati|oka",
  "two|రెండు|rendu",
  "three|మూడు|moodu|mudu",
  "four|నాలుగు|nalugu",
  "five|ఐదు|అయిదు|aidu|ayidu",
  "six|ఆరు|aaru",
  "seven|ఏడు|edu",
  "eight|ఎనిమిది|enimidi",
  "nine|తొమ్మిది|తొమ్మిది గంటలకి|tommidi|tommidii",
  "ten|పది|padi",
  "eleven|పదకొండు|padakondu",
  "twelve|పన్నెండు|pannendu",
  "thirteen",
  "fourteen",
  "fifteen|పదిహేను",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
numbers.forEach((terms, i) => (phrases[i] = terms));
Object.assign(phrases, {
  20: "twenty|ఇరవై",
  30: "thirty|ముప్పై",
  40: "forty|నలభై",
  50: "fifty|యాభై",
  60: "sixty|అరవై",
  70: "seventy|డెబ్బై",
  80: "eighty|ఎనభై",
  90: "ninety|తొంభై",
  hundred: "వందలు|వందల|వంద|vandalu|vanda",
  thousand: "వెయ్యి|వేలు|velu|veyyi",
});
const aliases = new Map(
  Object.entries(phrases).flatMap(([term, list]) =>
    list.split("|").map((alias) => [alias, term]),
  ),
);
const pattern = new RegExp(
  "(?<![\\p{L}\\p{M}])(" +
    [...aliases.keys()].sort((a, b) => b.length - a.length).join("|") +
    ")(?![\\p{L}\\p{M}])",
  "gu",
);

export function normalize(text) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[౦-౯]/g, (c) => c.charCodeAt(0) - 0xc66)
    .replace(/\s+/g, " ")
    .trim()
    .replace(pattern, (x) => aliases.get(x))
    .replace(/\b([2-9]0)[ -]([1-9])\b/g, (_, a, b) => Number(a) + Number(b))
    .replace(
      /\b(\d{1,2})\s+hundred(?: (?:and )?(\d{1,2})(?!\d))?\b/g,
      (_, a, b) => 100 * a + Number(b || 0),
    )
    .replace(
      /\b(\d{1,2})\s+thousand(?: (?:and )?(\d{1,3})(?!\d))?\b/g,
      (_, a, b) => 1000 * a + Number(b || 0),
    )
    .replace(/\b(\d+)\s+under\b/g, "under $1");
}

export const prompts = {
  service: ["Which service do you need?", "మీకు ఏ సేవ కావాలి?"],
  area: ["Which Warangal locality should I search?", "వరంగల్‌లో ఏ ప్రాంతంలో వెతకాలి?"],
  time: [
    "When should the visit start? Choose a date and time in IST or say ASAP.",
    "ఏ రోజు, ఎన్ని గంటలకు రావాలి? వెంటనే కావాలంటే చెప్పండి.",
  ],
  end: ["What is the latest time the visit can finish?", "సేవ ఎప్పటిలోపు పూర్తవ్వాలి?"],
  budget: [
    "What is your budget in rupees? Include per hour or total.",
    "మీ బడ్జెట్ ఎంత? గంటకా లేదా మొత్తానికా చెప్పండి.",
  ],
  unit: [
    "Is that budget per hour or for the whole visit?",
    "ఆ బడ్జెట్ గంటకా లేదా మొత్తానికా?",
  ],
  preference: [
    "Should I prioritize lowest price or most experience?",
    "తక్కువ ధర కావాలా లేదా ఎక్కువ అనుభవం కావాలా?",
  ],
  duration: [
    "Choose a duration between 1 and 1,440 minutes.",
    "ఎన్ని నిమిషాలు కావాలి? 1 నుండి 1,440 వరకు ఎంచుకోండి.",
  ],
  description: ["Describe the work you need.", "ఏ పని చేయాలో వివరించండి."],
  welcome: [
    "What can I help you book? Pick a service or describe the job in your own words.",
    "మీకు ఏ సేవ కావాలి? సేవను ఎంచుకోండి లేదా మీ సమస్య చెప్పండి.",
  ],
  review: [
    "I couldn’t tell what changed. Review your visit settings.",
    "మార్పు అర్థం కాలేదు. వివరాలు సరిచూడండి.",
  ],
  changed: [
    "This offer changed or expired. Check availability and approve the new terms.",
    "ధర లేదా సమయం మారింది. మళ్లీ వెతికి కొత్త వివరాలు ఆమోదించండి.",
  ],
  retry: [
    "Submission unclear. Check booking history or retry the same request.",
    "అభ్యర్థన స్థితి కోసం బుకింగ్ చరిత్ర చూడండి లేదా మళ్లీ ప్రయత్నించండి.",
  ],
  none: [
    "No priced match meets all your criteria. Edit the visit to try again.",
    "ఈ వివరాలకు సరిపోయే ధరతో సేవ అందుబాటులో లేదు.",
  ],
  coverage: [
    "No eligible service in this locality. Try another locality.",
    "ఈ ప్రాంతంలో ఈ సేవ అందుబాటులో లేదు. వేరే ప్రాంతం ఎంచుకోండి.",
  ],
  experience: [
    "No match meets the experience minimum. Would you like to change it?",
    "కోరిన అనుభవం గలవారు లేరు. అనుభవ పరిమితి మార్చాలా?",
  ],
  slot: [
    "No opening covers the full visit. Try another time or a flexible window.",
    "ఆ సమయం పూర్తిగా ఖాళీ లేదు. వేరే సమయం చెప్పండి.",
  ],
  price: [
    "No comparable price fits your budget. Would you like to adjust it?",
    "మీ బడ్జెట్‌లో సరిపోయే ధర లేదు. బడ్జెట్ మార్చాలా?",
  ],
  quote: [
    "Some options need a quote or have different pricing. Check manual search.",
    "కొన్ని సేవలకు అంచనా ధర అడగాలి. మాన్యువల్ సెర్చ్ చూడండి.",
  ],
};
export const promptFor = (key, te = false) => prompts[key]?.[te ? 1 : 0] || "";

export function readOffer({ row, criteria: c }, te) {
  const display = (v, withDate) =>
    new Date(v).toLocaleString(te ? "te-IN" : "en-IN", {
      timeZone: "Asia/Kolkata",
      ...(withDate ? { dateStyle: "medium" } : {}),
      timeStyle: "short",
    });
  const from = display(c.starts_at, true);
  const date = (v) =>
    new Date(v).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  const sameDay = date(c.starts_at) === date(c.ends_at);
  const to = display(c.ends_at, !sameDay);
  const rate =
    row.kind === "hourly"
      ? (te ? "గంటకు " : "Per hour ") +
        Number(row.amount) +
        (te ? " రూపాయలు. " : " rupees. ")
      : "";
  const fee = row.visit_fee
    ? (te ? " పరిశీలన రుసుము " : " Assessment fee ") +
      Number(row.visit_fee) +
      (te ? " రూపాయలు." : " rupees.")
    : "";
  const estimate = row.amount_kind === "estimate";
  const labour = row.price_scope === "labour";
  return te
    ? `${row.professional}. ${from} నుండి ${to} వరకు భారత సమయం. ${rate}${labour ? "పని ఖర్చు మాత్రమే. " : ""}${estimate ? "అంచనా" : "మొత్తం"} ${Number(row.total)} రూపాయలు.${fee} అభ్యర్థన పంపాలా?`
    : `${row.professional}. ${from} to ${to} IST. ${rate}${labour ? "Labour only. " : ""}${estimate ? "Estimated" : "Total"} ${Number(row.total)} rupees.${fee} Send this request?`;
}
