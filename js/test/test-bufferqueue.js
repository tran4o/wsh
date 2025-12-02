// Demo: BufferQueue - accumulates & batches buffer chunks with backpressure

import { BufferQueue } from '../utils.js';
import { Readable } from 'stream';

console.log('=== BufferQueue Demo ===\n');

// Mock stream source with pause/resume
const mockStream = new Readable({ read() {} });

// Track emitted batches
const batches = [];

// Create queue with small buffer size for demo
const bq = new BufferQueue(
  (chunk, done) => {
    batches.push(chunk);
    console.log(`Batch ${batches.length}: ${chunk.length} bytes - "${chunk.toString().slice(0, 30)}..."`);
    setTimeout(done, 50); // Simulate slow network
  },
  mockStream,
  100 // Small max size for demo
);

// Rapidly append small chunks
console.log('Appending 5 small chunks rapidly...\n');
bq.append(Buffer.from('First chunk of data. '));
bq.append(Buffer.from('Second chunk here. '));
bq.append(Buffer.from('Third chunk added. '));
bq.append(Buffer.from('Fourth piece. '));
bq.append(Buffer.from('Fifth and final.'));

setTimeout(() => {
  console.log(`\nTotal batches emitted: ${batches.length}`);
  console.log('Key benefit: Accumulates rapid small writes into larger batches');
  console.log('             + Implements backpressure via pause/resume');
}, 300);
