const ranges = {
  ballMs: [1000, 60000],
  windowMs: [5000, 15000],
  inningsMs: [1000, 600000],
  breakMs: [1000, 3600000],
} as const;
export type Config = Partial<Record<keyof typeof ranges, number>> & {
  repeat?: boolean;
};
export function config(raw: Record<string, unknown>): Config {
  const out: Config = {};
  for (const [name, v] of Object.entries(raw)) {
    if (name === 'repeat' && typeof v === 'boolean') {
      out.repeat = v;
      continue;
    }
    if (!Object.hasOwn(ranges, name)) throw Error('Unknown setting ' + name);
    const key = name as keyof typeof ranges;
    const [lo, hi] = ranges[key];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi)
      throw Error(name + ' must be ' + lo + '–' + hi);
    out[key] = v;
  }
  return out;
}
export function fixture(raw: Record<string, unknown>) {
  const { id, teamA, teamB, overs = 20, startAt, ...rest } = raw;
  if (typeof id !== 'string' || !/^[-a-z0-9_]{1,48}$/.test(id))
    throw Error('Use a lowercase match ID');
  if (
    typeof teamA !== 'string' ||
    typeof teamB !== 'string' ||
    ![teamA, teamB].every((t) => /^[A-Z]{2,8}$/.test(t)) ||
    teamA === teamB
  )
    throw Error('Provide two different uppercase team codes');
  if (
    typeof overs !== 'number' ||
    !Number.isInteger(overs) ||
    overs < 1 ||
    overs > 20
  )
    throw Error('Overs must be 1–20');
  if (
    startAt !== undefined &&
    (typeof startAt !== 'string' ||
      !Number.isFinite(Date.parse(startAt)) ||
      !/(Z|[+-]\d\d:\d\d)$/.test(startAt))
  )
    throw Error('Use an ISO date with timezone');
  return { id, teamA, teamB, overs, startAt, settings: config(rest) };
}
export function nextStatus(current: string, action: string) {
  if (action === 'pause' && current === 'RUNNING') return 'PAUSED';
  if (
    (action === 'resume' && current === 'PAUSED') ||
    (action === 'start' && ['STOPPED', 'FINISHED'].includes(current))
  )
    return 'RUNNING';
  if (action === 'stop' && ['PAUSED', 'RUNNING'].includes(current))
    return 'STOPPED';
  throw Error('Invalid simulation transition');
}
