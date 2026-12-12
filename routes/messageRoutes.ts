import { Router } from "express";
import {
  deleteConversation,
  getConversation,
  getMessges,
  getOrCreateConversation,
  sendMessage,
} from "../controllers/messageController";
import upload from "../middlewares/upload";
import { authMiddleware } from "../middlewares/auth";

const messageRouter = Router();
messageRouter.use(authMiddleware);

messageRouter.get("/conversations", getConversation);
messageRouter.get("/conversarions/:conversationId/messages", getMessges);
messageRouter.get("/conversations/with/:targetUserId", getOrCreateConversation);
messageRouter.post("/send", upload.single("file"), sendMessage);
messageRouter.get("/conversations/:conversationsId", deleteConversation);

messageRouter.delete("/conversations/:conversationId", deleteConversation);
export default messageRouter;
