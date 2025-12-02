# WSH Manual Test Guide

## Prerequisites
```bash
npm install  # Already done
```

## Test 1: Basic Server/Client Connection

### Terminal 1: Start Echo Server
```bash
node js/test/tserver.js
```
Should show: `Test server listening on 127.0.0.1:1337`

### Terminal 2: Start WSH Server
```bash
node js/wsh.js server 4000
```
Should show: `WSH Server listening on port 4000`

### Terminal 3: Start WSH Client
```bash
node js/wsh.js client TESTCODE localhost:4000
```
Should show: 
- `Connecting as client 'TESTCODE' to http://localhost:4000`
- `Socket connected`

### Terminal 4: Test Direct Connection
```bash
node js/test/tclient.js 1337
```
Should show echoed messages back and forth.

---

## Test 2: Check New Features

### BufferQueue Class
✓ Should handle backpressure (pause/resume)
✓ Unified across client.js, server.js, wsh.js

### Event Constants
✓ Check js/events.js exports used throughout
✓ No magic strings like 'wsh-connect'

### Modern APIs
✓ crypto.randomUUID() for channel IDs (in wsh.js)
✓ server.listen(0) for dynamic ports (in wsh.js tunnel mode)

### Dependencies
```bash
npm ls
```
Should show only:
- socket.io@4.7.4
- socket.io-client@4.7.4

---

## Test 3: Tunnel Mode (SSH simulation)

Note: This requires SSH server on port 22. If not available, skip.

```bash
# Terminal 1: WSH Server
node js/wsh.js server

# Terminal 2: WSH Client (pointing to SSH on port 22)
node js/wsh.js client MYCODE

# Terminal 3: Connect through tunnel
node js/wsh.js MYCODE user@localhost
```

---

## Success Criteria

✅ Server starts without errors
✅ Client connects to server
✅ Echo test works through tunnel
✅ No deprecated warnings
✅ Only 2 dependencies (Socket.IO v4)
✅ BufferQueue handles data correctly
✅ Event constants used throughout
