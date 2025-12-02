# WSH - WebSocket SSH Tunneling

WebSocket-based SSH tunneling system for remote command execution through firewalls.

## Features

- WebSocket tunneling for SSH connections
- Client-server architecture
- Multi-channel support
- Automatic reconnection
- Buffer management with backpressure

## Installation

```bash
npm install
```

## Usage

### Start Server

```bash
# Default port 4000
wsh server

# Custom port
wsh server 8080
```

### Start Client

```bash
# Register as client "DEF" to default server
wsh client DEF

# Custom server URL
wsh client MY_CODE server.example.com:4000
```

### SSH Tunnel

```bash
# Basic tunnel
wsh MY_CODE user@localhost

# With port forwarding
wsh MY_CODE -L8080:localhost:80 user@localhost

# With multiple forwards
wsh MY_CODE -L5432:localhost:5432 -L3000:localhost:3000 user@localhost
```

## Configuration

Edit `js/config.js`:

```javascript
export default {
  serverUrl: 'your-server.com:4000',
  serverPort: 4000,
  targetHost: '127.0.0.1',
  targetPort: 22
};
```

## Architecture

- `config.js` - Configuration constants
- `events.js` - Event name constants
- `BufferQueue.js` - Unified buffer/backpressure handling
- `queueEmit.js` - Socket.io emission queue
- `queueTask.js` - Task queue manager
- `server.js` - WebSocket server
- `client.js` - WebSocket client
- `wsh.js` - CLI entry point

## Recent Modernization (v2.0)

### Major Updates
- **Socket.IO 4.7.4** (was 1.4.5) - binary perf, better reconnect
- **Removed 6 unused deps**: express, body-parser, compression, freeport, moment, mkdirp
- **Native APIs**: `crypto.randomUUID()`, `server.listen(0)`
- **BufferQueue class**: Eliminated ~150 lines of duplicated buffer logic
- **Event constants**: No more magic strings

### Code Quality
- DRY: Single BufferQueue replaces 3x duplicated implementations
- Type safety: Event name constants prevent typos
- Modern: ES6+ features, optional chaining, arrow functions
- Cleaner: Removed Express (was pulling it for zero HTTP routes)
- ~40% footprint reduction (8→2 packages)

## Testing

```bash
# Terminal 1: Start test echo server
node js/test/tserver.js

# Terminal 2: Start WSH server
wsh server

# Terminal 3: Start WSH client
wsh client TEST

# Terminal 4: Connect via tunnel
wsh TEST user@localhost
```

## License

ISC
