// Buffer está disponible globalmente en Node.js
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type NodeBuffer = any;

// Convierte comandos a formato que entienda el servidor Java
export type LegacyCommand =
  | { kind: "LOGIN"; username: string }
  | { kind: "CREATE_GROUP"; name: string; members: string[]; userId: number }
  | { kind: "SEND_TO_USER"; from: string; fromId: number; toUser: string; toUserId: number; text: string }
  | { kind: "SEND_TO_GROUP"; from: string; fromId: number; toGroup: string; toGroupId: number; text: string }
  | { kind: "GET_HISTORY_USER"; user: string; userId: number }
  | { kind: "GET_HISTORY_GROUP"; group: string; groupId: number };

// Convierte el comando a texto para enviarlo al servidor
export function encode(cmd: LegacyCommand): NodeBuffer {
  // @ts-ignore - Buffer está disponible globalmente en Node.js
  const Buffer = globalThis.Buffer || require("buffer").Buffer;
  
  switch (cmd.kind) {
    case "LOGIN":
      return Buffer.from(`LOGIN:${cmd.username}\n`, "utf8");
    
    case "CREATE_GROUP":
      const membersStr = cmd.members.join(",");
      return Buffer.from(`CREATE_GROUP:${cmd.name}:${membersStr}:${cmd.userId}\n`, "utf8");
    
    case "SEND_TO_USER":
      const escapedText = escapeText(cmd.text);
      return Buffer.from(`SEND_MESSAGE:${cmd.fromId}:${cmd.toUserId}:${escapedText}:false\n`, "utf8");
    
    case "SEND_TO_GROUP":
      const escapedGroupText = escapeText(cmd.text);
      return Buffer.from(`SEND_MESSAGE:${cmd.fromId}:${cmd.toGroupId}:${escapedGroupText}:true\n`, "utf8");
    
    case "GET_HISTORY_USER":
      return Buffer.from(`GET_HISTORY_USER:${cmd.userId}\n`, "utf8");
    
    case "GET_HISTORY_GROUP":
      return Buffer.from(`GET_HISTORY_GROUP:${cmd.groupId}\n`, "utf8");
    
    default:
      throw new Error(`Comando desconocido: ${(cmd as any).kind}`);
  }
}

// Convierte la respuesta del servidor a JSON
export function decode(raw: string | NodeBuffer): any {
  const text = typeof raw === "string" ? raw : raw.toString("utf8");
  const trimmed = text.trim();
  
  // Intenta parsear como JSON
  try {
    return JSON.parse(trimmed);
  } catch {
    // Si no es JSON, parsea como texto
    if (trimmed.startsWith("LOGIN_SUCCESS:")) {
      const userId = parseInt(trimmed.split(":")[1]);
      return { userId, success: true };
    }
    if (trimmed.startsWith("GROUP_CREATED:")) {
      const groupId = parseInt(trimmed.split(":")[1]);
      return { groupId, success: true };
    }
    if (trimmed.startsWith("MESSAGE_SENT:")) {
      const parts = trimmed.split(":");
      return { messageId: parts[1], timestamp: parseInt(parts[2] || "0"), success: true };
    }
    if (trimmed.startsWith("HISTORY:")) {
      try {
        const jsonPart = trimmed.substring(8);
        return JSON.parse(jsonPart);
      } catch {
        return { messages: [], raw: trimmed };
      }
    }
    if (trimmed.startsWith("ERROR:")) {
      return { error: trimmed.substring(6), success: false };
    }
    
    return { raw: trimmed };
  }
}

// Escapa caracteres especiales en el texto
function escapeText(text: string): string {
  return text.replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/:/g, "\\:");
}

function unescapeText(text: string): string {
  return text.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\:/g, ":");
}

