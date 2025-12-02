import { connect } from 'socket.io-client';
import { Socket } from 'net';
import config from './config.js';
import { queueEmit } from './queueEmit.js';
import { BufferQueue } from './BufferQueue.js';
import { EVENTS } from './events.js';

const BUFFER_SIZE = 4 * 1024 * 1024; // 4MB

const createLocalConnection = (onReady) => {
  const socket = new Socket();
  socket.connect(config.targetPort, config.targetHost, onReady);
  return socket;
};

export const startClient = (args) => {
  let code = 'DEF';
  if (args?.length) code = args.shift();

  let url = `http://${config.serverUrl}`;
  if (args?.length) url = `http://${args.shift()}`;

  console.log(`Connecting as client '${code}' to ${url}`);

  const socket = connect(url);
  const localSockets = {};

  socket.on('connect_error', () => {
    console.log('Connection error');
  });

  socket.on('reconnect_failed', () => {
    console.log('Reconnect failed');
  });

  socket.on(EVENTS.WSH_CONNECT, (data, ack) => {
    const { channel } = data;

    const localSocket = createLocalConnection(() => {
      localSocket.channel = channel;
      localSockets[channel] = localSocket;

      const dataQueue = new BufferQueue(
        (chunk, done) => {
          queueEmit(socket, EVENTS.CLIENT_DATA, { data: chunk, channel }, done);
        },
        localSocket,
        BUFFER_SIZE
      );

      localSocket.on('data', (chunk) => {
        dataQueue.append(chunk);
      });

      const cleanup = () => {
        if (!localSockets[channel]) return;
        queueEmit(socket, EVENTS.CLIENT_DISCONNECT, { channel });
        delete localSockets[channel];
      };

      localSocket.on('close', cleanup);
      localSocket.on('error', (err) => {
        console.error('Socket error:', err);
        cleanup();
      });

      ack();
    });
  });

  socket.on(EVENTS.WSH_DISCONNECT, (data, ack) => {
    try {
      const localSocket = localSockets[data.channel];
      if (!localSocket) return;
      
      delete localSockets[data.channel];
      localSocket.destroy();
    } finally {
      ack();
    }
  });

  socket.on(EVENTS.WSH_DATA, (data, ack) => {
    try {
      const localSocket = localSockets[data.channel];
      if (!localSocket) return;

      if (!localSocket._writeQueue) {
        localSocket._writeQueue = new BufferQueue((chunk, done) => {
          localSocket.write(chunk, done);
        });
      }

      localSocket._writeQueue.append(data.data);
    } finally {
      ack();
    }
  });

  socket.on('connect', () => {
    console.log('Socket connected');
    queueEmit(socket, EVENTS.CLIENT_REGISTER, { code });
  });

  socket.on('disconnect', () => {
    console.log('Socket disconnected');
    
    Object.values(localSockets).forEach(s => s.destroy());
    Object.keys(localSockets).forEach(k => delete localSockets[k]);
    
    delete socket._emitQueue;
    delete socket._taskQueue;
  });
};
