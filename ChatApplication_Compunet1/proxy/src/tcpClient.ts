import net from "node:net";
import { encode, type LegacyCommand } from "./lib/protocol.js";
import { serializeJavaString, serializeJavaInt } from "./lib/javaSerialization.js";

// Envía un comando al servidor Java y espera respuesta
export async function sendCommand(cmd: LegacyCommand): Promise<string> {
  const host = process.env.TCP_HOST || "127.0.0.1";
  const port = Number(process.env.TCP_PORT || "5000");

  return new Promise((resolve, reject) => {
    const client = net.createConnection({ host, port }, () => {
      const buffer = encode(cmd);
      client.write(buffer, "utf8");
    });

    let chunks = "";
    client.on("data", (buf) => {
      chunks += buf.toString("utf8");
    });

    client.on("end", () => {
      resolve(chunks);
    });

    client.on("error", (err) => {
      reject(new Error(`Error de conexión TCP: ${err.message}`));
    });

    // Timeout de seguridad
    client.setTimeout(10000, () => {
      client.destroy();
      reject(new Error("Timeout de conexión TCP"));
    });

    if (cmd.kind === "LOGIN") {
      setTimeout(() => {
        const portBuffer = Buffer.alloc(4);
        portBuffer.writeInt32BE(-1, 0);
        client.write(portBuffer);
      }, 100);
    }
  });
}

// Mantiene la conexión abierta para una sesión de usuario
export class TcpSession {
  private socket: net.Socket | null = null;
  private userId: number | null = null;
  private username: string | null = null;
  private responseBuffer: string = "";
  private responseBufferBytes: Buffer | null = null;
  private responseResolvers: Array<{ resolve: (value: string) => void; reject: (err: Error) => void }> = [];

  async connect(username: string): Promise<number> {
    const host = process.env.TCP_HOST || "127.0.0.1";
    const port = Number(process.env.TCP_PORT || "5000");

    return new Promise((resolve, reject) => {
      this.socket = net.createConnection({ host, port }, () => {
        // Envía el login
        const loginStr = `LOGIN:${username}`;
        const serializedLogin = serializeJavaString(loginStr);
        this.socket!.write(serializedLogin);
        
        // Envía el puerto UDP (-1 porque el proxy no usa UDP)
        const portBuffer = serializeJavaInt(-1);
        this.socket!.write(portBuffer);
      });

      this.socket.on("data", (buf) => {
        if (!this.responseBufferBytes) {
          this.responseBufferBytes = Buffer.alloc(0);
        }
        this.responseBufferBytes = Buffer.concat([this.responseBufferBytes, buf]);
        
        const text = buf.toString("utf8");
        this.responseBuffer += text;
        this.checkForCompleteResponse();
      });

      this.socket.on("end", () => {
        reject(new Error("Conexión cerrada por el servidor"));
      });

      this.socket.on("error", (err) => {
        reject(new Error(`Error de conexión TCP: ${err.message}`));
      });

      this.socket.setTimeout(10000, () => {
        this.socket?.destroy();
        reject(new Error("Timeout de conexión"));
      });

      // Espera la respuesta de login
      let loginAttempts = 0;
      const maxAttempts = 20;
      const checkLogin = () => {
        loginAttempts++;
        const data = this.responseBuffer;
        if (data.includes("LOGIN_SUCCESS:")) {
          const match = data.match(/LOGIN_SUCCESS:(\d+)/);
          if (match) {
            const userId = parseInt(match[1]);
            this.userId = userId;
            this.username = username;
            resolve(userId);
            return;
          }
        }
        if (data.includes("ERROR:")) {
          const match = data.match(/ERROR:(.+)/);
          if (match) {
            reject(new Error(match[1]));
            return;
          }
        }
        if (loginAttempts < maxAttempts) {
          setTimeout(checkLogin, 100);
        } else {
          reject(new Error("Timeout de login - sin respuesta del servidor"));
        }
      };
      setTimeout(checkLogin, 200);
    });
  }

  private checkForCompleteResponse() {
    if (this.responseBuffer.includes("\n") || this.responseBuffer.length > 0) {
      const resolver = this.responseResolvers.shift();
      if (resolver) {
        const response = this.responseBuffer;
        this.responseBuffer = "";
        resolver.resolve(response);
      }
    }
  }

  async sendCommand(cmd: Omit<LegacyCommand, "kind"> & { kind: Exclude<LegacyCommand["kind"], "LOGIN"> }): Promise<string> {
    if (!this.socket || !this.userId) {
      throw new Error("No conectado. Llama connect() primero.");
    }

    return new Promise((resolve, reject) => {
      this.responseResolvers.push({ resolve, reject });
      
      const cmdStr = encode(cmd as LegacyCommand).toString("utf8").trim();
      const serializedCmd = serializeJavaString(cmdStr);
      this.socket!.write(serializedCmd);

      setTimeout(() => {
        const index = this.responseResolvers.findIndex(r => r.resolve === resolve);
        if (index >= 0) {
          this.responseResolvers.splice(index, 1);
          reject(new Error("Timeout del comando"));
        }
      }, 10000);
    });
  }

  disconnect() {
    if (this.socket) {
      this.socket.end();
      this.socket = null;
    }
    this.userId = null;
    this.username = null;
  }

  getUserId(): number | null {
    return this.userId;
  }

  getUsername(): string | null {
    return this.username;
  }
}

