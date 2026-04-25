import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";
import {
    createBanner,
    adminGetBanners,
    updateBanner,
    deleteBanner,
    getActiveBanners
} from "../controllers/bannerController.js";

const router = express.Router();

// Public / Mobile Route
router.get("/active", getActiveBanners);

// Admin Routes
router.post("/", protect, admin, requirePermission("banners"), createBanner);
router.get("/admin", protect, admin, requirePermission("banners"), adminGetBanners);
router.put("/:id", protect, admin, requirePermission("banners"), updateBanner);
router.delete("/:id", protect, admin, requirePermission("banners"), deleteBanner);

export default router;
