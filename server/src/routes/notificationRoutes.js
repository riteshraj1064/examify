import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";
import { 
    sendEmail, 
    sendPush 
} from "../controllers/notificationController.js";
import {
    getTemplates, 
    createTemplate,
    updateTemplate,
    trackClick,
    getNotificationStats
} from "../controllers/notificationTemplateController.js";

const router = express.Router();

// Public route for click tracking - must be before protect or explicitly excluded
router.post("/track-click/:logId", trackClick);

// Protected routes
router.use(protect);

router.get("/stats", requirePermission("notifications", "read"), getNotificationStats);
router.post("/email", requirePermission("notifications", "create"), sendEmail);
router.post("/push", requirePermission("notifications", "create"), sendPush);

// Template Management
router.get("/templates", requirePermission("notifications", "read"), getTemplates);
router.post("/templates", requirePermission("notifications", "create"), createTemplate);
router.put("/templates/:key", requirePermission("notifications", "update"), updateTemplate);

export default router;
