"use strict";

const fs = require("node:fs");
const path = require("node:path");
const root = process.cwd();
const changes = new Map();
const warnings = [];

function file(relative, optional = false) {
  if (changes.has(relative)) return changes.get(relative);
  const full = path.join(root, relative);
  if (!fs.existsSync(full)) {
    if (optional) return null;
    throw new Error("Missing " + relative + ". Run from the Kricbuzz repository root.");
  }
  const raw = fs.readFileSync(full, "utf8");
  const entry = { full, raw, text: raw.replace(/\r\n/g, "\n"), crlf: raw.includes("\r\n") };
  changes.set(relative, entry);
  return entry;
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Match equivalent token sequences despite formatting, preserving text inside strings.
// Parenthesized single-argument arrows are also accepted.
function flexiblePattern(fragment) {
  const tokens = fragment.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[\w$]+|[^\s]/gu) || [];
  const patterns = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^[A-Za-z_$][\w$]*$/.test(token) && tokens[i+1] === "=" && tokens[i+2] === ">") {
      const name = escapeRegex(token);
      patterns.push("(?:" + name + "|\\(\\s*" + name + "\\s*\\))");
    } else {
      patterns.push(escapeRegex(token));
    }
  }
  return new RegExp(patterns.join("\\s*"), "gu");
}

function matches(text, fragment) {
  return [...text.matchAll(flexiblePattern(fragment))];
}

function change(relative, before, after, optional = false) {
  const entry = file(relative, optional);
  if (!entry) return;
  if (entry.text.includes(after) || matches(entry.text, after).length) return;
  const exact = entry.text.indexOf(before);
  if (exact >= 0 && entry.text.indexOf(before, exact + before.length) === -1) {
    entry.text = entry.text.slice(0, exact) + after + entry.text.slice(exact + before.length);
    return;
  }
  const found = matches(entry.text, before);
  if (found.length === 1) {
    const hit = found[0];
    entry.text = entry.text.slice(0, hit.index) + after.trim() + entry.text.slice(hit.index + hit[0].length);
    return;
  }
  if (optional) {
    warnings.push("Review manually: " + relative + " (expected text not found uniquely)");
    return;
  }
  throw new Error("Unexpected source in " + relative + ": expected " + before.slice(0, 110));
}

