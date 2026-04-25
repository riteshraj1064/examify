import {
    getAllLiveTests,
    getLiveTestDetails,
    startLiveTest,
    saveLiveTestAnswer,
    submitLiveTest,
    getLiveTestSolutions,
    getLiveTestLeaderboard,
    getMyLiveTestAttempts,
    getLiveTestResult
} from "../controllers/liveTestController.js";
import {
    createLiveTest,
    getLiveTestsBySeriesId,
    getLiveTestById,
    updateLiveTest,
    deleteLiveTest,
    toggleLiveTestVisibility,
    getLiveTestStats
} from "../controllers/liveTestAdminController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";
import express from "express";

const router = express.Router();

// Public routes - no auth required
router.get("/", getAllLiveTests);
router.get("/:liveTestId", getLiveTestDetails);

// Admin routes - scoped to test series
router.post("/admin/series/:seriesId", protect, admin, requirePermission("live-test"), createLiveTest);
router.get("/admin/series/:seriesId", protect, admin, requirePermission("live-test"), getLiveTestsBySeriesId);
router.get("/admin/series/:seriesId/:id", protect, admin, requirePermission("live-test"), getLiveTestById);
router.put("/admin/series/:seriesId/:id", protect, admin, requirePermission("live-test"), updateLiveTest);
router.delete("/admin/series/:seriesId/:id", protect, admin, requirePermission("live-test"), deleteLiveTest);
router.patch("/admin/series/:seriesId/:id/toggle-visibility", protect, admin, requirePermission("live-test"), toggleLiveTestVisibility);
router.get("/admin/series/:seriesId/:id/stats", protect, admin, requirePermission("live-test"), getLiveTestStats);

// Protected user routes
router.post("/:liveTestId/start", protect, startLiveTest);
router.put("/:attemptId/save-answer", protect, saveLiveTestAnswer);
router.post("/:attemptId/submit", protect, submitLiveTest);
router.get("/:attemptId/solutions", protect, getLiveTestSolutions);
router.get("/:liveTestId/leaderboard", protect, getLiveTestLeaderboard);
router.get("/my-attempts", protect, getMyLiveTestAttempts);
router.get("/result/:attemptId", protect, getLiveTestResult);

export default router;
