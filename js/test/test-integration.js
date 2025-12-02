// Integration test: Full SSH tunnel connectivity demo
// Usage: node js/test/test-integration.js

import { createServer } from 'http';
import { createServer as createTcpServer, Socket } from 'net';
import { connect } from 'socket.io-client';
import { Server } from 'socket.io';
import { randomUUID } from 'crypto';
import { EVENT, EmitQueue, BufferQueue } from '../utils.js';

const SERVER_PORT = 3456;
const TARGET_PORT = 9999;
const CODE = 'TEST';

console.log('=== WSH Integration Test ===\n');

// Step 1: Start target server (simulates SSH server)
const targetServer = createTcpServer((conn) => {
  console.log('[Target] Connection received');
  conn.on('data', (data) => {
    console.log(`[Target] Received: "${data.toString()}"`);
    conn.write(Buffer.from(`Echo: ${data}`));
  });
});

targetServer.listen(TARGET_PORT, 'localhost', () => {
  console.log(`[Target] Mock SSH server listening on :${TARGET_PORT}\n`);
  startWshServer();
});

// Step 2: Start WSH server
function startWshServer() {
  const httpServer = createServer();
  const io = new Server(httpServer);
  const clients = new Map();
  const conns = new Map();
  const eq = new EmitQueue();

  io.on('connection', (sock) => {
    sock.on(EVENT.CLIENT_REGISTER, ({ code }, ack) => {
      clients.set(code, { sock, code });
      console.log(`[Server] Client registered: ${code}`);
      ack();
    });

    sock.on(EVENT.WSH_CONNECT, ({ channel, code }, ack) => {
      const cli = clients.get(code);
      if (!cli) return ack();
      conns.set(channel, { sock, ch: channel, code });
      eq.emit(cli.sock, EVENT.WSH_CONNECT, { channel });
      console.log(`[Server] Tunnel connected: ${channel.slice(0, 8)}`);
      ack();
    });

    sock.on(EVENT.WSH_DATA, ({ channel, data }, ack) => {
      const c = conns.get(channel);
      const cli = clients.get(c?.code);
      if (!cli) return ack();
      eq.emit(cli.sock, EVENT.WSH_DATA, { channel, data });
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

  httpServer.listen(SERVER_PORT, () => {
    console.log(`[Server] WSH server listening on :${SERVER_PORT}\n`);
    startClient();
  });
}

// Step 3: Start client (connects to target)
function startClient() {
  const sock = connect(`http://localhost:${SERVER_PORT}`);
  const locals = new Map();
  const eq = new EmitQueue();

  sock.on('connect', () => {
    console.log('[Client] Connected to WSH server');
    eq.emit(sock, EVENT.CLIENT_REGISTER, { code: CODE });
  });

  sock.on(EVENT.WSH_CONNECT, ({ channel }, ack) => {
    console.log(`[Client] Creating local connection: ${channel.slice(0, 8)}`);
    
    const local = new Socket();
    local.connect(TARGET_PORT, 'localhost', () => {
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

  setTimeout(() => startTunnelTest(), 500);
}

// Step 4: Test tunnel (simulates SSH client)
function startTunnelTest() {
  const sock = connect(`http://localhost:${SERVER_PORT}`);
  const ch = randomUUID();
  const eq = new EmitQueue();
  let responseReceived = false;

  sock.on('connect', () => {
    console.log('\n[Tunnel] Initiating connection...');
    eq.emit(sock, EVENT.WSH_CONNECT, { code: CODE, channel: ch });
  });

  sock.on(EVENT.CLIENT_DATA, ({ channel, data }, ack) => {
    if (channel === ch && !responseReceived) {
      responseReceived = true;
      console.log(`[Tunnel] Response: "${data.toString()}"`);
      console.log('\n✓ SUCCESS: Full round-trip through WSH tunnel\n');
      
      eq.emit(sock, EVENT.WSH_DISCONNECT, { channel: ch });
      setTimeout(() => process.exit(0), 100);
    }
    ack();
  });

  // Send test data after connection
  setTimeout(() => {
    console.log('[Tunnel] Sending: "Hello WSH"');
    eq.emit(sock, EVENT.WSH_DATA, { channel: ch, data: Buffer.from('Hello WSH') });
  }, 200);
}

setTimeout(() => {
  if (!process.exitCode) {
    console.error('✗ Test timeout - no response received');
    process.exit(1);
  }
}, 5000);
