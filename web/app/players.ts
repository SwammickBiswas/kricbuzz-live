// Fixed simulation squads. Slots 7–11 bowl. Preserve ordering for historical scores.
const squads: Record<string, string[]> = {
  IND: ['Rohit Sharma','Virat Kohli','Shubman Gill','Suryakumar Yadav','Rishabh Pant','Hardik Pandya','Ravindra Jadeja','Axar Patel','Kuldeep Yadav','Jasprit Bumrah','Arshdeep Singh'],
  AUS: ['Travis Head','David Warner','Steve Smith','Glenn Maxwell','Marcus Stoinis','Tim David','Matthew Short','Pat Cummins','Mitchell Starc','Adam Zampa','Josh Hazlewood'],
  ENG: ['Phil Salt','Jos Buttler','Harry Brook','Ben Duckett','Liam Livingstone','Jamie Smith','Sam Curran','Chris Woakes','Adil Rashid','Jofra Archer','Mark Wood'],
  NZ: ['Devon Conway','Finn Allen','Kane Williamson','Daryl Mitchell','Glenn Phillips','Tom Latham','Mitchell Santner','Ish Sodhi','Matt Henry','Lockie Ferguson','Trent Boult'],
  SA: ['Quinton de Kock','Reeza Hendricks','Aiden Markram','Heinrich Klaasen','David Miller','Tristan Stubbs','Marco Jansen','Keshav Maharaj','Kagiso Rabada','Anrich Nortje','Lungi Ngidi'],
  PAK: ['Babar Azam','Mohammad Rizwan','Fakhar Zaman','Salman Ali Agha','Iftikhar Ahmed','Azam Khan','Shadab Khan','Imad Wasim','Shaheen Afridi','Naseem Shah','Haris Rauf'],
  SL: ['Pathum Nissanka','Kusal Mendis','Kusal Perera','Charith Asalanka','Kamindu Mendis','Dasun Shanaka','Wanindu Hasaranga','Maheesh Theekshana','Matheesha Pathirana','Dushmantha Chameera','Dilshan Madushanka'],
  BAN: ['Litton Das','Tanzid Hasan','Najmul Hossain Shanto','Towhid Hridoy','Mahmudullah','Jaker Ali','Shakib Al Hasan','Mehidy Hasan Miraz','Taskin Ahmed','Mustafizur Rahman','Rishad Hossain'],
  AFG: ['Rahmanullah Gurbaz','Ibrahim Zadran','Hazratullah Zazai','Azmatullah Omarzai','Najibullah Zadran','Gulbadin Naib','Mohammad Nabi','Rashid Khan','Noor Ahmad','Naveen-ul-Haq','Fazalhaq Farooqi'],
  IRE: ['Paul Stirling','Andy Balbirnie','Harry Tector','Lorcan Tucker','Curtis Campher','George Dockrell','Gareth Delany','Mark Adair','Josh Little','Barry McCarthy','Ben White'],
  ZIM: ['Wessly Madhevere','Tadiwanashe Marumani','Dion Myers','Sean Williams','Ryan Burl','Clive Madande','Sikandar Raza','Luke Jongwe','Richard Ngarava','Blessing Muzarabani','Tendai Chatara'],
};

const byId = new Map<string,string>();
const byName = new Map<string,string>();
for (const [team, players] of Object.entries(squads)) {
  players.forEach((name, index) => {
    const id = team + '-' + (index + 1);
    byId.set(id, name);
    byName.set(name.toLowerCase(), id);
  });
}

export function playerText(text: string | null | undefined) {
  return (text ?? '').replace(/\b([A-Z]{2,3})(?:-|\s+Player\s+)(1[01]|[1-9])\b/gi,
    (raw, team: string, slot: string) => byId.get(team.toUpperCase() + '-' + slot) ?? raw);
}

export function playerLabel(p: {id?: string; name?: string}) {
  const label = p.name || p.id || '';
  return playerText(label);
}

// Send known full names in the same format the analyst sees in the match snapshot.
const pattern = new RegExp('\\b(' + [...byName.keys()].map(name =>
  name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'gi');
export function playerQuestion(text: string) {
  return text.replace(pattern, name => byName.get(name.toLowerCase()) ?? name);
}
