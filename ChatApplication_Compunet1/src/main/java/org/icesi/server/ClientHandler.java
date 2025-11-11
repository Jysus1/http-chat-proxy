package org.icesi.server;

import org.icesi.db.DatabaseManager;
import org.icesi.model.Message;
import org.icesi.model.VoiceMessage;

import java.io.IOException;
import java.io.ObjectInputStream;
import java.io.ObjectOutputStream;
import java.net.InetAddress;
import java.net.Socket;

public class ClientHandler implements Runnable{
    private final Socket socket;
    private final ChatServer server;
    private final DatabaseManager db;
    private ObjectOutputStream out;
    private int userId;
    private String username;

    public ClientHandler(Socket socket, ChatServer server, DatabaseManager db) {
        this.socket = socket;
        this.server = server;
        this.db = db;
    }

    @Override
    public void run() {
        try {
            out = new ObjectOutputStream(socket.getOutputStream());
            out.flush();
            ObjectInputStream in = new ObjectInputStream(socket.getInputStream());

            // Recibir login
            Object loginObj = in.readObject();
            if (loginObj instanceof String && ((String)loginObj).startsWith("LOGIN:")) {
                // Modo proxy: protocolo basado en texto
                String[] parts = ((String)loginObj).split(":", 2);
                username = parts.length > 1 ? parts[1] : "proxy_user";
                userId = db.registerUser(username);
                
                // Ignora el puerto UDP (el proxy no usa UDP)
                try {
                    in.readInt();
                } catch (Exception e) {
                    // Ignora si no se envía
                }
            } else {
                // Modo cliente normal
                username = (String) loginObj;
                userId = db.registerUser(username);

                // Recibir puerto UDP del cliente
                int udpPort = in.readInt();
                updateUserStatus("online");
                server.registerClient(userId, this, udpPort);
            }

            updateUserStatus("online");
            server.registerClient(userId, this, -1); // -1 para proxy (sin UDP)

            out.writeObject("LOGIN_SUCCESS:" + userId);
            out.flush();

            while (true) {
                Object obj = in.readObject();

                if (obj instanceof Message msg) {
                    handleMessage(msg);
                }
                else if (obj instanceof VoiceMessage voiceMsg) {
                    handleVoiceMessage(voiceMsg);
                }
                else if (obj instanceof String cmd) {
                    handleCommand(cmd);
                }
            }
        } catch (IOException | ClassNotFoundException e) {
            System.err.println("[HANDLER] Desconexión del cliente " + username + ": " + e.getMessage());
        } finally {
            cleanup();
        }
    }

    private void handleMessage(Message msg) {
        if (msg.isGroup()) {
            db.saveGroupMessage(msg.getSenderId(), msg.getRecipientId(), msg.getContent());
        } else {
            db.savePrivateMessage(msg.getSenderId(), msg.getRecipientId(), msg.getContent());
        }
        server.broadcastMessage(msg);
        System.out.println("[MSG] " + username + " -> " +
                (msg.isGroup() ? "Grupo " : "Usuario ") + msg.getRecipientId() + ": " + msg.getContent());
    }

    private void handleVoiceMessage(VoiceMessage voiceMsg) {
        if (voiceMsg.isGroup()) {
            db.saveGroupVoiceMessage(voiceMsg.getSenderId(), voiceMsg.getRecipientId(), voiceMsg.getAudioData());
        } else {
            db.savePrivateVoiceMessage(voiceMsg.getSenderId(), voiceMsg.getRecipientId(), voiceMsg.getAudioData());
        }
        server.broadcastVoiceMessage(voiceMsg);
        System.out.println("[VOICE] " + username + " envió mensaje de voz a " +
                (voiceMsg.isGroup() ? "grupo " : "usuario ") + voiceMsg.getRecipientId());
    }

