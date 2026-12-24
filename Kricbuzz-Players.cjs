const roster =
  "// Fixed simulation squads. Slots 7\u201311 bowl. Preserve ordering for historical scores.\nconst squads: Record<string, string[]> = {\n  IND: ['Rohit Sharma','Virat Kohli','Shubman Gill','Suryakumar Yadav','Rishabh Pant','Hardik Pandya','Ravindra Jadeja','Axar Patel','Kuldeep Yadav','Jasprit Bumrah','Arshdeep Singh'],\n  AUS: ['Travis Head','David Warner','Steve Smith','Glenn Maxwell','Marcus Stoinis','Tim David','Matthew Short','Pat Cummins','Mitchell Starc','Adam Zampa','Josh Hazlewood'],\n  ENG: ['Phil Salt','Jos Buttler','Harry Brook','Ben Duckett','Liam Livingstone','Jamie Smith','Sam Curran','Chris Woakes','Adil Rashid','Jofra Archer','Mark Wood'],\n  NZ: ['Devon Conway','Finn Allen','Kane Williamson','Daryl Mitchell','Glenn Phillips','Tom Latham','Mitchell Santner','Ish Sodhi','Matt Henry','Lockie Ferguson','Trent Boult'],\n  SA: ['Quinton de Kock','Reeza Hendricks','Aiden Markram','Heinrich Klaasen','David Miller','Tristan Stubbs','Marco Jansen','Keshav Maharaj','Kagiso Rabada','Anrich Nortje','Lungi Ngidi'],\n  PAK: ['Babar Azam','Mohammad Rizwan','Fakhar Zaman','Salman Ali Agha','Iftikhar Ahmed','Azam Khan','Shadab Khan','Imad Wasim','Shaheen Afridi','Naseem Shah','Haris Rauf'],\n  SL: ['Pathum Nissanka','Kusal Mendis','Kusal Perera','Charith Asalanka','Kamindu Mendis','Dasun Shanaka','Wanindu Hasaranga','Maheesh Theekshana','Matheesha Pathirana','Dushmantha Chameera','Dilshan Madushanka'],\n  BAN: ['Litton Das','Tanzid Hasan','Najmul Hossain Shanto','Towhid Hridoy','Mahmudullah','Jaker Ali','Shakib Al Hasan','Mehidy Hasan Miraz','Taskin Ahmed','Mustafizur Rahman','Rishad Hossain'],\n  AFG: ['Rahmanullah Gurbaz','Ibrahim Zadran','Hazratullah Zazai','Azmatullah Omarzai','Najibullah Zadran','Gulbadin Naib','Mohammad Nabi','Rashid Khan','Noor Ahmad','Naveen-ul-Haq','Fazalhaq Farooqi'],\n  IRE: ['Paul Stirling','Andy Balbirnie','Harry Tector','Lorcan Tucker','Curtis Campher','George Dockrell','Gareth Delany','Mark Adair','Josh Little','Barry McCarthy','Ben White'],\n  ZIM: ['Wessly Madhevere','Tadiwanashe Marumani','Dion Myers','Sean Williams','Ryan Burl','Clive Madande','Sikandar Raza','Luke Jongwe','Richard Ngarava','Blessing Muzarabani','Tendai Chatara'],\n};\n\nconst byId = new Map<string,string>();\nconst byName = new Map<string,string>();\nfor (const [team, players] of Object.entries(squads)) {\n  players.forEach((name, index) => {\n    const id = team + '-' + (index + 1);\n    byId.set(id, name);\n    byName.set(name.toLowerCase(), id);\n  });\n}\n\nexport function playerText(text: string | null | undefined) {\n  return (text ?? '').replace(/\\b([A-Z]{2,3})(?:-|\\s+Player\\s+)(1[01]|[1-9])\\b/gi,\n    (raw, team: string, slot: string) => byId.get(team.toUpperCase() + '-' + slot) ?? raw);\n}\n\nexport function playerLabel(p: {id?: string; name?: string}) {\n  const label = p.name || p.id || '';\n  return playerText(label);\n}\n\n// Send known full names in the same format the analyst sees in the match snapshot.\nconst pattern = new RegExp('\\\\b(' + [...byName.keys()].map(name =>\n  name.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')).join('|') + ')\\\\b', 'gi');\nexport function playerQuestion(text: string) {\n  return text.replace(pattern, name => byName.get(name.toLowerCase()) ?? name);\n}\n";
const fs = require("node:fs");
const root = "web/app/",
  target = root + "players.ts";
if (fs.existsSync(target))
  throw Error("players.ts already exists. No files changed.");
const edits = [];
function component(name, imports, changes) {
  const path = root + "components/" + name + ".tsx";
  const original = fs.readFileSync(path, "utf8");
  let text = original;
  for (const [re, replacement, count = 1] of changes) {
    if ((text.match(re) || []).length !== count)
      throw Error(
        "Unexpected source in " +
          path +
          " near " +
          re +
          ". No changes written.",
      );
    text = text.replace(re, replacement);
  }
  const idx = text.indexOf("import ");
  if (idx < 0) throw Error(path);
  const prefix = name.includes("/") ? "../../" : "../";
  text =
    text.slice(0, idx) +
    "import { " +
    imports +
    ' } from "' +
    prefix +
    'players";' +
    (original.includes("\r\n") ? "\r\n" : "\n") +
    text.slice(idx);
  edits.push({ path, original, text });
}
component("scorecard", "playerLabel", [
  [/\[\s*p\.name\s*,/g, "[playerLabel(p),", 2],
]);
component("centre/arena", "playerLabel", [
  [/\{\s*p\.name\s*\}/g, "{playerLabel(p)}"],
  [/\{\s*bowler\.name\s*\}/g, "{playerLabel(bowler)}"],
]);
component("commentary", "playerText", [
  [/\{feed\.data\.summary\.text\}/g, "{playerText(feed.data.summary.text)}"],
  [/\{b\.bowler\}/g, "{playerText(b.bowler)}"],
  [/\{b\.batter\}/g, "{playerText(b.batter)}"],
  [
    /\{(feed\.data\?\.balls\?\.find\([\s\S]*?b\.runs\s*\+\s*["'] runs["']\))\s*\}/g,
    "{playerText($1)}",
  ],
]);
component("conversation", "playerQuestion, playerText", [
  [
    /ai\s*\?\s*p\.question\s*:\s*p\.author/g,
    "ai ? playerText(p.question) : p.author",
  ],
  [/ai\s*\?\s*p\.answer\s*:\s*p\.text/g, "ai ? playerText(p.answer) : p.text"],
  [/\{\s*question:\s*text\s*\}/g, "{ question: playerQuestion(text) }"],
]);
let saved = [];
fs.writeFileSync(target, roster, { flag: "wx" });
try {
  for (const e of edits) {
    saved.push(e);
    fs.writeFileSync(e.path, e.text);
  }
} catch (e) {
  for (const item of saved) fs.writeFileSync(item.path, item.original);
  fs.unlinkSync(target);
  throw e;
}
console.log("Added 121 simulation names and updated four web components.");
