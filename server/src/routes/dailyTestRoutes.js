import {
    getTodaysDailyTest,
    startDailyTest,
    saveDailyTestAnswer,
    submitDailyTest,
    getDailyTestSolutions,
    getDailyTestLeaderboard,
    getMyDailyTestStats,
    getDailyTestResult
} from "../controllers/dailyTestController.js";
import {
    createDailyTest,
    getDailyTestsBySeriesId,
    getDailyTestById,
    updateDailyTest,
    deleteDailyTest,
    toggleDailyTestStatus
} from "../controllers/dailyTestAdminController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import express from "express";

const router = express.Router();

// Public routes - no auth required for viewing today's test
router.get("/today", getTodaysDailyTest);

// Admin routes - scoped to test series
router.post("/admin/series/:seriesId", protect, admin, createDailyTest);
router.get("/admin/series/:seriesId", protect, admin, getDailyTestsBySeriesId);
router.get("/admin/series/:seriesId/:id", protect, admin, getDailyTestById);
router.put("/admin/series/:seriesId/:id", protect, admin, updateDailyTest);
router.delete("/admin/series/:seriesId/:id", protect, admin, deleteDailyTest);
router.patch("/admin/series/:seriesId/:id/toggle", protect, admin, toggleDailyTestStatus);

// User routes - require authentication
router.post("/start", protect, startDailyTest);
router.put("/:attemptId/save-answer", protect, saveDailyTestAnswer);
router.post("/:attemptId/submit", protect, submitDailyTest);
router.get("/solutions/:dailyTestId", protect, getDailyTestSolutions);
router.get("/leaderboard", protect, getDailyTestLeaderboard);
router.get("/my-stats", protect, getMyDailyTestStats);
router.get("/result/:attemptId", protect, getDailyTestResult);

export default router;