    private void handleCommand(String cmd) {
        if (cmd.startsWith("CALL:")) {
            handleCall(cmd);
        }
        else if (cmd.startsWith("CALL_ACCEPTED:")) {
            handleCallAccepted(cmd);
        }
        else if (cmd.startsWith("CALL_REJECTED:")) {
            handleCallRejected(cmd);
        }
        else if (cmd.startsWith("GROUP_CALL:")) {
            handleGroupCall(cmd);
        }
        else if (cmd.startsWith("GROUP_CALL_ACCEPTED:")) {
            handleGroupCallAccepted(cmd);
        }
        else if (cmd.startsWith("GROUP_CALL_REJECTED:")) {
            handleGroupCallRejected(cmd);
        }
        else if (cmd.equals("END_CALL")) {
            handleEndCall();
        }
        else if (cmd.startsWith("STATUS_UPDATE:")) {
            handleStatusUpdate(cmd);
        }
        else if (cmd.startsWith("CREATE_GROUP:")) {
            handleCreateGroup(cmd);
        }
        else if (cmd.startsWith("SEND_MESSAGE:")) {
            handleSendMessage(cmd);
        }
        else if (cmd.startsWith("GET_HISTORY_USER:")) {
            handleGetHistoryUser(cmd);
        }
        else if (cmd.startsWith("GET_HISTORY_GROUP:")) {
            handleGetHistoryGroup(cmd);
        }
    }

    private void handleCall(String cmd) {
        String[] parts = cmd.split(":");
        if (parts.length > 1) {
            int recipientId = Integer.parseInt(parts[1]);
            ClientHandler recipient = server.getClient(recipientId);
            if (recipient != null) {
                try {
                    updateUserStatus("in_call");
                    recipient.out.writeObject("INCOMING_CALL:" + userId + ":" + username);
                    recipient.out.flush();
                    System.out.println("[CALL] " + username + " está llamando a usuario " + recipientId);
                } catch (IOException e) {
                    System.err.println("[CALL] Error estableciendo llamada: " + e.getMessage());
                }
            } else {
                try {
                    out.writeObject("CALL_ERROR:Usuario no encontrado");
                    out.flush();
                } catch (IOException e) {
                    System.err.println("[CALL] Error: " + e.getMessage());
                }
            }
        }
    }

    private void handleCallAccepted(String cmd) {
        String[] parts = cmd.split(":");
        if (parts.length > 1) {
            int callerId = Integer.parseInt(parts[1]);
            ClientHandler caller = server.getClient(callerId);
            if (caller != null) {
                try {
                    updateUserStatus("in_call");
                    db.setUserStatus(callerId, "in_call");
                    caller.out.writeObject("CALL_ACCEPTED");
                    caller.out.flush();
                    // Establecer el par de llamada en UDP
                    server.udpServer.startCallPair(userId, callerId);
                    System.out.println("[CALL] " + username + " aceptó la llamada de usuario " + callerId);
                } catch (IOException e) {
                    System.err.println("[CALL] Error aceptando llamada: " + e.getMessage());
                }
            }
        }
    }

    private void handleCallRejected(String cmd) {
        String[] parts = cmd.split(":");
        if (parts.length > 1) {
            int callerId = Integer.parseInt(parts[1]);
            ClientHandler caller = server.getClient(callerId);
            if (caller != null) {
                try {
                    caller.out.writeObject("CALL_REJECTED");
                    caller.out.flush();
                    System.out.println("[CALL] " + username + " rechazó la llamada de usuario " + callerId);
                } catch (IOException e) {
                    System.err.println("[CALL] Error rechazando llamada: " + e.getMessage());
                }
            }
        }
    }

    private void handleEndCall() {
        updateUserStatus("online");
        server.endCall(userId);
        System.out.println("[CALL] " + username + " finalizó la llamada");
    }

    private void handleGroupCall(String cmd) {
        String[] parts = cmd.split(":");
        if (parts.length > 1) {
            try {
                int groupId = Integer.parseInt(parts[1]);
                updateUserStatus("in_call");
                server.startGroupCall(groupId, userId);
                System.out.println("[GROUP_CALL] ✓ " + username + " inició llamada grupal #" + groupId);
            } catch (NumberFormatException e) {
                System.err.println("[GROUP_CALL] ✗ Error: " + e.getMessage());
            }
        }
    }

