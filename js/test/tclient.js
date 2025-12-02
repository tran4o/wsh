import { Socket } from 'net';

const args = process.argv.slice(2);
const port = parseInt(args[0]);

const client = new Socket();
let count = 0;

client.connect(port, '127.0.0.1', () => {
  console.log(`Connected to port ${port}`);
  client.write('Hello, server! Love, Client.');
});

client.on('data', (data) => {
  console.log(`Received: ${data}`);
  
  if (count++ < 5) {
    client.write(`Response ${count}\n`);
  } else {
    setTimeout(() => {
      client.destroy();
    }, 1000);
  }
});

client.on('close', () => {
  console.log('Connection closed');
});
