import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";
import {
    // Upload
    uploadFile,
    // User
    createTicket, getMyTickets, getTicketById, sendMessage,
    getFAQs, createQuestionReport, getMyReports,
    // Admin
    adminGetTickets, adminGetTicket, adminReplyTicket,
    adminUpdateStatus, adminAssignTicket,
    adminCreateFAQ, adminGetFAQs, adminUpdateFAQ, adminDeleteFAQ,
    adminGetReports, adminUpdateReport,
    adminGetAnalytics
} from "../controllers/supportController.js";

const router = express.Router();

// ─── Upload (authenticated) ────────────────────────────────────────
router.post("/upload", protect, uploadFile);

// ─── User routes ───────────────────────────────────────────────────
router.post("/ticket", protect, createTicket);
router.get("/my-tickets", protect, getMyTickets);
router.get("/ticket/:id", protect, getTicketById);
router.post("/ticket/:id/message", protect, sendMessage);
router.get("/faq", protect, getFAQs);
router.post("/question-report", protect, createQuestionReport);
router.get("/my-reports", protect, getMyReports);

// ─── Admin routes ──────────────────────────────────────────────────
router.get("/admin/tickets", protect, admin, requirePermission('support'), adminGetTickets);
router.get("/admin/ticket/:id", protect, admin, requirePermission('support'), adminGetTicket);
router.post("/admin/ticket/:id/reply", protect, admin, requirePermission('support'), adminReplyTicket);
router.patch("/admin/ticket/:id/status", protect, admin, requirePermission('support'), adminUpdateStatus);
router.patch("/admin/ticket/:id/assign", protect, admin, requirePermission('support'), adminAssignTicket);

// FAQ management
router.post("/admin/faq", protect, admin, requirePermission('support'), adminCreateFAQ);
router.get("/admin/faq", protect, admin, requirePermission('support'), adminGetFAQs);
router.patch("/admin/faq/:id", protect, admin, requirePermission('support'), adminUpdateFAQ);
router.delete("/admin/faq/:id", protect, admin, requirePermission('support'), adminDeleteFAQ);

// Question reports
router.get("/admin/question-reports", protect, admin, requirePermission('support'), adminGetReports);
router.patch("/admin/question-report/:id", protect, admin, requirePermission('support'), adminUpdateReport);

// Analytics
router.get("/admin/analytics", protect, admin, requirePermission('support'), adminGetAnalytics);

export default router;
