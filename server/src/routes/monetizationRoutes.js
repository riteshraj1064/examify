import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import {
    createPlan, getPlans, updatePlan, deletePlan,
    createCoupon, getCoupons, updateCoupon, deleteCoupon,
    getTransactions, getTransactionStats, updateTransaction
} from "../controllers/monetizationController.js";

const router = express.Router();

// Apply admin middleware to all routes
router.use(protect, admin);

// Plans
router.post("/plans", createPlan);
router.get("/plans", getPlans);
router.put("/plans/:id", updatePlan);
router.delete("/plans/:id", deletePlan);

// Coupons
router.post("/coupons", createCoupon);
router.get("/coupons", getCoupons);
router.put("/coupons/:id", updateCoupon);
router.delete("/coupons/:id", deleteCoupon);

// Transactions
router.get("/transactions", getTransactions);
router.get("/transactions/stats", getTransactionStats);
router.put("/transactions/:id", updateTransaction);

export default router;
