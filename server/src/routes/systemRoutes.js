import express from "express";
import { getSystemHealth } from "../controllers/systemController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";

const router = express.Router();

// Only allow Admins to view system health metrics
router.get("/health", protect, admin, getSystemHealth);

export default router;
