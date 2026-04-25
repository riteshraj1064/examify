import express from "express";
import {
    createStudyMaterial,
    getStudyMaterials,
    updateStudyMaterial,
    deleteStudyMaterial,
} from "../controllers/studyMaterialController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";

const router = express.Router();

router.get("/", getStudyMaterials);
router.post("/", protect, admin, createStudyMaterial);
router.put("/:id", protect, admin, updateStudyMaterial);
router.delete("/:id", protect, admin, deleteStudyMaterial);

export default router;
