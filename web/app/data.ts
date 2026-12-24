export const teams: Record<string, string[]> = {
  IND: ["India", "in"],
  AUS: ["Australia", "au"],
  ENG: ["England", "gb-eng"],
  NZ: ["New Zealand", "nz"],
  SA: ["South Africa", "za"],
  PAK: ["Pakistan", "pk"],
  SL: ["Sri Lanka", "lk"],
  BAN: ["Bangladesh", "bd"],
  AFG: ["Afghanistan", "af"],
  IRE: ["Ireland", "ie"],
  ZIM: ["Zimbabwe", "zw"],
};
export const samples = [
  ["demo", "IND", "AUS", 168, 4, "17.0", 186, 8],
  ["eng-nz", "ENG", "NZ", 94, 2, "10.3", null, 0],
  ["sa-pak", "SA", "PAK", 134, 6, "16.2", 161, 7],
].map(([id, a, b, r, w, o, t, k]: any) => ({
  id,
  teams: [a, b],
  cycleId: 1,
  innings: t ? 2 : 1,
  battingTeam: t ? b : a,
  oversLimit: 20,
  lastSeq: 120,
  status: "LIVE",
  firstWickets: k,
  score: {
    runs: r,
    wickets: w,
    overs: o,
    runRate: ((r * 6) / (parseInt(o) * 6 + Number(o.at(-1)))).toFixed(2),
    remaining: 120 - parseInt(o) * 6 - Number(o.at(-1)),
    target: t,
    needed: t ? t - r : null,
  },
}));
export const names: Record<string, string[]> = {
  IND: [
    "Rohit Sharma",
    "Shubman Gill",
    "Virat Kohli",
    "Rishabh Pant",
    "Hardik Pandya",
    "Ravindra Jadeja",
  ],
  AUS: [
    "Travis Head",
    "David Warner",
    "Steve Smith",
    "Glenn Maxwell",
    "Marcus Stoinis",
    "Tim David",
  ],
  ENG: ["Phil Salt", "Jos Buttler", "Harry Brook", "Ben Duckett"],
  NZ: ["Trent Boult", "Lockie Ferguson"],
  SA: ["Kagiso Rabada", "Lungi Ngidi"],
  PAK: [
    "Babar Azam",
    "Mohammad Rizwan",
    "Fakhar Zaman",
    "Salman Ali",
    "Iftikhar Ahmed",
    "Shadab Khan",
    "Shaheen Afridi",
    "Naseem Shah",
  ],
};
export function example(m: any) {
  const a = m.battingTeam,
    b = m.teams.find((x: string) => x !== a),
    s = m.score,
    p = names[a],
    bowler = (
      { IND: "Jasprit Bumrah", NZ: "Trent Boult", SA: "Kagiso Rabada" } as any
    )[b];
  const cards = [
    ...(s.target
      ? [
          {
            battingTeam: b,
            runs: s.target - 1,
            wickets: m.firstWickets,
            overs: "20.0",
          },
        ]
      : []),
    {
      battingTeam: a,
      ...s,
      batters: p.map((name, i) => ({
        name,
        runs: Math.floor((s.runs * (i + 1) * 2) / (p.length * (p.length + 1))),
        balls: Math.ceil(
          ((parseInt(s.overs) * 6 + Number(s.overs.at(-1))) * (i + 1) * 2) /
            (p.length * (p.length + 1)),
        ),
      })),
      bowlers: [{ name: bowler, overs: "3.0", runs: 22, wickets: 1 }],
    },
  ];
  const balls = [4, 1, 0, 6, 2, 1, 0, 4, 1, 2, 0, 1].map((runs, i) => {
    const n = parseInt(s.overs) * 6 + Number(s.overs.at(-1)) - i,
      batter = p[p.length - 1 - (i % 3 ? 1 : 0)];
    return {
      seq: 120 - i,
      cycle: 1,
      innings: m.innings,
      over: Math.ceil(n / 6),
      runs,
      score: { overs: Math.floor(n / 6) + "." + (n % 6) },
      bowler,
      batter,
      commentary: [
        "Pierces the gap at extra cover! Beautiful timing and the ball races away to the rope.",
        "Tucked off the pads for a quick single.",
        "Tight line on off stump. Defended back down the pitch.",
        "Clears the front leg and launches it over long-on!",
        "Into the gap at deep midwicket. They push hard for two.",
        "A gentle push into the covers for one.",
      ][i % 6],
    };
  });
  return { scorecard: cards, balls };
}
