const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  vm = require("node:vm");
const code = fs.readFileSync(__dirname + "/../web/time.js", "utf8");
const { detect, resolvePhrase, preset, possible } = vm.runInNewContext(
  code + ";({detect,resolvePhrase,preset,possible})",
);
const m = preset(["Mumbai", "Maharashtra", "India", "Asia/Kolkata", "IN"]),
  ny = preset(["New York", "", "USA", "America/New_York", "US"]);
const anchor = Date.parse("2026-12-23T12:00Z");
const resolve = (phrase, r = m) => resolvePhrase(phrase, anchor, r);
let count = 0;
for (let [s, t, r] of [
  ["after lunch tomorrow", "14:30", m],
  ["after lunch tomorrow", "13:30", ny],
  ["after lunch tomorrow", "12:45", { ...m, lunch: "12:15" }],
  ["after dinner tomorrow", "21:00", m],
  ["after dinner tomorrow", "19:30", ny],
  ["after lunch tomorrow", "15:35", { ...m, lunchFixed: "15:35" }],
  ["an hour after lunch tomorrow", "15:00", { ...m, lunchFixed: "15:35" }],
  ["after lunch tomorrow at 2 PM", "14:00", m],
  ["Tomorrow at two. Actually, make that four in the afternoon.", "16:00", m],
  ["tomorrow at two", "", m],
  ["tomorrow at 2 PM", "14:00", null],
  ["Friday from 3 to 4 PM", "15:00", m],
  ["after dinner tomorrow", "00:20", { ...m, dinner: "23:50" }],
]) {
  assert.equal(resolve(s, r).time, t, s);
  count++;
}
assert.equal(
  resolve("after dinner tomorrow", { ...m, dinner: "23:50" }).date,
  "2026-12-25",
);
assert.equal(resolve("Friday from 3 to 4 PM").duration, 60);
assert.equal(possible("2026-11-01T01:30", ny.zone).length, 2);
assert.equal(possible("2026-03-08T02:30", ny.zone).length, 0);
for (let s of [
  "Don't remind me about the demo tomorrow",
  "I was going to call yesterday at two",
  "Arun will send it tomorrow.",
  "Maybe next week",
])
  assert.equal(detect(s).length, 0, s);
assert.equal(
  detect("I’ll send Priya the draft after lunch tomorrow.")[0].title,
  "Send Priya the draft",
);
assert.equal(detect("The demo is Friday from 3 to 4 PM.")[0].title, "Demo");
console.log(count + 10, "checks passed");
