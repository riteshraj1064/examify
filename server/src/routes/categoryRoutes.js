import express from "express";
import {
    createCategory,
    getCategories,
    updateCategory,
    deleteCategory,
} from "../controllers/categoryController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";

const router = express.Router();

// Public routes
router.get("/", getCategories);

// Admin routes
router.post("/", protect, admin, requirePermission("categories"), createCategory);
router.put("/:id", protect, admin, requirePermission("categories"), updateCategory);
router.delete("/:id", protect, admin, requirePermission("categories"), deleteCategory);

export default router;
