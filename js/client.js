import { connect } from 'socket.io-client';
import { Socket } from 'net';
import config from './config.js';
import { queueEmit } from './queueEmit.js';

const BUFFER_SIZE = 4 * 1024 * 1024; // 4MB

const createLocalConnection = (onReady) => {
  const socket = new Socket();
  socket.connect(config.targetPort, config.targetHost, onReady);
  return socket;
};

const createDataBuffer = () => ({
  buffer: null,
  processing: false
});

const processBuffer = (state, socket, channel, emitFn) => {
  if (!state.buffer) {
    state.processing = false;
    return;
  }

  const data = state.buffer;
  state.buffer = null;

  emitFn(data, () => {
    if (state.buffer) {
      processBuffer(state, socket, channel, emitFn);
    } else {
      state.processing = false;
      socket?.resume?.();
    }
  });
};

const appendBuffer = (state, newData, size, socket, channel, emitFn) => {
  state.buffer = state.buffer
    ? Buffer.concat([state.buffer, newData])
    : newData;

  if (state.buffer.length > size) {
    socket?.pause?.();
  }

  if (!state.processing) {
    state.processing = true;
    processBuffer(state, socket, channel, emitFn);
  }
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

  socket.on('wsh-connect', (data, ack) => {
    const { channel } = data;

    const localSocket = createLocalConnection(() => {
      localSocket.channel = channel;
      localSockets[channel] = localSocket;

      const dataState = createDataBuffer();

      localSocket.on('data', (chunk) => {
        appendBuffer(
          dataState,
          chunk,
          BUFFER_SIZE,
          localSocket,
          channel,
          (data, done) => {
            queueEmit(socket, 'client-data', { data, channel }, done);
          }
        );
      });

      const cleanup = () => {
        if (!localSockets[channel]) return;
        queueEmit(socket, 'client-disconnect', { channel });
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

  socket.on('wsh-disconnect', (data, ack) => {
    try {
      const localSocket = localSockets[data.channel];
      if (!localSocket) return;
      
      delete localSockets[data.channel];
      localSocket.destroy();
    } finally {
      ack();
    }
  });

  socket.on('wsh-data', (data, ack) => {
    try {
      const localSocket = localSockets[data.channel];
      if (!localSocket) return;

      if (!localSocket._writeState) {
        localSocket._writeState = createDataBuffer();
      }

      appendBuffer(
        localSocket._writeState,
        data.data,
        BUFFER_SIZE,
        null,
        data.channel,
        (chunk, done) => {
          localSocket.write(chunk, done);
        }
      );
    } finally {
      ack();
    }
  });

  socket.on('connect', () => {
    console.log('Socket connected');
    queueEmit(socket, 'client-register', { code });
  });

  socket.on('disconnect', () => {
    console.log('Socket disconnected');
    
    Object.values(localSockets).forEach(s => s.destroy());
    Object.keys(localSockets).forEach(k => delete localSockets[k]);
    
    delete socket._emitQueue;
    delete socket._taskQueue;
  });
};
