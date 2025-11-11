import { z } from "zod";

export const CreateGroupSchema = z.object({
  name: z.string().min(1, "El nombre del grupo es requerido"),
  members: z.array(z.string().min(1, "El nombre de usuario del miembro no puede estar vacío")).min(1, "Se requiere al menos un miembro"),
});

export const SendToUserSchema = z.object({
  from: z.string().min(1, "El nombre de usuario del remitente es requerido"),
  toUser: z.string().min(1, "El nombre de usuario del destinatario es requerido"),
  text: z.string().min(1, "El texto del mensaje es requerido"),
});

export const SendToGroupSchema = z.object({
  from: z.string().min(1, "El nombre de usuario del remitente es requerido"),
  toGroup: z.string().min(1, "El nombre del grupo es requerido"),
  text: z.string().min(1, "El texto del mensaje es requerido"),
});

export const HistoryQuerySchema = z.object({
  user: z.string().optional(),
  group: z.string().optional(),
}).refine(
  (data) => data.user || data.group,
  { message: "Se requiere el parámetro 'user' o 'group'" }
);

