#!/usr/bin/env node

import { spawn } from 'child_process';
import { Socket, createServer } from 'net';
import { randomBytes } from 'crypto';

let testServer, wshServer, wshClient;
const TEST_CODE = 'TEST123';
const TEST_SIZES = [
  { name: '1KB', size: 1024 },
  { name: '16KB', size: 16 * 1024 },
  { name: '1MB', size: 1024 * 1024 },
  { name: '16MB', size: 16 * 1024 * 1024 }
];

console.log('=== WSH Load Test: Various Buffer Sizes ===\n');

// Enhanced echo server that tracks received data
let echoServer;
function startEnhancedEchoServer() {
  return new Promise((resolve) => {
    echoServer = createServer((socket) => {
      let totalReceived = 0;
      
      socket.on('data', (data) => {
        totalReceived += data.length;
        socket.write(data); // Echo back
      });
      
      socket.on('error', (err) => {
        console.error('Echo server socket error:', err.message);
      });
    });
    
    echoServer.listen(1337, '127.0.0.1', () => {
      console.log('✓ Enhanced echo server listening on 127.0.0.1:1337');
      resolve();
    });
  });
}

// Test function for specific buffer size
function testBufferSize(size, name) {
  return new Promise((resolve, reject) => {
    console.log(`\n--- Testing ${name} (${size.toLocaleString()} bytes) ---`);
    
    const testData = randomBytes(size);
    const client = new Socket();
    let receivedData = Buffer.alloc(0);
    const startTime = Date.now();
    
    client.connect(1337, '127.0.0.1', () => {
      console.log(`  Connected, sending ${name}...`);
      client.write(testData);
    });
    
    client.on('data', (chunk) => {
      receivedData = Buffer.concat([receivedData, chunk]);
      
      if (receivedData.length >= size) {
        const duration = Date.now() - startTime;
        const throughput = ((size / 1024 / 1024) / (duration / 1000)).toFixed(2);
        
        if (receivedData.length === size && receivedData.equals(testData)) {
          console.log(`  ✓ Success! Duration: ${duration}ms, Throughput: ${throughput} MB/s`);
          client.end();
          resolve({ size, duration, success: true });
        } else {
          console.log(`  ✗ Data mismatch! Expected: ${size}, Got: ${receivedData.length}`);
          client.end();
          reject(new Error(`Data integrity failed for ${name}`));
        }
      }
    });
    
    client.on('error', (err) => {
      console.log(`  ✗ Connection error: ${err.message}`);
      reject(err);
    });
    
    setTimeout(() => {
      if (receivedData.length < size) {
        console.log(`  ✗ Timeout! Only received ${receivedData.length}/${size} bytes`);
        client.destroy();
        reject(new Error(`Timeout for ${name}`));
      }
    }, 30000); // 30s timeout
  });
}

async function runTests() {
  try {
    // 1. Start enhanced echo server
    console.log('1. Starting enhanced echo server...');
    await startEnhancedEchoServer();
    await sleep(500);
    
    // 2. Start WSH server
    console.log('\n2. Starting WSH server on localhost:4000...');
    wshServer = spawn('node', ['js/wsh.js', 'server', '4000'], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    wshServer.stdout.on('data', (data) => {
      if (data.toString().includes('listening')) {
        console.log(`✓ ${data.toString().trim()}`);
      }
    });
    wshServer.stderr.on('data', (data) => {
      console.error('WSH Server error:', data.toString());
    });
    await sleep(2000);
    
    // 3. Start WSH client
    console.log('\n3. Starting WSH client with code', TEST_CODE);
    wshClient = spawn('node', ['js/wsh.js', 'client', TEST_CODE, 'localhost:4000'], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    wshClient.stdout.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg.includes('Connecting') || msg.includes('connected') || msg.includes('registered')) {
        console.log(`✓ ${msg}`);
      }
    });
    wshClient.stderr.on('data', (data) => {
      console.error('WSH Client error:', data.toString());
    });
    await sleep(2000);
    
    // 4. Run buffer size tests
    console.log('\n4. Running buffer size tests...');
    const results = [];
    
    for (const test of TEST_SIZES) {
      try {
        const result = await testBufferSize(test.size, test.name);
        results.push(result);
        await sleep(1000); // Brief pause between tests
      } catch (err) {
        console.error(`Test failed for ${test.name}:`, err.message);
        results.push({ size: test.size, success: false, error: err.message });
      }
    }
    
    // 5. Summary
    console.log('\n=== Test Summary ===');
    const passed = results.filter(r => r.success).length;
    const failed = results.length - passed;
    
    console.log(`Total: ${results.length} tests`);
    console.log(`✓ Passed: ${passed}`);
    if (failed > 0) {
      console.log(`✗ Failed: ${failed}`);
    }
    
    if (passed === results.length) {
      console.log('\n🎉 All tests passed! BufferQueue handling large transfers correctly.');
    }
    
    cleanup();
    
  } catch (err) {
    console.error('\n✗ Test suite failed:', err);
    cleanup();
    process.exit(1);
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function cleanup() {
  console.log('\nCleaning up...');
  echoServer?.close();
  testServer?.kill();
  wshServer?.kill();
  wshClient?.kill();
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', cleanup);
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  cleanup();
});

// Run tests
runTests();
