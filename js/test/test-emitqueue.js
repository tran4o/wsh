// Demo: EmitQueue - ensures ordered socket emissions with sequence numbers

import { EmitQueue } from '../utils.js';

console.log('=== EmitQueue Demo ===\n');

// Mock socket that logs emissions
const mockSocket = {
  emit(event, data, callback) {
    console.log(`Emit: ${event} | seq: ${data.seq} | msg: ${data.msg}`);
    setTimeout(callback, Math.random() * 100); // Simulate async network delay
  }
};

const eq = new EmitQueue();

// Fire multiple emissions rapidly
console.log('Sending 5 rapid messages...\n');
eq.emit(mockSocket, 'data', { msg: 'First' }, () => console.log('  ✓ First done'));
eq.emit(mockSocket, 'data', { msg: 'Second' }, () => console.log('  ✓ Second done'));
eq.emit(mockSocket, 'data', { msg: 'Third' }, () => console.log('  ✓ Third done'));
eq.emit(mockSocket, 'data', { msg: 'Fourth' }, () => console.log('  ✓ Fourth done'));
eq.emit(mockSocket, 'data', { msg: 'Fifth' }, () => console.log('  ✓ Fifth done\n'));

setTimeout(() => {
  console.log('Key benefit: Messages sent in order with incrementing seq, despite async delays');
}, 600);
