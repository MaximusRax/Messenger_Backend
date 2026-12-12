import { verifyToken } from "@clerk/express";
import type { IncomingMessage } from "node:http";
import { WebSocket, WebSocketServer, type Server } from "ws";
import User from "../models/User";
import Conversation from "../models/Conversation";

const onlineUsers = new Map<string, WebSocket>();

export function initSocketServer(server: any) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", async (ws: WebSocket, req: IncomingMessage) => {
    console.log("Client Connected");
    const url = new URL(req.url!, `http://${req.headers.host}`);
    const token = url.searchParams.get("token");
    if (!token) {
      ws.close(1008, "No Token");
      return;
    }
    let userId: string;
    try {
      const decoded = await verifyToken(token, {
        secretKey: process.env.CLERK_SECRET_KEY,
      });
      userId = decoded.sub;
    } catch (error) {
      console.error("WS verification Error: ", error);
      ws.close(1008, "Invalid token");
      return;
    }
    onlineUsers.set(userId, ws);
    await User.findByIdAndUpdate(userId, { isOnline: true });
    broadcastOnlineStatus(userId, true);
    ws.on("message", (data: Buffer) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === "message") {
          const { receiverId, conversationId, payload } = msg;
          if (conversationId) {
            handleConversationEvent(userId, conversationId, {
              type: "message",
              payload,
            });
          } else if (receiverId) {
            const receiverWs = onlineUsers.get(receiverId);
            if (receiverWs?.readyState === WebSocket.OPEN) {
              receiverWs.send(JSON.stringify({ type: "message", payload }));
            }
          }
        }
        if (msg.type === "typing") {
          const { receiverId, conversationId, isTyping } = msg;
          if (conversationId) {
            handleConversationEvent(userId, conversationId, {
              type: "typing",
              senderId: userId,
              isTyping,
            });
          } else if (receiverId) {
            const receiverWs = onlineUsers.get(receiverId);
            if (receiverWs?.readyState === WebSocket.OPEN) {
              receiverWs.send(
                JSON.stringify({ type: "typing", senderId: userId, isTyping }),
              );
            }
          }
        }
      } catch (error) {
        console.error("Error processing Message: ", error);
      }
    });
    wss.on("close", async () => {
      onlineUsers.delete(userId);
      console.log("Client Disconnected");
      await User.findByIdAndUpdate(userId, {
        isOnline: false,
        lastSeen: new Date(),
      });
      broadcastOnlineStatus(userId, false);
    });
  });

  return wss;
}

export function broadcastOnlineStatus(userId: string, isOnline: boolean) {
  const payload = JSON.stringify({ type: "online_status", userId, isOnline });
  onlineUsers.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  });
}

export async function handleConversationEvent(
  senderId: string,
  conversationId: string,
  event: any,
) {
  try {
    const conversarions = await Conversation.findById(conversationId);
    if (!conversarions) return;
    const payload = JSON.stringify(event);
    conversarions.participants.forEach((pId) => {
      const participantId = String(pId);
      if (participantId === senderId) return;
      const ws = onlineUsers.get(participantId);
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    });
  } catch (error) {
    console.error("Conversation Event Error: ", error);
  }
}

export function broadcastUserUpdate(user: any) {
  const payload = JSON.stringify({ type: "user_update", user });
  onlineUsers.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  });
}

export { onlineUsers };