function partialTab(relative) {
  const entry = file(relative);
  // Only edit the tabs array, do not replace unrelated labels elsewhere in the page.
  const candidates = [...entry.text.matchAll(/\bconst\s+tabs\s*=\s*\[[\s\S]{0,300}?["']Correct["']\s*,/g)];
  if (candidates.length !== 1) {
    throw new Error("Unexpected prediction tabs in " + relative + ". Send the const tabs declaration.");
  }
  const hit = candidates[0];
  const at = hit.index + hit[0].length;
  const tail = entry.text.slice(at);
  if (/^\s*["']Partial["']\s*,/.test(tail)) return;
  const quote = hit[0].match(/(["'])Correct\1/)[1];
  const whitespace = tail.match(/^\s*/)[0];
  entry.text = entry.text.slice(0, at) + whitespace + quote + "Partial" + quote + "," + tail;
}

function partialStyle(relative) {
  const entry = file(relative);
  if (/data-outcome\s*=\s*["']?Partial["']?/.test(entry.text)) return;
  if (!/data-outcome\s*=\s*["']?Incorrect["']?/.test(entry.text))
    throw new Error("Unexpected prediction history styles in " + relative);
  entry.text += "\n.pp-item [data-outcome=Partial]{color:#87530a;background:#fff3d5}\n";
}

try {
  // All required edits are checked in memory before any source file is written.
  const rules = "services/apps/prediction-service/src/rules.ts";
  change(rules,
    "WHEN p.bucket::text=CASE WHEN o.runs<=5 THEN '0-5' WHEN o.runs<=10 THEN '6-10' ELSE '11+' END THEN 10 ELSE 0 END",
    "WHEN p.bucket::text=CASE WHEN o.runs<=5 THEN '0-5' WHEN o.runs<=10 THEN '6-10' ELSE '11+' END THEN 10\nWHEN p.bucket::text='6-10' OR o.runs BETWEEN 6 AND 10 THEN 3 ELSE 0 END");
  change("services/apps/prediction-service/src/main.ts",
    "FILTER(WHERE points>0)::int correct",
    "FILTER(WHERE points=10)::int correct");

  const model = "web/app/components/picks/model.ts";
  change(model,
    'p.points>0?"Correct":"Incorrect"',
    'p.points===10?"Correct":p.points===3?"Partial":"Incorrect"');
  change(model, "done.findIndex(p=>p.points===0)", "done.findIndex(p=>p.points!==10)");
  change(model, "if(p.points!>0) hits++;", "if(p.points===10) hits++;");
  change(model,
    "[null,10,10,10,0,10,0,0,10,0,10,0]",
    "[null,10,10,10,3,10,3,3,10,3,10,0]");

  const history = "web/app/(site)/predictions/page.tsx";
  partialTab(history);
  change(history, "x=>x.p.points!>0", "x=>x.p.points===10");
  partialStyle("web/app/(site)/predictions/picks.css");

  const profile = "web/app/(site)/profile/page.tsx";
  change(profile, "v=>v.p.points!>0", "v=>v.p.points===10");
  change(profile, "const {streak,trend}=summary(rows);", "const {streak,trend,pts,hits}=summary(rows);");
  change(profile, "demo?{points:60,settled:11,correct:6}:stats.data", "demo?{points:pts,settled:trend.length,correct:hits}:stats.data");
  change("web/app/components/rankings/model.ts",
    'r.points > 0 ? "First hit" : "On the board"',
    'r.points > 0 ? "Points earned" : "On the board"');
  change("web/app/components/picks/windows.tsx",
    "Pick before the first ball. Earn 10 points for a hit.",
    "Pick before the first ball. Earn 10 points for an exact pick, 3 for an adjacent range.");
  change("web/app/components/prediction.tsx",
    '<span className="points push">+10 pts</span>',
    '<span className="points push">Up to 10 pts</span>');
  change("web/app/components/prediction.tsx",
    '      <div className="options">',
    '      <p className="pick-scoring">Exact: +10 · Adjacent: +3 · Miss: 0</p>\n      <div className="options">');
  change("services/prediction-live.cjs",
    "Correct picks earn 10 points.",
    "Exact picks earn 10 points; adjacent picks earn 3.",
    true);

  const tests = "services/prediction.test.cjs";
  const fixture = file(tests);
  // The current window SQL uses predictionClosesAt. Keep the isolated fixture schema in sync.
  if (!fixture.text.includes('"predictionClosesAt"')) {
    change(tests, '"lockedAt" timestamp,runs int,"endedAt" timestamp);',
      '"lockedAt" timestamp,runs int,"endedAt" timestamp,"predictionClosesAt" timestamptz);');
  }
  change(tests,
    "      [5, 0, '11+', 0],\n      [6, 2, '0-5', null],",
    "      [5, 0, '11+', 0],\n      [6, 11, '0-5', 0],\n      [7, 5, '6-10', 3],\n      [8, 6, '0-5', 3],\n      [9, 10, '11+', 3],\n      [10, 11, '6-10', 3],\n      [11, 2, '0-5', null],");

  // Update the recent documentation versions, if present. Recorded historical results remain unchanged.
  change("README.md",
    "A correct settled prediction earns **10 points**; an incorrect prediction earns **0 points**.",
    "An exact settled prediction earns **10 points**, an adjacent bucket earns **3 points**, and a non-adjacent miss earns **0 points**. Accuracy counts exact picks only. Previously settled historical results retain their original points.",
    true);
  change("ARCHITECTURE.md",
    "COMPLETE --> [*]: Settle 10 or 0 points",
    "COMPLETE --> [*]: Settle 10, 3 or 0 points",
    true);
  change("ARCHITECTURE.md",
    "Correct picks receive 10 points; wrong picks receive 0.",
    "Exact picks receive 10 points, adjacent buckets receive 3, and non-adjacent misses receive 0. Accuracy and streaks count exact picks only. Historical settled picks retain their original points.",
    true);

  const pending = [...changes].filter(([, e]) => e.text !== e.raw.replace(/\r\n/g, "\n"));
  for (const [relative, e] of pending) {
    fs.writeFileSync(e.full, e.crlf ? e.text.replace(/\n/g, "\r\n") : e.text, "utf8");
    console.log("Updated " + relative);
  }
  if (!pending.length) console.log("Already installed; no changes needed.");
  console.log("M4 adjacent scoring installed. No database migration or historical rescore was run.");
  for (const warning of warnings) console.warn(warning);
} catch (error) {
  console.error("Installation stopped:", error.message);
  process.exitCode = 1;
}
