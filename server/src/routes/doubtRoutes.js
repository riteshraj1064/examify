import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";
import {
    createDoubt,
    getDoubtsByQuestion,
    getDoubtById,
    addAnswer,
    voteAnswer,
    addComment,
    markBestAnswer,
    followDoubt,
    getMyDoubts,
    adminListDoubts,
    adminDeleteDoubt,
    adminDeleteAnswer,
    adminPinAnswer,
    adminDoubtAnalytics,
} from "../controllers/doubtController.js";

const router = express.Router();

// ─── User: Doubts ─────────────────────────────────────────────────
router.post("/", protect, createDoubt);
router.get("/question/:questionId", protect, getDoubtsByQuestion);
router.get("/:id", protect, getDoubtById);
router.post("/:id/answer", protect, addAnswer);
router.patch("/:id/best-answer", protect, markBestAnswer);
router.get("/user/my", protect, getMyDoubts);
router.post("/:id/follow", protect, followDoubt);

// ─── User: Answers (different path prefix) ────────────────────────
router.post("/answer/:id/vote", protect, voteAnswer);
router.post("/answer/:id/comment", protect, addComment);

// ─── Admin ────────────────────────────────────────────────────────
router.get("/admin/list", protect, admin, requirePermission('doubts'), adminListDoubts);
router.delete("/admin/:id", protect, admin, requirePermission('doubts'), adminDeleteDoubt);
router.delete("/admin/answer/:id", protect, admin, requirePermission('doubts'), adminDeleteAnswer);
router.patch("/admin/answer/pin", protect, admin, requirePermission('doubts'), adminPinAnswer);
router.get("/admin/analytics", protect, admin, requirePermission('doubts'), adminDoubtAnalytics);

export default router;
