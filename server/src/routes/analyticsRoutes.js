import express from "express";
import { getTestAnalysis, getSeriesAnalysis, getOverallAnalysis } from "../controllers/analyticsController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

// All require authentication
router.get("/overall", protect, getOverallAnalysis);
router.get("/test/:attemptId", protect, getTestAnalysis);
router.get("/series/:seriesId", protect, getSeriesAnalysis);

export default router;
