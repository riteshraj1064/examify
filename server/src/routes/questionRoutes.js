import express from "express";
import multer from "multer";
import {
    createQuestion,
    getQuestions,
    updateQuestion,
    deleteQuestion,
    bulkUploadQuestions,
} from "../controllers/questionController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";

const router = express.Router();
const storage = multer.memoryStorage();
const upload = multer({ storage });

router.get("/:id", getQuestions);
router.post("/", protect, admin, createQuestion);
router.post("/upload-excel", protect, admin, upload.single("file"), bulkUploadQuestions);
router.put("/:id", protect, admin, updateQuestion);
router.delete("/:id", protect, admin, deleteQuestion);

export default router;
