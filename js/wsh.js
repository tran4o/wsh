#!/usr/bin/env node

import { connect } from 'socket.io-client';
import { createServer } from 'net';
import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import config from './config.js';
import { startServer } from './server.js';
import { startClient } from './client.js';
import { queueEmit } from './queueEmit.js';
import { BufferQueue } from './BufferQueue.js';
import { EVENTS } from './events.js';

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
  const url = config.serverUrl;
  const socket = connect(`http://${url}`);
  const tunnels = {};
  let serverStarted = false;

  socket.on('connect', () => {
    if (serverStarted) return;
    serverStarted = true;

    const server = createServer((tunnel) => {
      const channel = randomUUID();
      queueEmit(socket, EVENTS.WSH_CONNECT, { code, channel });
      tunnels[channel] = tunnel;

      const dataQueue = new BufferQueue(
        (chunk, done) => {
          queueEmit(socket, EVENTS.WSH_DATA, { data: chunk, channel }, done);
        },
        tunnel,
        BUFFER_SIZE
      );

      tunnel.on('data', (chunk) => {
        dataQueue.append(chunk);
      });

      const cleanup = () => {
        if (!tunnels[channel]) return;
        queueEmit(socket, EVENTS.WSH_DISCONNECT, { channel });
        delete tunnels[channel];
      };

      tunnel.on('close', cleanup);
      tunnel.on('error', (err) => {
        console.error('Tunnel error:', err);
        cleanup();
      });
    });

    server.listen(0, 'localhost', () => {
      const localPort = server.address().port;
      console.log(
        `Tunnel '${code}' via ${url} -> ${config.targetHost}:${config.targetPort} (local port ${localPort})`
      );
      launchSSH(localPort, sshArgs);
    });
  });

  socket.on(EVENTS.CLIENT_DISCONNECT, (data, ack) => {
    try {
      const tunnel = tunnels[data.channel];
      if (!tunnel) return;
      
      delete tunnels[data.channel];
      tunnel.destroy();
    } finally {
      ack();
    }
  });

  socket.on(EVENTS.CLIENT_DATA, (data, ack) => {
    try {
      const tunnel = tunnels[data.channel];
      if (!tunnel) return;

      if (!tunnel._writeQueue) {
        tunnel._writeQueue = new BufferQueue((chunk, done) => {
          tunnel.write(chunk, done);
        });
      }

      tunnel._writeQueue.append(data.data);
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
