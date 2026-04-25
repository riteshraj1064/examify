import express from "express";
import { 
    getDashboardStats, 
    getAllUsers, 
    getUserDetails, 
    getUserTracking,
    getTokenFailureStats,
    getUsersWithTokenFailures,
    clearUserTokenFailures
} from "../controllers/adminController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";

const router = express.Router();

router.get("/stats", protect, admin, getDashboardStats);

router.get("/users", protect, admin, requirePermission('users'), getAllUsers);
router.get("/users/:id", protect, admin, requirePermission('users'), getUserDetails);
router.get("/users/:id/tracking", protect, admin, requirePermission('users'), getUserTracking);

// Token failure management
router.get("/token-stats", protect, admin, requirePermission('notifications'), getTokenFailureStats);
router.get("/users-with-token-failures", protect, admin, requirePermission('notifications'), getUsersWithTokenFailures);
router.put("/users/:id/clear-token-failures", protect, admin, requirePermission('notifications'), clearUserTokenFailures);

export default router;
