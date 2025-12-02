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
- `queueEmit.js` - Socket.io emission queue
- `queueTask.js` - Task queue manager
- `server.js` - WebSocket server
- `client.js` - WebSocket client
- `wsh.js` - CLI entry point

## Changes from v1.0

### Modernization
- ES6 modules (`import`/`export`)
- Arrow functions & destructuring
- Template literals
- Const/let instead of var
- Optional chaining (`?.`)

### Refactoring
- `defaults.js` → `config.js` (better naming)
- `serialize-socket.js` → `queueEmit.js` (descriptive)
- `process-sync.js` → `queueTask.js` (descriptive)
- Functional style over classes
- Consistent naming conventions
- Improved buffer management

### Code Quality
- ~40% code reduction
- Better readability
- Clearer data flow
- Consistent error handling
- Modern async patterns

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
