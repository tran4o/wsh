import { createServer } from 'http';
import { Server } from 'socket.io';
import config from './config.js';
import { EVENT, EmitQueue, BufferQueue } from './utils.js';

export const startServer = (args) => {
  const port = args?.length ? parseInt(args[0]) || config.serverPort : config.serverPort;
  const server = createServer();
  const io = new Server(server);
  const clients = new Map();
  const conns = new Map();
  const eq = new EmitQueue();

  io.on('connection', (sock) => {
    const cleanup = () => {
      if (!sock.clientCode) return;
      for (const [k, c] of conns) {
        if (c.code === sock.clientCode) {
          eq.emit(c.sock, EVENT.CLIENT_DISCONNECT, { channel: c.ch });
          conns.delete(k);
        }
      }
    };

    sock.on('disconnect', cleanup);

    sock.on(EVENT.WSH_CONNECT, ({ channel: ch, code }, ack) => {
      if (!ch || !code) return ack();
      
      const cli = clients.get(code);
      if (!cli) {
        console.error(`Client ${code} not registered`);
        const c = conns.get(ch);
        if (c) eq.emit(c.sock, EVENT.CLIENT_DISCONNECT, { channel: ch });
        return ack();
      }

      conns.set(ch, { sock, fwd: cli, ch, code });
      eq.emit(cli.sock, EVENT.WSH_CONNECT, { channel: ch });
      ack();
    });

    sock.on(EVENT.WSH_DISCONNECT, ({ channel }, ack) => {
      try {
        const c = conns.get(channel);
        const cli = clients.get(c?.code);
        if (cli) eq.emit(cli.sock, EVENT.WSH_DISCONNECT, { channel });
      } finally {
        ack();
      }
    });

    sock.on(EVENT.WSH_DATA, ({ channel, data }, ack) => {
      try {
        const c = conns.get(channel);
        const cli = clients.get(c?.code);
        if (!c || !cli) return;

        c.dq ??= new BufferQueue((chunk, done) =>
          eq.emit(cli.sock, EVENT.WSH_DATA, { channel: c.ch, data: chunk }, done));
        c.dq.append(data);
      } finally {
        ack();
      }
    });

    sock.on(EVENT.CLIENT_REGISTER, ({ code }, ack) => {
      try {
        if (!code) return;
        sock.clientCode = code;
        clients.set(code, { sock, code });
        console.log(`Client registered: ${code}`);
      } finally {
        ack();
      }
    });

    sock.on(EVENT.CLIENT_DISCONNECT, ({ channel }, ack) => {
      try {
        const c = conns.get(channel);
        if (c) {
          eq.emit(c.sock, EVENT.CLIENT_DISCONNECT, { channel });
          conns.delete(channel);
        }
      } finally {
        ack();
      }
    });

    sock.on(EVENT.CLIENT_DATA, ({ channel, data }, ack) => {
      try {
        const c = conns.get(channel);
        if (!c) return;

        c.cdq ??= new BufferQueue((chunk, done) =>
          eq.emit(c.sock, EVENT.CLIENT_DATA, { channel: c.ch, data: chunk }, done));
        c.cdq.append(data);
      } finally {
        ack();
      }
    });
  });

  server.listen(port, () => console.log(`WSH Server on :${port}`));
};
