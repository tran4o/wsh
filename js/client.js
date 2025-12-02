import { connect } from 'socket.io-client';
import { Socket } from 'net';
import config from './config.js';
import { EVENT, EmitQueue, BufferQueue } from './utils.js';

const BUFFER_SIZE = 4 * 1024 * 1024; // 4MB

const createLocalConn = (onReady) => {
  const sock = new Socket();
  sock.connect(config.targetPort, config.targetHost, onReady);
  return sock;
};

export const startClient = (args) => {
  const code = args?.length ? args.shift() : 'DEF';
  const url = args?.length ? `http://${args.shift()}` : `http://${config.serverUrl}`;

  console.log(`Connecting as client '${code}' to ${url}`);

  const sock = connect(url);
  const locals = new Map();
  const eq = new EmitQueue();

  sock.on('connect_error', () => console.log('Connection error'));
  sock.on('reconnect_failed', () => console.log('Reconnect failed'));

  sock.on(EVENT.WSH_CONNECT, ({ channel: ch }, ack) => {
    const local = createLocalConn(() => {
      local.channel = ch;
      locals.set(ch, local);

      const dq = new BufferQueue(
        (chunk, done) => eq.emit(sock, EVENT.CLIENT_DATA, { data: chunk, channel: ch }, done),
        local,
        BUFFER_SIZE
      );

      local.on('data', (chunk) => dq.append(chunk));

      const cleanup = () => {
        if (!locals.has(ch)) return;
        eq.emit(sock, EVENT.CLIENT_DISCONNECT, { channel: ch });
        locals.delete(ch);
      };

      local.on('close', cleanup);
      local.on('error', (err) => {
        console.error('Socket error:', err);
        cleanup();
      });

      ack();
    });
  });

  sock.on(EVENT.WSH_DISCONNECT, ({ channel }, ack) => {
    try {
      const local = locals.get(channel);
      if (local) {
        locals.delete(channel);
        local.destroy();
      }
    } finally {
      ack();
    }
  });

  sock.on(EVENT.WSH_DATA, ({ channel, data }, ack) => {
    try {
      const local = locals.get(channel);
      if (!local) return;

      local._wq ??= new BufferQueue((chunk, done) => local.write(chunk, done));
      local._wq.append(data);
    } finally {
      ack();
    }
  });

  sock.on('connect', () => {
    console.log('Socket connected');
    eq.emit(sock, EVENT.CLIENT_REGISTER, { code });
  });

  sock.on('disconnect', () => {
    console.log('Socket disconnected');
    locals.forEach(s => s.destroy());
    locals.clear();
  });
};
