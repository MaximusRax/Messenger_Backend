import cloudinary from "../config/cloudinary";
import type { AuthRequest } from "../middlewares/auth";
import type { Response } from "express";
import { Readable } from "node:stream";
import Story from "../models/Story";

export const createStory = async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const file = req.file;
  if (!file) {
    res.status(400).json({ success: false, message: "Media File is required" });
    return;
  }
  if (file) {
    try {
      const resourceType = file.mimetype.startsWith("video")
        ? "video"
        : "image";
      const uploadPromise = new Promise<{ secure_url: string }>(
        (resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            { folder: "messenger_chat_stories", resource_type: resourceType },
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
      const story = await Story.create({
        user: userId,
        mediaUrl: result.secure_url,
        mediaType: resourceType,
      });
      await story.populate("user", "name avatar handle");
      res.status(201).json({ success: true, story });
    } catch (error) {
      console.error("Story Upload Error: ", error);
      res.status(500).json({ success: false, message: "Story upload failed" });
    }
  }
};

export const getStories = async (req: AuthRequest, res: Response) => {
  const stories = await Story.find()
    .sort({ createAt: -1 })
    .populate("user", "name avatar handle");
  const grouped: any = {};
  stories.forEach((s: any) => {
    const uId = String(s.user._id);
    if (!grouped[uId]) {
      grouped[uId] = {
        user: s.user,
      };
    }
    grouped[uId].stories.push(s);
  });
  res.json({ success: true, stories: Object.values(grouped) });
};
