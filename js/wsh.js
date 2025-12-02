#!/usr/bin/env node

import { connect } from 'socket.io-client';
import { createServer } from 'net';
import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import config from './config.js';
import { startServer } from './server.js';
import { startClient } from './client.js';
import { EVENT, EmitQueue, BufferQueue } from './utils.js';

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
  const sock = connect(`http://${url}`);
  const tunnels = new Map();
  const eq = new EmitQueue();
  let serverStarted = false;

  sock.on('connect', () => {
    if (serverStarted) return;
    serverStarted = true;

    const server = createServer((tunnel) => {
      const ch = randomUUID();
      eq.emit(sock, EVENT.WSH_CONNECT, { code, channel: ch });
      tunnels.set(ch, tunnel);

      const dq = new BufferQueue(
        (chunk, done) => eq.emit(sock, EVENT.WSH_DATA, { data: chunk, channel: ch }, done),
        tunnel,
        BUFFER_SIZE
      );

      tunnel.on('data', (chunk) => dq.append(chunk));

      const cleanup = () => {
        if (!tunnels.has(ch)) return;
        eq.emit(sock, EVENT.WSH_DISCONNECT, { channel: ch });
        tunnels.delete(ch);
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

  sock.on(EVENT.CLIENT_DISCONNECT, ({ channel }, ack) => {
    try {
      const tunnel = tunnels.get(channel);
      if (tunnel) {
        tunnels.delete(channel);
        tunnel.destroy();
      }
    } finally {
      ack();
    }
  });

  sock.on(EVENT.CLIENT_DATA, ({ channel, data }, ack) => {
    try {
      const tunnel = tunnels.get(channel);
      if (!tunnel) return;

      tunnel._wq ??= new BufferQueue((chunk, done) => tunnel.write(chunk, done));
      tunnel._wq.append(data);
    } finally {
      ack();
    }
  });

  const cleanup = () => {
    tunnels.forEach(t => t.destroy());
    tunnels.clear();
  };

  sock.on('error', cleanup);
  sock.on('disconnect', cleanup);
}

function launchSSH(port, sshArgs) {
  const isWin = /^win/.test(process.platform);
  const sshCmd = isWin ? 'ssh.exe' : 'ssh';
  
  const args = ['-p', String(port), ...sshArgs];
  const opts = { stdio: [0, 1, 2] };
  
  const proc = spawn(sshCmd, args, opts);
  proc.on('exit', (code) => process.exit(code || 0));
}
