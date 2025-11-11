import { Router } from "express";
import { HistoryQuerySchema } from "../lib/validators.js";
import { TcpSession } from "../tcpClient.js";
import { decode } from "../lib/protocol.js";

const router = Router();

// Guarda las sesiones activas
const sessions = new Map<string, TcpSession>();

// Obtiene o crea una sesión para un usuario
async function getSession(username: string): Promise<TcpSession> {
  let session = sessions.get(username);
  if (!session) {
    session = new TcpSession();
    const userId = await session.connect(username);
    sessions.set(username, session);
  }
  return session;
}

// Convierte username a user ID
async function getUserIdByUsername(username: string, session: TcpSession): Promise<number> {
  return session.getUserId() || 1;
}

// Convierte nombre de grupo a group ID
async function getGroupIdByName(groupName: string): Promise<number> {
  return Math.abs(groupName.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0));
}

// Obtiene el historial de mensajes de un usuario o grupo
router.get("/", async (req, res) => {
  const parsed = HistoryQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ 
      ok: false, 
      error: parsed.error.errors.map(e => e.message).join(", ") 
    });
  }

  const { user, group } = parsed.data;

  try {
    const queryUser = user || "default";
    
    const session = await getSession(queryUser);
    
    let response: string;
    if (user) {
      const userId = await getUserIdByUsername(user, session);
      response = await session.sendCommand({
        kind: "GET_HISTORY_USER",
        user,
        userId,
      });
    } else {
      const groupId = await getGroupIdByName(group!);
      response = await session.sendCommand({
        kind: "GET_HISTORY_GROUP",
        group: group!,
        groupId,
      });
    }

    const data = decode(response);
    
    if (data.error) {
      return res.status(400).json({ ok: false, error: data.error });
    }

    // Formatea los mensajes
    const messages = data.messages || [];
    const formattedMessages = messages.map((msg: any) => {
      if (msg.type === "audio" || msg.type === "PRIVADO_AUDIO" || msg.type === "GRUPO_AUDIO") {
        return {
          id: `aud-${msg.audio_id || msg.id || Date.now()}`,
          from: msg.sender_name || msg.sender,
          toUser: msg.type === "PRIVADO_AUDIO" ? user : undefined,
          toGroup: msg.type === "GRUPO_AUDIO" ? msg.group_name || group : undefined,
          type: "audio",
          audioId: `file-${msg.audio_id || msg.id}`,
          durationMs: msg.duration_ms || 0,
          timestamp: msg.timestamp ? new Date(msg.timestamp).getTime() : Date.now(),
        };
      } else {
        return {
          id: `msg-${msg.id || Date.now()}`,
          from: msg.sender_name || msg.sender,
          toUser: msg.type === "PRIVADO" ? user : undefined,
          toGroup: msg.type === "GRUPO" ? msg.group_name || group : undefined,
          type: "text",
          text: msg.content || msg.text,
          timestamp: msg.timestamp ? new Date(msg.timestamp).getTime() : Date.now(),
        };
      }
    });

    return res.json({ 
      ok: true, 
      data: { messages: formattedMessages } 
    });
  } catch (e: any) {
    console.error("[HISTORIAL] Error:", e);
    return res.status(502).json({ 
      ok: false, 
      error: e.message || "Error al obtener el historial" 
    });
  }
});

export default router;

