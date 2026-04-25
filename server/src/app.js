
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import morgan from "morgan";
import mongoSanitize from "@exortek/express-mongo-sanitize";
import { xss } from "express-xss-sanitizer";

import authRoutes from "./routes/authRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import testSeriesRoutes from "./routes/testSeriesRoutes.js";
import testCategoryRoutes from "./routes/testCategoryRoutes.js";
import testRoutes from "./routes/testRoutes.js";
import questionRoutes from "./routes/questionRoutes.js";
import studyMaterialRoutes from "./routes/studyMaterialRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import testAttemptRoutes from "./routes/testAttemptRoutes.js";
import supportRoutes from "./routes/supportRoutes.js";
import doubtRoutes from "./routes/doubtRoutes.js";
import dailyTestRoutes from "./routes/dailyTestRoutes.js";
import liveTestRoutes from "./routes/liveTestRoutes.js";
import aiDoubtRoutes from "./routes/aiDoubtRoutes.js";
import bannerRoutes from "./routes/bannerRoutes.js";
import accessRoutes from "./routes/accessRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import notificationTriggerRoutes from "./routes/notificationTriggerRoutes.js";
import systemCronRoutes from "./routes/systemCronRoutes.js";
import systemRoutes from "./routes/systemRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import monetizationRoutes from "./routes/monetizationRoutes.js";
import { trackApiHits } from "./controllers/systemController.js";
import { errorHandler } from "./middleware/errorMiddleware.js";


const app = express();

app.use(trackApiHits); // Track all API invocations

// Body parser with increased limits for file uploads
app.use(express.json({ limit: "100mb" }));
app.use(express.urlencoded({ extended: true, limit: "100mb" }));

// Security Middlewares
app.use(helmet());

const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map(origin => origin.trim())
    : ["http://localhost:3001"];

console.log("Allowed Origins:", allowedOrigins);
app.use(cors({ origin: allowedOrigins }));

app.use(mongoSanitize());
app.use(xss());

// Logging
if (process.env.NODE_ENV === "development") {
    app.use(morgan("dev"));
}

// Special handling for upload endpoint - higher rate limit
const uploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 50, // Allow 50 uploads per 15 minutes per IP
    skip: (req) => !req.path.includes('/support/upload'),
    message: "Too many uploads. Please wait before trying again."
});
app.use("/api", uploadLimiter);

// Default rate limiting for other endpoints
const generalLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, // 10 mins
    max: 100,
    skip: (req) => req.path.includes('/support/upload'),
});
app.use("/api", generalLimiter);

app.use((req, res, next) => {
    console.log("Request URL:", req.method, req.url);
    next();
});

// Mount routers
app.use("/api/auth", authRoutes);
app.use("/api/category", categoryRoutes);
app.use("/api/test-series", testSeriesRoutes);
app.use("/api/test-category", testCategoryRoutes);
app.use("/api/test", testRoutes);
app.use("/api/question", questionRoutes);
app.use("/api/study-material", studyMaterialRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/test-attempt", testAttemptRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/doubt", doubtRoutes);
app.use("/api/daily-test", dailyTestRoutes);
app.use("/api/live-test", liveTestRoutes);
app.use("/api/ai-doubt", aiDoubtRoutes);
app.use("/api/banners", bannerRoutes);
app.use("/api/access", accessRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin", notificationTriggerRoutes);
app.use("/api/admin", systemCronRoutes);
app.use("/api/system", systemRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/admin/monetization", monetizationRoutes);

// Error handler
app.use(errorHandler);

export default app;
