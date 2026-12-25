// Only local listeners are allowed; no client-controlled upstream destinations.
export function realtimePorts(list?: string, fallback = '4004'): number[] {
  const parts = (list ?? fallback).split(',').map(p => p.trim());
  if (!parts.length || parts.some(p => !/^\d+$/.test(p) || Number(p) < 1 || Number(p) > 65535))
    throw Error('REALTIME_SERVICE_PORTS must be comma-separated TCP ports');
  const ports = parts.map(Number);
  if (new Set(ports).size !== ports.length) throw Error('Duplicate realtime port');
  return ports;
}

export function roundRobin(ports: readonly number[]): () => number {
  if (!ports.length) throw Error('No realtime upstreams configured');
  let next = 0;
  return () => {
    const port = ports[next];
    next = (next + 1) % ports.length;
    return port;
  };
}