    private void handleGroupCallAccepted(String cmd) {
        String[] parts = cmd.split(":");
        if (parts.length > 1) {
            try {
                int groupId = Integer.parseInt(parts[1]);
                updateUserStatus("in_call");
                System.out.println("[GROUP_CALL] ✓ " + username + " se unió a la llamada grupal #" + groupId);
            } catch (NumberFormatException e) {
                System.err.println("[GROUP_CALL] ✗ Error: " + e.getMessage());
            }
        }
    }

    private void handleGroupCallRejected(String cmd) {
        String[] parts = cmd.split(":");
        if (parts.length > 1) {
            try {
                int groupId = Integer.parseInt(parts[1]);
                updateUserStatus("online");
                System.out.println("[GROUP_CALL] ✓ " + username + " rechazó la llamada grupal #" + groupId);
            } catch (NumberFormatException e) {
                System.err.println("[GROUP_CALL] ✗ Error: " + e.getMessage());
            }
        }
    }

    private void handleStatusUpdate(String cmd) {
        String[] parts = cmd.split(":");
        if (parts.length > 1) {
            String status = parts[1];
            db.setUserStatus(userId, status);
            server.broadcastStatusUpdate(userId, status);
        }
    }

    private void updateUserStatus(String status) {
        db.setUserStatus(userId, status);
    }

    private void handleCreateGroup(String cmd) {
        try {
            // Formato: CREATE_GROUP:nombre:miembro1,miembro2,...:idCreador
            String[] parts = cmd.split(":", 4);
            if (parts.length >= 4) {
                String groupName = parts[1];
                String[] memberUsernames = parts[2].split(",");
                int creatorId = Integer.parseInt(parts[3]);
                
                int groupId = db.createGroup(groupName, creatorId);
                
                // Agrega los miembros
                for (String memberUsername : memberUsernames) {
                    int memberId = db.getUserIdByUsername(memberUsername.trim());
                    if (memberId != -1) {
                        db.addGroupMember(groupId, memberId);
                    }
                }
                
                out.writeObject("GROUP_CREATED:" + groupId);
                out.flush();
                System.out.println("[GRUPO] Grupo '" + groupName + "' creado (ID: " + groupId + ")");
            } else {
                out.writeObject("ERROR:Formato inválido de CREATE_GROUP");
                out.flush();
            }
        } catch (Exception e) {
            try {
                out.writeObject("ERROR:" + e.getMessage());
                out.flush();
            } catch (IOException ioEx) {
                System.err.println("[GRUPO] Error: " + ioEx.getMessage());
            }
            System.err.println("[GRUPO] Error creando grupo: " + e.getMessage());
        }
    }

    private void handleSendMessage(String cmd) {
        try {
            // Formato: SEND_MESSAGE:fromId:toId:texto:esGrupo
            String[] parts = cmd.split(":", 5);
            if (parts.length >= 5) {
                int fromId = Integer.parseInt(parts[1]);
                int toId = Integer.parseInt(parts[2]);
                String text = parts[3].replace("\\n", "\n").replace("\\r", "\r").replace("\\:", ":");
                boolean isGroup = Boolean.parseBoolean(parts[4]);
                
                Message msg = new Message(fromId, toId, text, isGroup);
                handleMessage(msg);
                
                out.writeObject("MESSAGE_SENT:" + System.currentTimeMillis());
                out.flush();
            } else {
                out.writeObject("ERROR:Formato inválido de SEND_MESSAGE");
                out.flush();
            }
        } catch (Exception e) {
            try {
                out.writeObject("ERROR:" + e.getMessage());
                out.flush();
            } catch (IOException ioEx) {
                System.err.println("[MENSAJE] Error: " + ioEx.getMessage());
            }
            System.err.println("[MENSAJE] Error enviando mensaje: " + e.getMessage());
        }
    }

