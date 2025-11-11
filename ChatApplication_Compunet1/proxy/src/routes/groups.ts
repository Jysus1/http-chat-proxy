import { Router } from "express";
import { CreateGroupSchema } from "../lib/validators.js";
import { TcpSession } from "../tcpClient.js";
import { decode } from "../lib/protocol.js";

const router = Router();

// Guarda las sesiones activas
const sessions = new Map<string, TcpSession>();

// Crea un nuevo grupo de chat
router.post("/", async (req, res) => {
  const parsed = CreateGroupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ 
      ok: false, 
      error: parsed.error.errors.map(e => e.message).join(", ") 
    });
  }

  const { name, members } = parsed.data;
  const creatorUsername = members[0]; // Usa el primer miembro como creador

  try {
    // Obtiene o crea la sesión para el creador
    let session = sessions.get(creatorUsername);
    if (!session) {
      session = new TcpSession();
      const userId = await session.connect(creatorUsername);
      sessions.set(creatorUsername, session);
    }

    const response = await session.sendCommand({
      kind: "CREATE_GROUP",
      name,
      members,
      userId: session.getUserId()!,
    });

    const data = decode(response);
    
    if (data.error) {
      return res.status(400).json({ ok: false, error: data.error });
    }

    return res.json({ 
      ok: true, 
      data: { 
        groupId: data.groupId || name,
        name,
        members 
      } 
    });
  } catch (e: any) {
    console.error("[GRUPOS] Error:", e);
    return res.status(502).json({ 
      ok: false, 
      error: e.message || "Error al crear el grupo" 
    });
  }
});

export default router;

