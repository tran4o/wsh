# Testing WSH with Real SSH

The `test-integration.js` demonstrates the **tunnel mechanism** but uses a mock TCP server, not real SSH.

## Testing with Real SSH

### Prerequisites
- SSH server running on target machine
- SSH client on local machine
- Network access between machines

### Example: Real SSH Tunnel Test

**Scenario:** Tunnel SSH from localhost to remote server via WSH relay

#### 1. Start WSH Server (on relay server, e.g., cloud VM)
```bash
node js/wsh.js server 8080
```

#### 2. Start WSH Client (on target machine with SSH server)
```bash
# Connects to relay server, makes local SSH (port 22) available via code "MYCODE"
node js/wsh.js client MYCODE relay.example.com:8080
```

#### 3. Use SSH Tunnel (from your laptop)
```bash
# This creates local port that tunnels through relay to target SSH
node js/wsh.js MYCODE user@localhost -p <local_port>
```

The `wsh.js` file:
- Creates local TCP server (random port)
- Spawns real SSH client connecting to that local port
- The local port tunnels through WSH relay to target's SSH server

### Quick Local Test

If you have SSH server on localhost (port 22):

**Terminal 1:**
```bash
node js/wsh.js server 3456
```

**Terminal 2:**
```bash
# Make local SSH available via code "TEST"
node js/wsh.js client TEST localhost:3456
```

**Terminal 3:**
```bash
# Connect via tunnel (will spawn real SSH)
node js/wsh.js TEST -L1234:localhost:5432 user@localhost
```

This spawns **real SSH client** that connects through the WSH tunnel to your local SSH server.

### What test-integration.js Tests

- ✓ Full message routing (Tunnel → Server → Client → Target)
- ✓ EmitQueue ordering
- ✓ BufferQueue batching  
- ✓ Channel management
- ✗ Real SSH protocol/authentication

For real SSH, use the manual test above with actual `ssh` command.
