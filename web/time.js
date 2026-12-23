const pad = (n) => String(n).padStart(2, "0"),
  deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
function localParts(ms, zone) {
  let p = Object.fromEntries(
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(ms)
      .map((v) => [v.type, v.value]),
  );
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
}
function possible(local, zone) {
  const parse = (x) => Date.parse(x + ":00Z"),
    ref = parse(local);
  return [
    ...new Set(
      [-864e5, 0, 864e5].map(
        (delta) => 2 * ref + delta - parse(localParts(ref + delta, zone)),
      ),
    ),
  ]
    .filter((x) => localParts(x, zone) == local)
    .sort((a, b) => a - b);
}
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)),
  clock = (n) => pad(Math.floor((n % 1440) / 60)) + ":" + pad(n % 60);
const plusDays = (date, n) =>
  new Date(Date.parse(date + "T00:00Z") + n * 864e5).toISOString().slice(0, 10);
const niceTime = (t) =>
  t
    ? (+t.slice(0, 2) % 12 || 12) +
      (t.endsWith(":00") ? "" : t.slice(2)) +
      (+t.slice(0, 2) >= 12 ? " PM" : " AM")
    : "";
const days = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const numbers =
  "zero one two three four five six seven eight nine ten eleven twelve".split(
    " ",
  );
