import express from "express";
import {
    createTestCategory,
    getTestCategories,
    updateTestCategory,
    deleteTestCategory,
} from "../controllers/testCategoryController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";

const router = express.Router();

router.get("/:id", getTestCategories);
router.post("/", protect, admin, createTestCategory);
router.put("/:id", protect, admin, updateTestCategory);
router.delete("/:id", protect, admin, deleteTestCategory);

export default router;
