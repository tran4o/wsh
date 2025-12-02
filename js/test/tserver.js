import { createServer } from 'net';

const server = createServer((socket) => {
  socket.write('Echo server ready!\n');
  
  socket.on('data', (data) => {
    console.log(`Client sent: ${data}`);
  });
  
  socket.pipe(socket);
});

server.listen(1337, '127.0.0.1', () => {
  console.log('Test server listening on 127.0.0.1:1337');
});
