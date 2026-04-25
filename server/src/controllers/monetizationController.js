import { Plan, Coupon, Transaction, User } from "../models/index.js";
import { sendPaymentNotification } from "../services/paymentNotificationService.js";
import Razorpay from "razorpay";
import dotenv from "dotenv";
dotenv.config();

// === PLAN MANAGEMENT ===

export const createPlan = async (req, res) => {
    try {
        const plan = await Plan.create(req.body);
        res.status(201).json(plan);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

export const getPlans = async (req, res) => {
    try {
        const plans = await Plan.find().sort({ displayOrder: 1 });
        res.json(plans);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updatePlan = async (req, res) => {
    try {
        const plan = await Plan.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!plan) return res.status(404).json({ message: "Plan not found" });
        res.json(plan);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

export const deletePlan = async (req, res) => {
    try {
        const plan = await Plan.findByIdAndDelete(req.params.id);
        if (!plan) return res.status(404).json({ message: "Plan not found" });
        res.json({ message: "Plan deleted" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// === COUPON MANAGEMENT ===

export const createCoupon = async (req, res) => {
    try {
        const coupon = await Coupon.create(req.body);
        res.status(201).json(coupon);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

export const getCoupons = async (req, res) => {
    try {
        const coupons = await Coupon.find().sort({ createdAt: -1 });
        res.json(coupons);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateCoupon = async (req, res) => {
    try {
        const coupon = await Coupon.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!coupon) return res.status(404).json({ message: "Coupon not found" });
        res.json(coupon);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

export const deleteCoupon = async (req, res) => {
    try {
        const coupon = await Coupon.findByIdAndDelete(req.params.id);
        if (!coupon) return res.status(404).json({ message: "Coupon not found" });
        res.json({ message: "Coupon deleted" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// === TRANSACTIONS ===

export const getTransactions = async (req, res) => {
    try {
        const transactions = await Transaction.find()
            .populate("user", "name email isPremium premiumExpiryDate")
            .populate("plan", "name durationInDays price")
            .populate("coupon", "code")
            .sort({ createdAt: -1 });

        res.json(transactions);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// === TRANSACTION STATS ===

export const getTransactionStats = async (req, res) => {
    try {
        const [revenueAgg, successCount, pendingCount, failedCount, refundReqCount] = await Promise.all([
            Transaction.aggregate([
                { $match: { status: "SUCCESS" } },
                { $group: { _id: null, total: { $sum: "$amountPaid" } } }
            ]),
            Transaction.countDocuments({ status: "SUCCESS" }),
            Transaction.countDocuments({ status: "PENDING" }),
            Transaction.countDocuments({ status: { $in: ["FAILED", "REFUNDED"] } }),
            Transaction.countDocuments({ status: "REFUND_REQUESTED" }),
        ]);

        res.json({
            totalRevenue: revenueAgg[0]?.total || 0,
            successCount,
            pendingCount,
            failedCount,
            refundReqCount,
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// === ADMIN TRANSACTION ACTION ===
// Admin can set status to: SUCCESS | FAILED | REFUNDED
// - REFUNDED/FAILED (from SUCCESS or REFUND_REQUESTED) → revokes premium
// - SUCCESS (from PENDING/FAILED/REFUND_REQUESTED)  → grants premium

export const updateTransaction = async (req, res) => {
    const ALLOWED_STATUSES = ["SUCCESS", "FAILED", "REFUNDED"];
    const { status, adminNote } = req.body;

    if (!ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({ message: `Status must be one of: ${ALLOWED_STATUSES.join(", ")}` });
    }

    try {
        const transaction = await Transaction.findById(req.params.id)
            .populate("user")
            .populate("plan");

        if (!transaction) return res.status(404).json({ message: "Transaction not found" });

        const previousStatus = transaction.status;

        // --- Razorpay Automated Refund Logic ---
        if (status === "REFUNDED" && previousStatus !== "REFUNDED" && transaction.razorpayPaymentId) {
            const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
            const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
            if (RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET) {
                const razorpay = new Razorpay({
                    key_id: RAZORPAY_KEY_ID,
                    key_secret: RAZORPAY_KEY_SECRET,
                });

                try {
                    console.log(`[Admin] Initiating Razorpay refund for payment ${transaction.razorpayPaymentId}`);
                    await razorpay.payments.refund(transaction.razorpayPaymentId, {
                        amount: transaction.amountPaid * 100, // Amount to refund in paise
                        notes: {
                            adminNote: adminNote || "Refund initiated by admin",
                            userId: transaction.user?._id?.toString()
                        }
                    });
                    console.log("✅ Razorpay refund initialized.");
                } catch (rzpErr) {
                    console.error("❌ Razorpay Refund API Error:", rzpErr);
                    // Return early, don't update DB if financial refund fails
                    return res.status(500).json({
                        message: rzpErr?.error?.description || "Failed to trigger Razorpay refund. Check keys or payment ID.",
                        razorpayError: rzpErr
                    });
                }
            } else {
                console.warn("⚠️ Razorpay keys missing in main-server env. Marking DB as refunded only.");
            }
        }
        // ---------------------------------------

        transaction.status = status;
        if (adminNote !== undefined) transaction.adminNote = adminNote;
        transaction.adminActionBy = req.user?._id || null;
        transaction.adminActionAt = new Date();
        await transaction.save();

        const userId = transaction.user?._id;

        // Determine notification variables
        const notifVars = {
            amount: transaction.amountPaid,
            planName: transaction.plan?.name || "Premium Plan",
            paymentId: transaction.razorpayPaymentId || "Manual Update",
        };

        // Revoke premium when REFUNDED or FAILED (only if was SUCCESS or REFUND_REQUESTED before)
        const wasActive = previousStatus === "SUCCESS" || previousStatus === "REFUND_REQUESTED";
        if ((status === "REFUNDED" || status === "FAILED") && wasActive && userId) {
            await User.findByIdAndUpdate(userId, {
                isPremium: false,
                premiumExpiryDate: null,
                premiumPlanName: null,
            });
            // Notifications are triggered below for all status changes
        }

        // Grant premium when manually set to SUCCESS (and wasn't already)
        let expiryDateStr = "Unknown";
        if (status === "SUCCESS" && previousStatus !== "SUCCESS" && userId && transaction.plan) {
            const expiry = new Date();
            expiry.setDate(expiry.getDate() + (transaction.plan.durationInDays || 30));
            await User.findByIdAndUpdate(userId, {
                isPremium: true,
                premiumExpiryDate: expiry,
                premiumPlanName: transaction.plan.name,
            });
            expiryDateStr = expiry.toLocaleDateString("en-IN", {
                day: "numeric", month: "long", year: "numeric"
            });
            notifVars.expiryDate = expiryDateStr;
        } else if (transaction.user?.premiumExpiryDate) {
            expiryDateStr = new Date(transaction.user.premiumExpiryDate).toLocaleDateString("en-IN", {
                day: "numeric", month: "long", year: "numeric"
            });
            notifVars.expiryDate = expiryDateStr;
        }

        // ── Trigger Notifications ─────────────────────────────────────
        if (transaction.user && previousStatus !== status) {
            if (status === "SUCCESS") {
                sendPaymentNotification("payment_success", transaction.user, notifVars);
            } else if (status === "FAILED") {
                sendPaymentNotification("payment_failed", transaction.user, notifVars);
            } else if (status === "REFUNDED") {
                sendPaymentNotification("payment_refunded", transaction.user, notifVars);
            }
        }

        const updated = await Transaction.findById(req.params.id)
            .populate("user", "name email isPremium premiumExpiryDate")
            .populate("plan", "name durationInDays price")
            .populate("coupon", "code");

        res.json({ message: `Transaction marked as ${status}`, transaction: updated });
    } catch (error) {
        console.error("UpdateTransaction error:", error);
        res.status(500).json({ message: error.message });
    }
};

