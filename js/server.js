import express from 'express';
import bodyParser from 'body-parser';
import compression from 'compression';
import { createServer } from 'http';
import { Server } from 'socket.io';
import config from './config.js';
import { queueEmit } from './queueEmit.js';

let clientSeq = 0;

const createDataBuffer = (socket) => ({
  socket,
  buffer: null,
  processing: false
});

const processDataBuffer = (state, channel, targetSocket, event) => {
  if (!state.buffer) {
    state.processing = false;
    return;
  }

  const data = state.buffer;
  state.buffer = null;

  queueEmit(targetSocket, event, { channel, data }, () => {
    if (state.buffer) {
      processDataBuffer(state, channel, targetSocket, event);
    } else {
      state.processing = false;
    }
  });
};

const appendToBuffer = (state, newData, channel, targetSocket, event) => {
  state.buffer = state.buffer 
    ? Buffer.concat([state.buffer, newData])
    : newData;

  if (!state.processing) {
    state.processing = true;
    processDataBuffer(state, channel, targetSocket, event);
  }
};

export const startServer = (args) => {
  let port = config.serverPort;
  if (args?.length) {
    const p = parseInt(args.shift());
    if (!isNaN(p)) port = p;
  }

  const app = express();
  const server = createServer(app);
  
  app.use(compression());
  app.use(bodyParser.json());
  app.use(bodyParser.urlencoded({ extended: true }));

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
        queueEmit(conn.socket, 'client-disconnect', 
          { channel: conn.channel });
        delete connections[k];
      });
    };

    socket.on('disconnect', cleanupConnections);

    socket.on('wsh-connect', (data, ack) => {
      const { channel, code } = data;
      if (!channel || !code) return ack();

      if (!clients[code]) {
        console.error(`Client ${code} not registered`);
        const conn = connections[channel];
        if (conn) {
          queueEmit(conn.socket, 'client-disconnect', { channel });
        }
        return ack();
      }

      connections[channel] = {
        socket,
        forwardTo: clients[code],
        channel,
        code
      };

      queueEmit(clients[code].socket, 'wsh-connect', { channel });
      ack();
    });

    socket.on('wsh-disconnect', (data, ack) => {
      try {
        const conn = connections[data.channel];
        if (!conn) return;

        const client = clients[conn.code];
        if (client) {
          queueEmit(client.socket, 'wsh-disconnect', 
            { channel: data.channel });
        }
      } finally {
        ack();
      }
    });

    socket.on('wsh-data', (data, ack) => {
      try {
        const conn = connections[data.channel];
        if (!conn) return;

        const client = clients[conn.code];
        if (!client) return;

        if (!conn.dataState) {
          conn.dataState = createDataBuffer();
        }

        appendToBuffer(conn.dataState, data.data, 
          conn.channel, client.socket, 'wsh-data');
      } finally {
        ack();
      }
    });

    socket.on('client-register', (data, ack) => {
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

    socket.on('client-disconnect', (data, ack) => {
      try {
        const { channel } = data;
        if (!channel) return;

        const conn = connections[channel];
        if (conn) {
          queueEmit(conn.socket, 'client-disconnect', { channel });
          delete connections[channel];
        }
      } finally {
        ack();
      }
    });

    socket.on('client-data', (data, ack) => {
      try {
        const conn = connections[data.channel];
        if (!conn) return;

        if (!conn.clientDataState) {
          conn.clientDataState = createDataBuffer();
        }

        appendToBuffer(conn.clientDataState, data.data,
          conn.channel, conn.socket, 'client-data');
      } finally {
        ack();
      }
    });
  });

  server.listen(port, () => {
    console.log(`WSH Server listening on port ${port}`);
  });
};
