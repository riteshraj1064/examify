import express from "express";
import {
    listTriggers,
    updateTrigger,
    listScheduled,
    createScheduled,
    updateScheduled,
    deleteScheduled,
    manualBroadcast,
    getSeriesList
} from "../controllers/notificationTriggerController.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";
import { protect } from '../middleware/authMiddleware.js'
import { admin } from "../middleware/adminMiddleware.js";

const router = express.Router();

// All routes require authentication + admin role + notifications permission
router.use(protect, admin, requirePermission('notifications'));

// Notification Triggers
router.get("/notification-triggers", listTriggers);
router.put("/notification-triggers/:key", updateTrigger);

// Scheduled Notifications (No-Code Builder)
router.get("/scheduled-notifications", listScheduled);
router.post("/scheduled-notifications", createScheduled);
router.put("/scheduled-notifications/:id", updateScheduled);
router.delete("/scheduled-notifications/:id", deleteScheduled);

// Manual Broadcast + Helpers
router.post("/notifications/broadcast", manualBroadcast);
router.get("/notifications/series-list", getSeriesList);

export default router;
