import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { 
    getPlans, 
    applyCoupon, 
    createOrder, 
    verifyOrder, 
    getMySubscription, 
    requestRefund,
    webhookHandler
} from "../controllers/paymentController.js";

const router = express.Router();

// Public — anyone can browse plans or send webhooks
router.get("/plans", getPlans);
router.post("/webhook", webhookHandler);

// Protected — user must be logged in
router.get("/my-subscription", protect, getMySubscription);
router.post("/apply-coupon", protect, applyCoupon);
router.post("/create-order", protect, createOrder);
router.post("/verify-order", protect, verifyOrder);
router.post("/request-refund", protect, requestRefund);

export default router;

