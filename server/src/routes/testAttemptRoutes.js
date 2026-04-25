import {
    startTestAttempt,
    saveAnswer,
    submitTest,
    getUserAttemptsForSeries,
    getAttemptSolutions,
    getMyProfile
} from "../controllers/testAttemptController.js";
import { protect } from "../middleware/authMiddleware.js";
import express from "express";

const router = express.Router();

// All require authentication
router.post("/:testId/start", protect, startTestAttempt);
router.put("/:attemptId/save-answer", protect, saveAnswer);
router.post("/:attemptId/submit", protect, submitTest);
router.get("/my-profile", protect, getMyProfile);
router.get("/series/:seriesId", protect, getUserAttemptsForSeries);
router.get("/:attemptId/solutions", protect, getAttemptSolutions);

export default router;
