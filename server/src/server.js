import dotenv from "dotenv";
dotenv.config();

import http from "http";
import { Server as SocketIO } from "socket.io";
import app from "./app.js";
import connectDB from "./config/database.js";
import logger from "./config/logger.js";
import { connectMessageBroker } from "./utils/messageBroker.js";
import { seedDefaultTemplates } from "./controllers/notificationTemplateController.js";
import { seedNotificationTriggers } from "./utils/seedTriggers.js";
import { seedNotificationTemplates } from "./utils/seedTemplates.js";
import { initCronJobs } from "./utils/cronJobs.js";

// Connect to database
connectDB();
// Connect to Message broker
connectMessageBroker();
// Seed Notification Templates
seedDefaultTemplates();
// Seed Notification Triggers (upsert-only — admin changes are preserved)
seedNotificationTriggers();
// Seed Monetization Notification Templates (upsert-only)
seedNotificationTemplates();
// Initialize Scheduled Jobs
initCronJobs();

const PORT = process.env.MAIN_SERVER_PORT || 5000;

const httpServer = http.createServer(app);

// ── Socket.io Setup ────────────────────────────────────────────────
const io = new SocketIO(httpServer, {
    cors: { origin: "*", methods: ["GET", "POST"] }
});

// Make io accessible inside controllers via req.app.get("io")
app.set("io", io);

io.on("connection", (socket) => {
    logger.info(`Socket connected: ${socket.id}`);

    // User joins their ticket room to receive real-time messages
    socket.on("join_ticket", (ticketId) => {
        socket.join(`ticket_${ticketId}`);
        logger.info(`Socket ${socket.id} joined ticket_${ticketId}`);
    });

    // Admin joins admin room to get new ticket notifications
    socket.on("join_admin", () => {
        socket.join("admin_room");
        logger.info(`Admin socket ${socket.id} joined admin_room`);
    });

    socket.on("disconnect", () => {
        logger.info(`Socket disconnected: ${socket.id}`);
    });
});
// ──────────────────────────────────────────────────────────────────

const server = httpServer.listen(PORT, () => {
    logger.info(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
});

// Increase server timeout for file uploads (2 minutes)
server.setTimeout(120000);

// Handle unhandled promise rejections
process.on("unhandledRejection", (err) => {
    logger.error(`Error: ${err.message}`);
    server.close(() => process.exit(1));
});

// Handle uncaught exceptions
process.on("uncaughtException", (err) => {
    logger.error(`Uncaught Exception: ${err.message}`);
    process.exit(1);
});

