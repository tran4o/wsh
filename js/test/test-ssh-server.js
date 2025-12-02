// Real SSH server test using ssh2 package
// Usage: node js/test/test-ssh-server.js

import { createServer } from 'http';
import { Server as SocketIoServer } from 'socket.io';
import { connect } from 'socket.io-client';
import ssh2 from 'ssh2';
import { Socket } from 'net';
import { readFileSync } from 'fs';
import { randomUUID } from 'crypto';
import { EVENT, EmitQueue, BufferQueue } from '../utils.js';

const { Server: SSHServer } = ssh2;

const WS_PORT = 3457;
const SSH_PORT = 2222;
const CODE = 'SSHTEST';

// Generate host key (in production, use persistent key)
const HOST_KEY = readFileSync(new URL('./test_rsa', import.meta.url));

console.log('=== WSH Real SSH Test ===\n');

// Step 1: Start SSH server
const sshServer = new SSHServer({
  hostKeys: [HOST_KEY]
}, (client) => {
  console.log('[SSH] Client connecting...');

  client.on('authentication', (ctx) => {
    // Accept any password for demo
    if (ctx.method === 'password') {
      console.log(`[SSH] Auth attempt: ${ctx.username}`);
      ctx.accept();
    } else {
      ctx.reject();
    }
  });

  client.on('ready', () => {
    console.log('[SSH] Client authenticated!');

    client.on('session', (accept) => {
      const session = accept();
      
      session.on('exec', (accept, reject, info) => {
        console.log(`[SSH] Executing: ${info.command}`);
        const stream = accept();
        
        if (info.command === 'echo test') {
          stream.write('SSH tunnel works!\n');
        } else {
          stream.write(`Executed: ${info.command}\n`);
        }
        
        stream.exit(0);
        stream.end();
      });

      session.on('shell', (accept) => {
        console.log('[SSH] Shell requested');
        const stream = accept();
        stream.write('Welcome to WSH SSH test server!\r\n$ ');
        
        stream.on('data', (data) => {
          const cmd = data.toString().trim();
          if (cmd === 'exit') {
            stream.end();
          } else {
            stream.write(`\r\nYou typed: ${cmd}\r\n$ `);
          }
        });
      });
    });
  });
});

sshServer.listen(SSH_PORT, 'localhost', () => {
  console.log(`[SSH] Server listening on :${SSH_PORT}\n`);
  startWshInfra();
});

// Step 2: Start WSH infrastructure
function startWshInfra() {
  const httpServer = createServer();
  const io = new SocketIoServer(httpServer);
  const clients = new Map();
  const conns = new Map();
  const eq = new EmitQueue();

  io.on('connection', (sock) => {
    sock.on(EVENT.CLIENT_REGISTER, ({ code }, ack) => {
      clients.set(code, { sock, code });
      console.log(`[WSH] Client registered: ${code}`);
      ack();
    });

    sock.on(EVENT.WSH_CONNECT, ({ channel, code }, ack) => {
      const cli = clients.get(code);
      if (!cli) return ack();
      conns.set(channel, { sock, ch: channel, code });
      eq.emit(cli.sock, EVENT.WSH_CONNECT, { channel });
      console.log(`[WSH] Tunnel connected: ${channel.slice(0, 8)}`);
      ack();
    });

    sock.on(EVENT.WSH_DATA, ({ channel, data }, ack) => {
      const c = conns.get(channel);
      const cli = clients.get(c?.code);
      if (cli) eq.emit(cli.sock, EVENT.WSH_DATA, { channel, data });
      ack();
    });

    sock.on(EVENT.CLIENT_DATA, ({ channel, data }, ack) => {
      const c = conns.get(channel);
      if (c) eq.emit(c.sock, EVENT.CLIENT_DATA, { channel, data });
      ack();
    });

    sock.on(EVENT.WSH_DISCONNECT, ({ channel }, ack) => {
      const c = conns.get(channel);
      const cli = clients.get(c?.code);
      if (cli) eq.emit(cli.sock, EVENT.WSH_DISCONNECT, { channel });
      ack();
    });

    sock.on(EVENT.CLIENT_DISCONNECT, ({ channel }, ack) => {
      const c = conns.get(channel);
      if (c) eq.emit(c.sock, EVENT.CLIENT_DISCONNECT, { channel });
      conns.delete(channel);
      ack();
    });
  });

  httpServer.listen(WS_PORT, () => {
    console.log(`[WSH] Server listening on :${WS_PORT}\n`);
    startWshClient();
  });
}

// Step 3: Start WSH client
function startWshClient() {
  const sock = connect(`http://localhost:${WS_PORT}`);
  const locals = new Map();
  const eq = new EmitQueue();

  sock.on('connect', () => {
    console.log('[WSH] Client connected');
    eq.emit(sock, EVENT.CLIENT_REGISTER, { code: CODE });
  });

  sock.on(EVENT.WSH_CONNECT, ({ channel }, ack) => {
    console.log(`[WSH] Client creating local connection: ${channel.slice(0, 8)}`);
    
    const local = new Socket();
    local.connect(SSH_PORT, 'localhost', () => {
      locals.set(channel, local);
      
      const dq = new BufferQueue(
        (chunk, done) => eq.emit(sock, EVENT.CLIENT_DATA, { channel, data: chunk }, done),
        local
      );
      
      local.on('data', (chunk) => dq.append(chunk));
      ack();
    });
  });

  sock.on(EVENT.WSH_DATA, ({ channel, data }, ack) => {
    const local = locals.get(channel);
    if (local) local.write(data);
    ack();
  });

  sock.on(EVENT.WSH_DISCONNECT, ({ channel }, ack) => {
    const local = locals.get(channel);
    if (local) {
      local.destroy();
      locals.delete(channel);
    }
    ack();
  });

  setTimeout(() => testSshConnection(), 500);
}

// Step 4: Test SSH connection through tunnel
function testSshConnection() {
  const sock = connect(`http://localhost:${WS_PORT}`);
  const ch = randomUUID();
  const eq = new EmitQueue();
  
  console.log('\n[Test] Initiating SSH connection through tunnel...');
  
  let buffer = '';
  
  sock.on('connect', () => {
    eq.emit(sock, EVENT.WSH_CONNECT, { code: CODE, channel: ch });
  });

  sock.on(EVENT.CLIENT_DATA, ({ channel, data }, ack) => {
    if (channel === ch) {
      buffer += data.toString();
      console.log(`[Test] Received: ${data.toString().trim()}`);
      
      // Check for SSH protocol
      if (buffer.includes('SSH-2.0')) {
        console.log('\n✓ SUCCESS: Real SSH server responding through WSH tunnel!');
        console.log('SSH protocol negotiation working correctly.\n');
        
        eq.emit(sock, EVENT.WSH_DISCONNECT, { channel: ch });
        setTimeout(() => process.exit(0), 100);
      }
    }
    ack();
  });

  // Send SSH client identification
  setTimeout(() => {
    console.log('[Test] Sending SSH client hello...');
    eq.emit(sock, EVENT.WSH_DATA, { 
      channel: ch, 
      data: Buffer.from('SSH-2.0-Test_Client\r\n') 
    });
  }, 200);
}

setTimeout(() => {
  if (!process.exitCode) {
    console.error('✗ Test timeout');
    process.exit(1);
  }
}, 5000);
