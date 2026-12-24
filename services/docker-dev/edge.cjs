// Forward raw TCP, including WebSocket upgrades, to the shared loopback listeners.
const net = require('node:net');
for (const port of [4000, 4001]) {
  net
    .createServer((client) => {
      const upstream = net.connect(port, '127.0.0.1');
      const close = () => {
        client.destroy();
        upstream.destroy();
      };
      for (const socket of [client, upstream]) {
        socket.on('error', close);
        socket.on('close', close);
      }
      client.pipe(upstream).pipe(client);
    })
    .listen(port + 10000, '0.0.0.0');
}
