import { clerkClient, getAuth } from "@clerk/express";
import type { NextFunction, Response, Request } from "express";
import User from "../models/User";

export interface AuthRequest extends Request {
  user?: { id: string; name: string; email: string };
}

export const authMiddleware = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) {
      res.status(401).json({ success: false, message: "Unauthenticated" });
      return;
    }

    let localUser = await User.findById(userId);

    if (!localUser) {
      const clerkUser = await clerkClient.users.getUser(userId);
      const email = clerkUser.emailAddresses[0]?.emailAddress;
      const name =
        [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") ||
        clerkUser.username ||
        "Anonymous";

      const handle =
        clerkUser.username ||
        clerkUser.emailAddresses[0]?.emailAddress.split("@")[0] ||
        userId;

      let finalHandle = handle.toLowerCase().replace(/[^a-z0-9_]/g, "");

      let handleExists = await User.findOne({ handle: finalHandle });
      let counter = 1;

      while (handleExists) {
        const testHandle = `${finalHandle}${counter}`;
        handleExists = await User.findOne({ handle: testHandle });
        if (!handleExists) {
          finalHandle = testHandle;
          break;
        }
        counter++;
      }
      localUser = await User.create({
        _id: userId,
        name,
        email: email?.toLowerCase(),
        handle: finalHandle,
        avatar: clerkUser.imageUrl || "",
        bio: "Hey there! I am using Messenger",
        isOnline: true,
        lastSeen: new Date(),
      });
    }
    req.user = {
      id: localUser._id,
      name: localUser.name,
      email: localUser.email,
    };
    next();
  } catch (error) {
    console.error("Auth Middleware Error: ", error);
    res
      .status(401)
      .json({ success: false, message: "Invalid or Expired token" });
  }
};
