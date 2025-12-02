import { createServer } from 'http';
import { Server } from 'socket.io';
import config from './config.js';
import { queueEmit } from './queueEmit.js';
import { BufferQueue } from './BufferQueue.js';
import { EVENTS } from './events.js';

let clientSeq = 0;

export const startServer = (args) => {
  let port = config.serverPort;
  if (args?.length) {
    const p = parseInt(args.shift());
    if (!isNaN(p)) port = p;
  }

  const server = createServer();
  const io = new Server(server);
  const clients = {};
  const connections = {};

  io.on('connection', (socket) => {
    const cleanupConnections = () => {
      if (!socket.clientCode) return;

      const toDelete = Object.keys(connections)
        .filter(k => connections[k].code === socket.clientCode);

      toDelete.forEach(k => {
        const conn = connections[k];
        queueEmit(conn.socket, EVENTS.CLIENT_DISCONNECT, 
          { channel: conn.channel });
        delete connections[k];
      });
    };

    socket.on('disconnect', cleanupConnections);

    socket.on(EVENTS.WSH_CONNECT, (data, ack) => {
      const { channel, code } = data;
      if (!channel || !code) return ack();

      if (!clients[code]) {
        console.error(`Client ${code} not registered`);
        const conn = connections[channel];
        if (conn) {
          queueEmit(conn.socket, EVENTS.CLIENT_DISCONNECT, { channel });
        }
        return ack();
      }

      connections[channel] = {
        socket,
        forwardTo: clients[code],
        channel,
        code
      };

      queueEmit(clients[code].socket, EVENTS.WSH_CONNECT, { channel });
      ack();
    });

    socket.on(EVENTS.WSH_DISCONNECT, (data, ack) => {
      try {
        const conn = connections[data.channel];
        if (!conn) return;

        const client = clients[conn.code];
        if (client) {
          queueEmit(client.socket, EVENTS.WSH_DISCONNECT, 
            { channel: data.channel });
        }
      } finally {
        ack();
      }
    });

    socket.on(EVENTS.WSH_DATA, (data, ack) => {
      try {
        const conn = connections[data.channel];
        if (!conn) return;

        const client = clients[conn.code];
        if (!client) return;

        if (!conn.dataQueue) {
          conn.dataQueue = new BufferQueue((chunk, done) => {
            queueEmit(client.socket, EVENTS.WSH_DATA, 
              { channel: conn.channel, data: chunk }, done);
          });
        }

        conn.dataQueue.append(data.data);
      } finally {
        ack();
      }
    });

    socket.on(EVENTS.CLIENT_REGISTER, (data, ack) => {
      try {
        if (!data?.code) return;

        socket.clientCode = data.code;
        clients[data.code] = {
          socket,
          seq: clientSeq++,
          code: data.code
        };
        console.log(`Client registered: ${data.code}`);
      } finally {
        ack();
      }
    });

    socket.on(EVENTS.CLIENT_DISCONNECT, (data, ack) => {
      try {
        const { channel } = data;
        if (!channel) return;

        const conn = connections[channel];
        if (conn) {
          queueEmit(conn.socket, EVENTS.CLIENT_DISCONNECT, { channel });
          delete connections[channel];
        }
      } finally {
        ack();
      }
    });

    socket.on(EVENTS.CLIENT_DATA, (data, ack) => {
      try {
        const conn = connections[data.channel];
        if (!conn) return;

        if (!conn.clientDataQueue) {
          conn.clientDataQueue = new BufferQueue((chunk, done) => {
            queueEmit(conn.socket, EVENTS.CLIENT_DATA,
              { channel: conn.channel, data: chunk }, done);
          });
        }

        conn.clientDataQueue.append(data.data);
      } finally {
        ack();
      }
    });
  });

  server.listen(port, () => {
    console.log(`WSH Server listening on port ${port}`);
  });
};
