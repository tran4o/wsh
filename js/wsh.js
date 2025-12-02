#!/usr/bin/env node

import { connect } from 'socket.io-client';
import { createServer, Socket } from 'net';
import { spawn } from 'child_process';
import freeport from 'freeport';
import config from './config.js';
import { startServer } from './server.js';
import { startClient } from './client.js';
import { queueEmit } from './queueEmit.js';

const BUFFER_SIZE = 20 * 1024 * 1024; // 20MB

const args = process.argv.slice(2);
export const originalArgv = process.argv.slice();

const showUsage = () => {
  console.log('USAGE:');
  console.log(`wsh server [port, default ${config.serverPort}]`);
  console.log(`wsh client CODE [server, default ${config.serverUrl}]`);
  console.log('\nSSH Tunnel:');
  console.log('wsh <CODE> [ssh options, Host must be localhost]');
  console.log('Example: wsh BUS1 -L1111:localhost:5432 user@localhost');
};

if (!args.length) {
  showUsage();
  process.exit(0);
}

const cmd = args.shift();

switch (cmd) {
  case 'server':
  case 's':
  case 'srv':
    startServer(args);
    break;
    
  case 'client':
  case 'c':
  case 'cli':
    startClient(args);
    break;
    
  default:
    startTunnel(cmd, args);
}

function startTunnel(code, sshArgs) {
  freeport((err, localPort) => {
    if (err) throw err;

    const url = config.serverUrl;
    console.log(
      `Tunnel '${code}' via ${url} -> ${config.targetHost}:${config.targetPort} (local port ${localPort})`
    );

    const socket = connect(`http://${url}`);
    const tunnels = {};
    let serverStarted = false;

    const createDataBuffer = () => ({
      buffer: null,
      processing: false
    });

    const processBuffer = (state, tunnel, channel) => {
      if (!state.buffer) {
        state.processing = false;
        return;
      }

      const data = state.buffer;
      state.buffer = null;

      queueEmit(socket, 'wsh-data', { data, channel }, () => {
        if (state.buffer) {
          processBuffer(state, tunnel, channel);
        } else {
          state.processing = false;
          tunnel?.resume?.();
        }
      });
    };

    const appendBuffer = (state, newData, tunnel, channel) => {
      state.buffer = state.buffer
        ? Buffer.concat([state.buffer, newData])
        : newData;

      if (state.buffer.length > BUFFER_SIZE) {
        tunnel?.pause?.();
      }

      if (!state.processing) {
        state.processing = true;
        processBuffer(state, tunnel, channel);
      }
    };

    socket.on('connect', () => {
      if (serverStarted) return;
      serverStarted = true;

      createServer((tunnel) => {
        const channel = Date.now();
        queueEmit(socket, 'wsh-connect', { code, channel });
        tunnels[channel] = tunnel;

        const dataState = createDataBuffer();

        tunnel.on('data', (chunk) => {
          appendBuffer(dataState, chunk, tunnel, channel);
        });

        const cleanup = () => {
          if (!tunnels[channel]) return;
          queueEmit(socket, 'wsh-disconnect', { channel });
          delete tunnels[channel];
        };

        tunnel.on('close', cleanup);
        tunnel.on('error', (err) => {
          console.error('Tunnel error:', err);
          cleanup();
        });
      }).listen(localPort, 'localhost', () => {
        launchSSH(localPort, sshArgs);
      });
    });

    socket.on('client-disconnect', (data, ack) => {
      try {
        const tunnel = tunnels[data.channel];
        if (!tunnel) return;
        
        delete tunnels[data.channel];
        tunnel.destroy();
      } finally {
        ack();
      }
    });

    socket.on('client-data', (data, ack) => {
      try {
        const tunnel = tunnels[data.channel];
        if (!tunnel) return;

        if (!tunnel._writeState) {
          tunnel._writeState = createDataBuffer();
        }

        const state = tunnel._writeState;
        state.buffer = state.buffer
          ? Buffer.concat([state.buffer, data.data])
          : data.data;

        if (!state.processing) {
          state.processing = true;
          writeNext();
        }

        function writeNext() {
          if (!state.buffer) {
            state.processing = false;
            return;
          }

          const chunk = state.buffer;
          state.buffer = null;
          
          tunnel.write(chunk, () => {
            if (state.buffer) {
              writeNext();
            } else {
              state.processing = false;
            }
          });
        }
      } finally {
        ack();
      }
    });

    const cleanup = () => {
      Object.values(tunnels).forEach(t => t.destroy());
      Object.keys(tunnels).forEach(k => delete tunnels[k]);
      delete socket._emitQueue;
      delete socket._taskQueue;
    };

    socket.on('error', cleanup);
    socket.on('disconnect', cleanup);
  });
}

function launchSSH(port, sshArgs) {
  const isWin = /^win/.test(process.platform);
  const sshCmd = isWin ? 'ssh.exe' : 'ssh';
  
  const args = ['-p', String(port), ...sshArgs];
  const opts = { stdio: [0, 1, 2] };
  
  const proc = spawn(sshCmd, args, opts);
  proc.on('exit', (code) => {
    process.exit(code || 0);
  });
}
