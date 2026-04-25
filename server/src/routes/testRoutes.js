import express from "express";
import {
    createTest,
    getTests,
    updateTest,
    deleteTest,
} from "../controllers/testController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";

const router = express.Router();

router.get("/", getTests);
router.post("/", protect, admin, createTest);
router.put("/:id", protect, admin, updateTest);
router.delete("/:id", protect, admin, deleteTest);

export default router;
