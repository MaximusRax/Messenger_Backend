import express from "express";
import type { NextFunction, Request, Response } from "express";
import cors from "cors";
import connectDB from "./config/db";
import { clerkMiddleware } from "@clerk/express";
import userRouter from "./routes/userRoutes";
import messageRouter from "./routes/messageRoutes";

const app = express();
await connectDB();
app.use(cors());
app.use(express.json());
app.use(clerkMiddleware());

const PORT = process.env.PORT || 3000;

app.get("/", (req, res) => {
  res.send(`Welcome to / `);
});
app.use("/api/users", userRouter);
app.use("/api/messages", messageRouter);

app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error);
  res.status(500).json({
    success: false,
    message: error?.message || "Something went Wrong",
  });
});

app.listen(PORT, (err) => {
  if (err) {
    console.error(`Unable to Start Server Error: ${err}`);
    process.exit();
  }
  console.info(`Server Started at PORT :${PORT} `);
});

process.on("SIGINT", (sc) => {
  console.log(`\nShutdown initiated [${sc}]`);

  console.log(`Shuting down...`);
  process.exit();
});
