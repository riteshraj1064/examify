import express from "express";
import {
    createTestSeries,
    getTestSeries,
    getTestSeriesById,
    updateTestSeries,
    deleteTestSeries,
} from "../controllers/testSeriesController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";

const router = express.Router();

router.get("/", getTestSeries);
router.get("/:id", getTestSeriesById);
router.post("/", protect, admin, requirePermission("test-series"), createTestSeries);
router.put("/:id", protect, admin, requirePermission("test-series"), updateTestSeries);
router.delete("/:id", protect, admin, requirePermission("test-series"), deleteTestSeries);

export default router;
