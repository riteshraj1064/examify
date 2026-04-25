import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import {
    answerModeStream,
    hintMode,
    questionModeChat,
    getAiChatHistory,
    getAiChatSession,
} from "../controllers/aiMoodController.js";
import { solveDoubt, getMyAiHistory, getAiSession } from "../controllers/aiDoubtController.js";

const router = express.Router();

// ─── POST routes ─────────────────────────────────────
// Original solve (backward compat)
router.post("/solve", protect, solveDoubt);
// Answer Mode (ChatGPT-like SSE streaming)
router.post("/answer/stream", protect, answerModeStream);
// Hint Mode
router.post("/hint", protect, hintMode);
// Question / Socratic Mode
router.post("/question-mode", protect, questionModeChat);

// ─── GET routes (specific before wildcards) ──────────
router.get("/history", protect, getMyAiHistory);
// Chat session list: GET /ai-doubt/chats/list?mode=answer|hint|question
router.get("/chats/list", protect, getAiChatHistory);
// Chat session detail: GET /ai-doubt/chats/:id
router.get("/chats/:id", protect, getAiChatSession);
// Legacy session detail: GET /ai-doubt/:id  (must be LAST)
router.get("/:id", protect, getAiSession);

export default router;
