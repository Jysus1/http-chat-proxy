import { Router } from "express";
import { SendToUserSchema, SendToGroupSchema } from "../lib/validators.js";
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

// Convierte username a user ID (simplificado)
async function getUserIdByUsername(username: string, session: TcpSession): Promise<number> {
  return session.getUserId() || 1;
}

// Convierte nombre de grupo a group ID (simplificado)
async function getGroupIdByName(groupName: string): Promise<number> {
  return Math.abs(groupName.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0));
}

// Envía un mensaje de texto a un usuario o grupo
router.post("/", async (req, res) => {
  const userParse = SendToUserSchema.safeParse(req.body);
  const groupParse = SendToGroupSchema.safeParse(req.body);

  if (!userParse.success && !groupParse.success) {
    return res.status(400).json({ 
      ok: false, 
      error: "Cuerpo de petición inválido. Proporciona {from, toUser, text} o {from, toGroup, text}" 
    });
  }

  try {
    const isGroup = groupParse.success;
    const payload = isGroup ? groupParse.data : userParse.data;
    const from = payload.from;

    const session = await getSession(from);
    const fromId = session.getUserId()!;

    let response: string;
    if (isGroup) {
      const { toGroup, text } = payload as typeof groupParse.data;
      const toGroupId = await getGroupIdByName(toGroup);
      
      response = await session.sendCommand({
        kind: "SEND_TO_GROUP",
        from,
        fromId,
        toGroup,
        toGroupId,
        text,
      });
    } else {
      const { toUser, text } = payload as typeof userParse.data;
      const toUserId = await getUserIdByUsername(toUser, session);
      
      response = await session.sendCommand({
        kind: "SEND_TO_USER",
        from,
        fromId,
        toUser,
        toUserId,
        text,
      });
    }

    const data = decode(response);
    
    if (data.error) {
      return res.status(400).json({ ok: false, error: data.error });
    }

    return res.json({ 
      ok: true, 
      data: { 
        messageId: data.messageId || `msg-${Date.now()}`,
        timestamp: data.timestamp || Date.now()
      } 
    });
  } catch (e: any) {
    console.error("[MENSAJES] Error:", e);
    return res.status(502).json({ 
      ok: false, 
      error: e.message || "Error al enviar mensaje" 
    });
  }
});

export default router;

