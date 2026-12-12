import type { AuthRequest } from "../middlewares/auth";
import type { Response } from "express";
import User from "../models/User";
import cloudinary from "../config/cloudinary";
import { Readable } from "node:stream";
import { broadcastUserUpdate } from "../socket/socketManager";

export const getUsers = async (req: AuthRequest, res: Response) => {
  const users = await User.find({ _id: { $ne: req.user?.id } }).select(
    "name email handle avatar bio isOnline lastSeen",
  );
  res.json({ success: true, users });
};

export const searchUsers = async (req: AuthRequest, res: Response) => {
  const { query } = req.query;
  if (!query || typeof query !== "string") {
    res.json({ success: true, users: [] });
    return;
  }

  const regex = await RegExp(query);
  const users = await User.find({
    _id: { $ne: req.user?.id },
    $or: [{ name: regex }, { email: regex }, { handle: regex }],
  }).select("name email handle avatar bio isOnline lastSeen");

  res.json({ success: true, users });
};
export const getProfile = async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user?.id);
  if (!user) {
    res.status(404).json({ success: false, message: "User not found" });
  }
  res.json({ success: true, user });
};

export const updateProfile = async (req: AuthRequest, res: Response) => {
  const { name, bio, handle } = req.body;
  const file = req.file;

  if (handle) {
    const handleExists = await User.findOne({
      handle,
      _id: { $ne: req.user?.id },
    });
    if (handleExists) {
      res
        .status(400)
        .json({ success: false, message: "Handle already in use" });
      return;
    }
  }
  let avatarUrl = "";
  if (file) {
    try {
      const uploadPromise = new Promise<{ secure_url: string }>(
        (resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            { folder: "messenger_chat_avatar" },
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
      avatarUrl = result.secure_url;
    } catch (error) {
      console.error("Avatar Upload Error: ", error);
      res.status(500).json({ success: false, message: "Avatar upload failed" });
    }

    const updateData: any = {
      ...(name && { name }),
      ...(bio !== undefined && { bio }),
      ...(handle && { handle: handle.toLowercase().trim() }),
    };
    if (avatarUrl) {
      updateData.avatar = avatarUrl;
    }
    const updated = await User.findByIdAndUpdate(req.user?.id, updateData, {
      returnDocument: "after",
    });

    if (updated) {
      broadcastUserUpdate(updated);
    }
    res.json({ success: true, user: updated });
  }
};
