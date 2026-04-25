import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { superAdmin } from "../middleware/superAdminMiddleware.js";
import {
    requestAccess,
    getMyRequests,
    getAllRequests,
    approveRequest,
    rejectRequest,
    getAllAdmins,
    updateAdminPermissions
} from "../controllers/accessController.js";

const router = express.Router();

// Admin routes (Admin & Super Admin)
router.post("/request", protect, admin, requestAccess);
router.get("/my-requests", protect, admin, getMyRequests);

// Super Admin only routes
router.get("/requests", protect, superAdmin, getAllRequests);
router.put("/requests/:id/approve", protect, superAdmin, approveRequest);
router.put("/requests/:id/reject", protect, superAdmin, rejectRequest);
router.get("/admins", protect, superAdmin, getAllAdmins);
router.put("/admins/:id/permissions", protect, superAdmin, updateAdminPermissions);

export default router;
