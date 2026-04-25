import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import { requirePermission } from "../middleware/permissionMiddleware.js";
import { getSystemCrons, updateSystemCron } from "../controllers/systemCronController.js";

const router = express.Router();

router.use(protect, admin);

router.get("/system-crons", requirePermission("notifications", "read"), getSystemCrons);
router.put("/system-crons/:id", requirePermission("notifications", "update"), updateSystemCron);

export default router;