function detect(text) {
  let result = [];
  for (let line of text
    .replace(/[’]/g, "'")
    .replace(
      /[.!]\s*(?=(actually|make that|sorry|\w+ in the afternoon)\b)/gi,
      ", ",
    )
    .split(/[\n!?]+|\.\s+/)) {
    line = line.trim().replace(/[.]$/, "");
    if (
      !line ||
      /\b(yesterday|last week|don'?t|do not|didn'?t|never|cancelled|canceled|won't|was going to|no reminder)\b/i.test(
        line,
      )
    )
      continue;
    if (
      !/\b(today|tonight|tomorrow|next week|sunday|monday|tuesday|wednesday|thursday|friday|saturday|lunch|dinner|at (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|\d+\s*[ap]m|remind me|in \d+ (hours?|minutes?))\b|\d{4}-\d\d-\d\d/i.test(
        line,
      )
    )
      continue;
    if (
      /^(?!I\b|We\b|Remind me\b)[\p{L}]+\s+(will|shall|is going to|plans to)\b/iu.test(
        line,
      )
    )
      continue;
    let event =
      /\b(meeting|demo|appointment|interview|standup|flight|sync|session|from .+ to )\b/i.test(
        line,
      ) && !/^I('| wi)|^remind/i.test(line);
    let title = line
      .replace(
        /^(?:i'll|i will|i need to|i'm going to|remind me(?: to)?|let's|the)\s+/i,
        "",
      )
      .replace(
        /\b(?:is |on |this |next |by |an hour |\d+ (?:minutes?|hours?) )?(?:at\b|tomorrow|today|tonight|after\b|lunch|dinner|from \d|next week|sunday|monday|tuesday|wednesday|thursday|friday|saturday|in \d+|\d{4}-\d\d-\d\d|\d+\s*[ap]m).*$/i,
        "",
      )
      .trim()
      .replace(/[ ,:]+$/, "");
    if (
      /^(maybe|perhaps|we|it|i|was|let's|we could|could we|what about)?$/i.test(
        title,
      ) ||
      title.length < 2
    )
      continue;
    result.push({
      phrase: line,
      title: title.charAt(0).toUpperCase() + title.slice(1),
      event,
    });
  }
  return result;
}
function resolvePhrase(phrase, anchor, routine, fallback) {
  let s = phrase
    .toLowerCase()
    .replace(
      /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,
      (w) => numbers.indexOf(w),
    );
  const named =
    phrase.match(/\b[A-Z][a-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?\b/)?.[0] ||
    phrase.match(/\b(UTC|GMT)\b/)?.[0];
  let unknown = phrase.match(
    /\b(?:[A-Z]{2,5}(?:ST|DT)|IST|CET|PST|EST|BST)\b/,
  )?.[0];
  let zone = named || routine?.zone || fallback || deviceZone;
  try {
    localParts(anchor, zone);
  } catch {
    unknown = zone;
    zone = deviceZone;
  }
  let base = localParts(anchor, zone).slice(0, 10),
    date = "",
    time = "",
    duration = "",
    meal = s.match(/\b(lunch|dinner)\b/)?.[0],
    why = "";
  const iso = s.match(/\d{4}-\d\d-\d\d/),
    day = days.findIndex((d) => s.includes(d)),
    relative = s.match(/in (\d+) (hours?|minutes?)/);
  if (iso) date = iso[0];
  else if (s.includes("tomorrow")) date = plusDays(base, 1);
  else if (/today|tonight/.test(s)) date = base;
  else if (day >= 0)
    date = plusDays(base, (day - new Date(base).getUTCDay() + 7) % 7 || 7);
  if (relative) {
    [date, time] = localParts(
      anchor + 60000 * relative[1] * (relative[2].startsWith("hour") ? 60 : 1),
      zone,
    ).split("T");
  }
  const range = s.match(
    /(?:from |at )(\d{1,2})(?::(\d\d))?\s*([ap]m)?\s*(?:to|–|-)\s*(\d{1,2})(?::(\d\d))?\s*([ap]m)/,
  );
  const h = (a, b, c) => {
    a = +a;
    b = +b || 0;
    if (a > 23 || b > 59 || (!c && a > 0 && a <= 12) || (c && a > 12))
      return "";
    return clock(((c ? a % 12 : a) + (c == "pm" ? 12 : 0)) * 60 + b);
  };
  let exact = false;
  if (range) {
    time = h(range[1], range[2], range[3] || range[6]);
    let end = h(range[4], range[5], range[6]);
    if (time && end && minutes(end) > minutes(time))
      duration = minutes(end) - minutes(time);
    exact = true;
  } else {
    let matches = [
      ...s.matchAll(
        /(?:\bat |\bmake that |\bactually,? |\bby |\b(?=\d{1,2}(?::\d\d)?\s*(?:am|pm|in the afternoon|in the morning|in the evening)))(\d{1,2})(?::(\d\d))?\s*(am|pm|in the afternoon|in the morning|in the evening)?\b/g,
      ),
    ];
    if (matches.length) {
      let [, hr, min, mer] = matches.at(-1);
      time = h(
        hr,
        min,
        mer
          ?.replace(/in the (afternoon|evening)/, "pm")
          .replace("in the morning", "am"),
      );
      exact = true;
      if (
        matches.length > 1 &&
        !/actually|make that|sorry/.test(s) &&
        new Set(matches.map((m) => m[1])).size > 1
      )
        time = "";
    }
  }
  if (meal && !exact && routine) {
    let after = s.includes("after"),
      offset = s.match(/(an?|\d+) (hour|minute)s? after/),
      delay = offset
        ? (Number(offset[1]) || 1) * (offset[2] == "hour" ? 60 : 1)
        : Number(routine.delay);
    let fixed = after && !offset && routine[meal + "Fixed"];
    if (fixed) {
      time = fixed;
      why = "Usual time after " + meal;
      if (date && routine[meal] && fixed < routine[meal])
        date = plusDays(date, 1);
    } else if (routine[meal]) {
      let value = minutes(routine[meal]) + (after ? delay : 0);
      if (date && value >= 1440)
        date = plusDays(date, Math.floor(value / 1440));
      time = clock(value);
      why = after
        ? delay + " minutes after your " + niceTime(routine[meal]) + " " + meal
        : "Your usual " + meal + " time";
    }
  }
  return {
    zone: unknown ? "" : zone,
    date,
    time,
    duration,
    meal: exact ? "" : meal,
    why,
    unknown,
    named,
  };
}
function preset(city) {
  let india = city[4] == "IN",
    us = city[4] == "US";
  return {
    city: city.slice(0, 5),
    zone: city[3],
    lunch: india ? "14:00" : us ? "13:00" : "",
    dinner: india ? "20:30" : us ? "19:00" : "",
    delay: 30,
  };
}
