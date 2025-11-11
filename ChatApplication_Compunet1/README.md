# Web Client + HTTP Proxy for Legacy Java TCP Chat

## Overview

This project adds a browser-based client that communicates via an Express HTTP proxy, which translates HTTP requests into the existing Java TCP chat protocol.

### Architecture

```
Browser (HTML/CSS/JS) → HTTP → Node/Express Proxy → TCP → Java Server (legacy)
```

The browser calls the proxy using JSON over HTTP. The Express proxy opens TCP connections to the legacy Java backend and translates HTTP requests into the exact TCP commands used by the old Java client.

## Prerequisites

- Java 11+ (or the version used by the legacy server)
- Node.js 18+
- npm or pnpm
- PostgreSQL (for the Java server database)

## How to run

### 1) Start the Java TCP server

The Java server is located in the `src/main/java` directory. To run it:

```bash
# Using Gradle
./gradlew run

# Or compile and run manually
./gradlew build
java -cp build/classes/java/main org.icesi.server.ChatServer
```

The server listens on `127.0.0.1:5000` (TCP) and `127.0.0.1:5001` (UDP).

**Note:** Make sure PostgreSQL is running and the database `chat_app` exists with the correct credentials (see `DatabaseManager.java` for connection details).

### 2) Start the HTTP proxy

```bash
cd proxy
cp .env.example .env
# Edit .env if needed (TCP_HOST, TCP_PORT)
npm install
npm run dev  # or: npm start (after building)
```

The proxy listens on `http://localhost:3000`.

### 3) Open the web client

Open `web-client/index.html` in your browser (or serve it locally using a simple HTTP server):

```bash
# Using Python
cd web-client
python -m http.server 8000

# Using Node.js http-server
npx http-server web-client -p 8000
```

Then navigate to `http://localhost:8000` in your browser.

## API (for reference)

All endpoints return JSON with the format: `{ ok: boolean, data?: any, error?: string }`

### Create Group
- **POST** `/api/groups`
- **Body:**
  ```json
  { "name": "friends", "members": ["alice", "bob", "carol"] }
  ```
- **Response:**
  ```json
  { "ok": true, "data": { "groupId": 1, "name": "friends", "members": ["alice", "bob", "carol"] } }
  ```

### Send Message
- **POST** `/api/messages`
- **Body (to user):**
  ```json
  { "from": "alice", "toUser": "bob", "text": "Hi Bob!" }
  ```
- **Body (to group):**
  ```json
  { "from": "alice", "toGroup": "friends", "text": "Hello team!" }
  ```
- **Response:**
  ```json
  { "ok": true, "data": { "messageId": "msg-123", "timestamp": 1731200000000 } }
  ```

### Get History
- **GET** `/api/history?user=alice` → messages for/with a user
- **GET** `/api/history?group=friends` → group messages
- **Response:**
  ```json
  {
    "ok": true,
    "data": {
      "messages": [
        {
          "id": "msg-120",
          "from": "bob",
          "toUser": "alice",
          "type": "text",
          "text": "hey!",
          "timestamp": 1731190000000
        },
        {
          "id": "aud-22",
          "from": "alice",
          "toGroup": "friends",
          "type": "audio",
          "audioId": "file-abc",
          "durationMs": 5400,
          "timestamp": 1731195000000
        }
      ]
    }
  }
  ```

## Communication flow

1. **Web client** issues HTTP request to proxy (e.g., `POST /api/messages`)
2. **Proxy** validates input using Zod schemas, translates to legacy TCP command format
3. **Proxy** opens TCP connection to Java server, sends command as serialized String
4. **Java server** processes command (creates group, sends message, fetches history)
5. **Java server** responds via TCP with result (String or JSON-like format)
6. **Proxy** parses reply, returns structured JSON to browser

### Protocol Details

The proxy communicates with the Java server using text-based commands over Java Object Serialization:

- **Login:** `LOGIN:username` (sent as serialized String)
- **Create Group:** `CREATE_GROUP:name:member1,member2,...:creatorId`
- **Send Message:** `SEND_MESSAGE:fromId:toId:text:isGroup`
- **Get History (User):** `GET_HISTORY_USER:userId`
- **Get History (Group):** `GET_HISTORY_GROUP:groupId`

Server responses:
- **Success:** `LOGIN_SUCCESS:userId`, `GROUP_CREATED:groupId`, `MESSAGE_SENT:timestamp`, `HISTORY:{json}`
- **Error:** `ERROR:message`

## Project Structure

```
/
├─ src/main/java/          # Java TCP server (existing)
│  └─ org/icesi/
│     ├─ server/
│     │  ├─ ChatServer.java
│     │  └─ ClientHandler.java  # Added handlers for CREATE_GROUP, SEND_MESSAGE, GET_HISTORY
│     └─ db/
│        └─ DatabaseManager.java  # Added getHistoryForUser, getHistoryForGroup
├─ proxy/                  # Node/Express HTTP proxy
│  ├─ src/
│  │  ├─ index.ts          # Express bootstrap
│  │  ├─ tcpClient.ts      # TCP adapter for legacy protocol
│  │  ├─ routes/
│  │  │  ├─ groups.ts
│  │  │  ├─ messages.ts
│  │  │  └─ history.ts
│  │  └─ lib/
│  │     ├─ validators.ts  # Zod schemas
│  │     └─ protocol.ts    # Encode/decode legacy TCP frames
│  ├─ .env.example
│  ├─ package.json
│  └─ tsconfig.json
├─ web-client/             # Browser client
│  ├─ index.html
│  ├─ styles.css
│  └─ app.js
└─ README.md               # This file
```

## Quick Manual Tests

### Create group
```bash
curl -X POST http://localhost:3000/api/groups \
  -H "Content-Type: application/json" \
  -d '{"name":"friends","members":["alice","bob"]}'
```

### Send to user
```bash
curl -X POST http://localhost:3000/api/messages \
  -H "Content-Type: application/json" \
  -d '{"from":"alice","toUser":"bob","text":"Hi Bob!"}'
```

### Send to group
```bash
curl -X POST http://localhost:3000/api/messages \
  -H "Content-Type: application/json" \
  -d '{"from":"alice","toGroup":"friends","text":"Hello team!"}'
```

### Get user history
```bash
curl "http://localhost:3000/api/history?user=alice"
```

### Get group history
```bash
curl "http://localhost:3000/api/history?group=friends"
```

## Team

- Alejandro Murillo
- Isabella Candado
- Jesus Tascón

## Notes

- The proxy uses a simplified text-based protocol over Java Object Serialization. For production, consider implementing full Java serialization support or using a dedicated serialization library.
- User and group ID resolution is simplified in the proxy. In production, implement proper lookup mechanisms.
- The proxy maintains session state in memory. For production, use Redis or similar for session management.
- Audio message metadata is included in history responses, but audio streaming is not implemented in this phase.