    private void handleGetHistoryUser(String cmd) {
        try {
            // Formato: GET_HISTORY_USER:userId
            String[] parts = cmd.split(":");
            if (parts.length >= 2) {
                int targetUserId = Integer.parseInt(parts[1]);
                
                java.util.List<java.util.Map<String, Object>> messages = db.getHistoryForUser(targetUserId);
                
                // Convierte a formato JSON
                StringBuilder json = new StringBuilder("{\"messages\":[");
                boolean first = true;
                for (java.util.Map<String, Object> msg : messages) {
                    if (!first) json.append(",");
                    json.append("{");
                    json.append("\"id\":").append(msg.get("id")).append(",");
                    json.append("\"type\":\"").append(msg.get("type")).append("\",");
                    json.append("\"sender_name\":\"").append(msg.get("sender_name")).append("\",");
                    if (msg.get("content") != null) {
                        json.append("\"content\":\"").append(escapeJson((String)msg.get("content"))).append("\",");
                    }
                    json.append("\"timestamp\":\"").append(msg.get("timestamp")).append("\"");
                    if (msg.get("group_name") != null) {
                        json.append(",\"group_name\":\"").append(msg.get("group_name")).append("\"");
                    }
                    json.append("}");
                    first = false;
                }
                json.append("]}");
                
                out.writeObject("HISTORY:" + json.toString());
                out.flush();
            } else {
                out.writeObject("ERROR:Formato inválido de GET_HISTORY_USER");
                out.flush();
            }
        } catch (Exception e) {
            try {
                out.writeObject("ERROR:" + e.getMessage());
                out.flush();
            } catch (IOException ioEx) {
                System.err.println("[HISTORIAL] Error: " + ioEx.getMessage());
            }
            System.err.println("[HISTORIAL] Error obteniendo historial: " + e.getMessage());
        }
    }

    private void handleGetHistoryGroup(String cmd) {
        try {
            // Formato: GET_HISTORY_GROUP:groupId
            String[] parts = cmd.split(":");
            if (parts.length >= 2) {
                int groupId = Integer.parseInt(parts[1]);
                
                java.util.List<java.util.Map<String, Object>> messages = db.getHistoryForGroup(groupId);
                
                // Convierte a formato JSON
                StringBuilder json = new StringBuilder("{\"messages\":[");
                boolean first = true;
                for (java.util.Map<String, Object> msg : messages) {
                    if (!first) json.append(",");
                    json.append("{");
                    json.append("\"id\":").append(msg.get("id")).append(",");
                    json.append("\"type\":\"").append(msg.get("type")).append("\",");
                    json.append("\"sender_name\":\"").append(msg.get("sender_name")).append("\",");
                    if (msg.get("content") != null) {
                        json.append("\"content\":\"").append(escapeJson((String)msg.get("content"))).append("\",");
                    }
                    json.append("\"timestamp\":\"").append(msg.get("timestamp")).append("\"");
                    if (msg.get("group_name") != null) {
                        json.append(",\"group_name\":\"").append(msg.get("group_name")).append("\"");
                    }
                    json.append("}");
                    first = false;
                }
                json.append("]}");
                
                out.writeObject("HISTORY:" + json.toString());
                out.flush();
            } else {
                out.writeObject("ERROR:Formato inválido de GET_HISTORY_GROUP");
                out.flush();
            }
        } catch (Exception e) {
            try {
                out.writeObject("ERROR:" + e.getMessage());
                out.flush();
            } catch (IOException ioEx) {
                System.err.println("[HISTORIAL] Error: " + ioEx.getMessage());
            }
            System.err.println("[HISTORIAL] Error obteniendo historial: " + e.getMessage());
        }
    }

    private String escapeJson(String str) {
        if (str == null) return "";
        return str.replace("\\", "\\\\")
                  .replace("\"", "\\\"")
                  .replace("\n", "\\n")
                  .replace("\r", "\\r")
                  .replace("\t", "\\t");
    }

    public void sendMessage(Message msg) throws IOException {
        out.writeObject(msg);
        out.flush();
    }

    public void sendVoiceMessage(VoiceMessage voiceMsg) throws IOException {
        out.writeObject(voiceMsg);
        out.flush();
    }

    private void cleanup() {
        updateUserStatus("offline");
        server.unregisterClient(userId);
        try {
            if (out != null) {
                out.close();
            }
            socket.close();
        } catch (IOException e) {
            System.err.println("[HANDLER] Error cerrando socket: " + e.getMessage());
        }
    }

    public ObjectOutputStream getOut() {
        return out;
    }

    public Socket getSocket() {
        return socket;
    }

    public String getUsername() {
        return username;
    }
}
