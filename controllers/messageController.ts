import cloudinary from "../config/cloudinary";
import type { AuthRequest } from "../middlewares/auth";
import Conversation from "../models/Conversation";
import { type Response } from "express";
import { Readable } from "node:stream";
import Message from "../models/Message";
import { handleConversationEvent } from "../socket/socketManager";

async function findConversation(userId: string, otherId: string) {
  return Conversation.findOne({
    $and: [
      {
        participants: { $elemMatch: { $eq: userId } },
      },
      {
        participants: { $elemMatch: { $eq: otherId } },
      },
      {
        $expr: { $eq: [{ $size: "$participants" }, 2] },
      },
    ],
  } as any);
}

export const getOrCreateConversation = async (
  req: AuthRequest,
  res: Response,
) => {
  const userId = req.user!.id;

  const targetUserId = String(req.params.targetUserId);
  let conversation: any = await findConversation(userId, targetUserId);
  if (conversation) {
    await conversation.populate(
      "participants",
      "name email handle avatar isOnline lastSeen",
    );
    await conversation.populate("lastMessage");
  } else {
    conversation = await Conversation.create({
      participants: [userId, String(targetUserId)],
    });
    await conversation.populate(
      "participants",
      "name email handle avatar isOnline lastSeen",
    );
  }
  const other = (conversation.participants as any[]).find((p: any) =>
    String(p._id !== userId),
  );

  res.json({
    success: true,
    conversation: {
      _id: conversation._id,
      participant: other,
      lastMessage: conversation.lastMessage,
    },
  });
};

export const getConversation = async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const conversations = await Conversation.find({
    participants: { $in: [userId] },
  })
    .populate("participants", "name email handle avatar isOnline lastSeen")
    .populate("lastMessage")
    .sort({ updatedAt: -1 });
  const shaped = conversations.map((c) => {
    const other = (c.participants as any[]).find(
      (p: any) => String(p._id) !== userId,
    );
    return {
      _id: c._id,
      isGroup: false,
      participant: other,
      lastMessage: c.lastMessage,
      updatedAt: c.updatedAt,
    };
  });
  res.json({ success: true, conversations: shaped });
};

export const sendMessage = async (req: AuthRequest, res: Response) => {
  const senderId = req.user?.id;
  const { receiverId, conversationId, text } = req.body;
  const file = req.file;
  if ((!receiverId && !conversationId) || (!text?.trim() && !file)) {
    res.status(400).json({
      success: false,
      message: "receiverId/conversationId and (text or file) are required",
    });
    return;
  }
  let mediaUrl = "";
  let mediaType: "image" | "video" | undefined;
  if (file) {
    try {
      const resourceType = file.mimetype.startsWith("video")
        ? "video"
        : "image";
      const mediaType = resourceType;
      const uploadPromise = new Promise<{ secure_url: string }>(
        (resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            { folder: "messenger_chat", resource_type: resourceType },
            (error, result) => {
              if (error) reject(error);
              else resolve(result as any);
            },
          );
          const readableStream = new Readable();
          readableStream.push(file.buffer);
          readableStream.push(null);
          readableStream.pipe(uploadStream);
        },
      );
      const result = await uploadPromise;
      mediaUrl = result.secure_url;
    } catch (error) {
      console.error("Media Upload Error: ", error);
      res.status(500).json({ success: false, message: "Media upload failed" });
    }
  }
  let conversation;
  if (conversationId) {
    conversation = await Conversation.findOne({
      _id: conversationId,
      participants: { $in: [senderId!] },
    });
  } else {
    conversation = await findConversation(senderId!, receiverId);
    if (!conversation) {
      conversation = await Conversation.create({
        participants: [senderId, receiverId],
      });
    }
  }
  if (!conversation) {
    res.status(404).json({ success: false, message: "Converstaion not found" });
    return;
  }
  const message = await Message.create({
    sender: senderId,
    receiver:
      receiverId ||
      conversation.participants.find((p) => String(p) !== senderId),
    conversationId: conversation._id,
    text: text?.trim(),
    mediaUrl: mediaUrl || undefined,
    mediaType,
  });
  conversation.lastMessage = message._id as any;
  conversation.updatedAt = new Date();
  await conversation.save();
  res.status(201).json({ success: true, message });
};

export const getMessges = async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { conversationId } = req.params;
  const conversation = await Conversation.findOne({
    _id: conversationId,
    participants: { $in: [userId] },
  });
  if (!conversation) {
    res.status(404).json({ success: false, message: "Conversation not found" });
    return;
  }
  const messages = await Message.find({ conversationId }).sort({
    createdAt: 1,
  });
  await Message.updateMany(
    { conversationId, receiver: userId, read: false },
    { read: true },
  );
  res.json({ success: true, messages });
};

export const deleteConversation = async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { conversationId } = req.params;
  try {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      res
        .status(404)
        .json({ success: false, message: "Conversation not found" });
      return;
    }

    const isParticipant = conversation.participants.some(
      (p) => String(p) === userId,
    );

    if (!isParticipant) {
      res.status(403).json({
        success: false,
        message: "Not authorized to delete this conversation",
      });
      return;
    }

    await handleConversationEvent(userId, String(conversationId), {
      type: "chat_deleted",
      conversationId,
    });

    await Message.deleteMany({ conversationId });

    await Conversation.findByIdAndDelete(conversation);

    res.json({ success: true, message: "Chat deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server Error: ", error });
  }
};
