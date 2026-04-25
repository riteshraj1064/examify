import Razorpay from "razorpay";
import crypto from "crypto";
import { Plan, Coupon, Transaction, User, NotificationTemplate, NotificationLog } from "../../../server/src/models/index.js";
import { mqttClient } from "../index.js";
import { sendPaymentNotification } from "../services/paymentNotificationService.js";
import dotenv from "dotenv";
dotenv.config();


// Initialize Razorpay
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;

if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    console.warn("⚠️ Razorpay keys are missing from environment variables!");
} else {
    console.log(`✅ Razorpay initialized with key starting with: ${RAZORPAY_KEY_ID.substring(0, 8)}`);
}

const razorpay = new Razorpay({
    key_id: RAZORPAY_KEY_ID || "rzp_test_123",
    key_secret: RAZORPAY_KEY_SECRET || "secret_123"
});

// Fetch active plans for frontend
export const getPlans = async (req, res) => {
    try {
        console.log("getPlans");
        const plans = await Plan.find({ isActive: true }).sort({ displayOrder: 1 });
        console.log(plans);
        res.json(plans);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Validate and apply coupon
export const applyCoupon = async (req, res) => {
    const { code, planId } = req.body;
    try {
        const plan = await Plan.findById(planId);
        if (!plan) return res.status(404).json({ message: "Plan not found" });

        const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });
        if (!coupon) return res.status(404).json({ message: "Invalid or inactive coupon code" });

        if (new Date() > new Date(coupon.expiresAt)) {
            return res.status(400).json({ message: "Coupon has expired" });
        }
        if (coupon.currentUses >= coupon.maxUses) {
            return res.status(400).json({ message: "Coupon usage limit reached" });
        }

        let discount = 0;
        if (coupon.discountType === "PERCENTAGE") {
            discount = (plan.price * coupon.discountValue) / 100;
        } else if (coupon.discountType === "FLAT") {
            discount = coupon.discountValue;
        }

        let finalPrice = plan.price - discount;
        if (finalPrice < 0) finalPrice = 0;

        res.json({
            originalPrice: plan.price,
            discount,
            finalPrice,
            couponId: coupon._id
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Create Razorpay Order
export const createOrder = async (req, res) => {
    // userId is extracted from the verified JWT token — NOT from the request body
    const userId = req.user.id;
    const { planId, couponId } = req.body;
    try {
        const plan = await Plan.findById(planId);
        if (!plan) return res.status(404).json({ message: "Plan not found" });

        let amount = plan.price;
        let couponRecord = null;

        if (couponId) {
            couponRecord = await Coupon.findById(couponId);
            if (couponRecord && couponRecord.isActive) {
                if (couponRecord.discountType === "PERCENTAGE") {
                    amount -= (amount * couponRecord.discountValue) / 100;
                } else {
                    amount -= couponRecord.discountValue;
                }
                if (amount < 0) amount = 0;
            }
        }

        const options = {
            amount: Math.round(amount * 100),
            currency: "INR",
            receipt: `receipt_${Date.now()}`
        };

        const order = await razorpay.orders.create(options);

        // Record a PENDING transaction
        const transaction = await Transaction.create({
            user: userId,
            plan: planId,
            coupon: couponId || null,
            amountPaid: amount,
            razorpayOrderId: order.id,
            status: "PENDING"
        });

        res.json({
            orderId: order.id,
            amount: order.amount,
            currency: order.currency,
            transactionId: transaction._id
        });

    } catch (error) {
        console.error("Order Creation Error:", error);
        res.status(500).json({ message: error.message });
    }
};

// Verify Payment Signature and Grant Premium
export const verifyOrder = async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, transactionId } = req.body;

    try {
        const secret = process.env.RAZORPAY_KEY_SECRET || "secret_123";

        // ── Step 1: Verify Razorpay HMAC signature ───────────────────────────
        const shasum = crypto.createHmac("sha256", secret);
        shasum.update(`${razorpay_order_id}|${razorpay_payment_id}`);
        const digest = shasum.digest("hex");

        if (digest !== razorpay_signature) {
            // Mark transaction as FAILED
            let failedTxn = null;
            if (transactionId) {
                failedTxn = await Transaction.findByIdAndUpdate(
                    transactionId,
                    { status: "FAILED" },
                    { new: true }
                ).populate("plan");
            }

            // Fire payment_failed notification (non-blocking)
            if (failedTxn) {
                const failedUser = await User.findById(failedTxn.user);
                if (failedUser) {
                    sendPaymentNotification("payment_failed", failedUser, {
                        amount: failedTxn.amountPaid,
                        planName: failedTxn.plan?.name || "Unknown Plan",
                    });
                }
            }

            return res.status(400).json({ message: "Transaction verification failed" });
        }

        // ── Step 2: Mark transaction as SUCCESS ──────────────────────────────
        const transaction = await Transaction.findByIdAndUpdate(transactionId, {
            razorpayPaymentId: razorpay_payment_id,
            razorpaySignature: razorpay_signature,
            status: "SUCCESS"
        }, { new: true }).populate("plan").populate("coupon");

        if (!transaction) return res.status(404).json({ message: "Transaction not found" });

        // Increment coupon usage
        if (transaction.coupon) {
            await Coupon.findByIdAndUpdate(transaction.coupon._id, { $inc: { currentUses: 1 } });
        }

        // ── Step 3: Grant premium to user ────────────────────────────────────
        const user = await User.findById(transaction.user);
        if (user) {
            let currentExpiry = user.premiumExpiryDate && user.premiumExpiryDate > new Date()
                ? new Date(user.premiumExpiryDate)
                : new Date();

            currentExpiry.setDate(currentExpiry.getDate() + transaction.plan.durationInDays);

            user.isPremium         = true;
            user.premiumExpiryDate = currentExpiry;
            user.premiumPlanName   = transaction.plan.name;
            await user.save();

            // ── Step 4: Fire payment_success notifications ───────────────────
            const expiryDateStr = currentExpiry.toLocaleDateString("en-IN", {
                day: "numeric", month: "long", year: "numeric"
            });

            // Non-blocking — do not await
            sendPaymentNotification("payment_success", user, {
                amount:    transaction.amountPaid,
                planName:  transaction.plan.name,
                expiryDate: expiryDateStr,
                paymentId: razorpay_payment_id,
            });
        }

        res.json({ message: "Payment verified successfully", isPremium: true });

    } catch (error) {
        console.error("Verification Error:", error);
        res.status(500).json({ message: error.message });
    }
};

export const getMySubscription = async (req, res) => {
    try {
        const transaction = await Transaction.findOne({
            user: req.user.id,
            status: { $in: ["SUCCESS", "REFUND_REQUESTED"] },
        }).sort({ createdAt: -1 }).populate("plan");

        if (!transaction) return res.status(404).json({ message: "No active subscription found" });

        res.json(transaction);
    } catch (error) {
        console.error("Get Subscription Error:", error);
        res.status(500).json({ message: error.message });
    }
};

export const requestRefund = async (req, res) => {
    const { reason } = req.body;

    try {
        const transaction = await Transaction.findOne({
            user: req.user.id,
            status: "SUCCESS",
        }).sort({ createdAt: -1 }).populate("plan");

        if (!transaction) return res.status(404).json({ message: "No active subscription to refund" });

        const purchaseDate = new Date(transaction.createdAt);
        const currentDate = new Date();
        const diffMs = currentDate.getTime() - purchaseDate.getTime();
        const daysPassed = diffMs / (1000 * 60 * 60 * 24);

        if (daysPassed > 3) {
             return res.status(400).json({ message: "Refunds are only available within 3 days of purchase." });
        }

        transaction.status = "REFUND_REQUESTED";
        transaction.userRefundReason = reason || "No reason provided.";
        await transaction.save();

        res.json({ message: "Refund requested successfully", transaction });
    } catch (error) {
        console.error("Refund Request Error:", error);
        res.status(500).json({ message: error.message });
    }
};

export const webhookHandler = async (req, res) => {
    // 1. Verify Signature
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers["x-razorpay-signature"];

    if (!secret) {
        console.warn("⚠️ Webhook secret not configured in env");
        return res.status(500).send("Webhook secret not configured");
    }

    try {
        // Since we mapped this route using express.raw(), req.body is a Buffer
        const payloadString = req.body.toString('utf-8');
        const expectedSignature = crypto
            .createHmac("sha256", secret)
            .update(payloadString)
            .digest("hex");

        if (expectedSignature !== signature) {
            console.error("Webhook signature mismatch");
            return res.status(400).send("Invalid signature");
        }

        const event = JSON.parse(payloadString);
        const { event: eventName, payload } = event;
        console.log(`[Razorpay Webhook] Received Event: ${eventName}`);

        if (eventName === "payment.captured") {
            const paymentEntity = payload.payment.entity;
            const orderId = paymentEntity.order_id;
            
            const transaction = await Transaction.findOne({ razorpayOrderId: orderId }).populate("plan");
            if (transaction && transaction.status === "PENDING") {
                transaction.status = "SUCCESS";
                transaction.razorpayPaymentId = paymentEntity.id;
                await transaction.save();

                const user = await User.findById(transaction.user);
                if (user) {
                    const days = transaction.plan?.durationInDays || 30;
                    user.isPremium = true;
                    user.premiumPlanName = transaction.plan?.name || "Premium";
                    
                    const newExpiry = new Date();
                    newExpiry.setDate(newExpiry.getDate() + days);
                    user.premiumExpiryDate = newExpiry;
                    await user.save();
                    
                    sendPaymentNotification("payment_success", user, {
                        amount: transaction.amountPaid,
                        planName: transaction.plan?.name || "Premium Plan",
                        expiryDate: newExpiry.toLocaleDateString("en-IN"),
                        paymentId: paymentEntity.id,
                    });
                }
            }
        } 
        else if (eventName === "payment.failed") {
            const paymentEntity = payload.payment.entity;
            const orderId = paymentEntity.order_id;

            const transaction = await Transaction.findOne({ razorpayOrderId: orderId }).populate("plan");
            if (transaction && transaction.status === "PENDING") {
                transaction.status = "FAILED";
                await transaction.save();
                
                const user = await User.findById(transaction.user);
                if (user) {
                    sendPaymentNotification("payment_failed", user, {
                        amount: transaction.amountPaid,
                        planName: transaction.plan?.name || "Premium Plan",
                        paymentId: "Failed Attempt",
                    });
                }
            }
        } 
        else if (eventName === "refund.processed") {
            const refundEntity = payload.refund.entity;
            const paymentId = refundEntity.payment_id;

            const transaction = await Transaction.findOne({ razorpayPaymentId: paymentId }).populate("plan");
            if (transaction && transaction.status !== "REFUNDED") {
                const previousStatus = transaction.status;
                transaction.status = "REFUNDED";
                await transaction.save();

                const user = await User.findById(transaction.user);
                if (user && (previousStatus === "SUCCESS" || previousStatus === "REFUND_REQUESTED")) {
                    user.isPremium = false;
                    user.premiumExpiryDate = null;
                    user.premiumPlanName = null;
                    await user.save();
                    
                    sendPaymentNotification("payment_refund", user, {
                        amount: transaction.amountPaid,
                        planName: transaction.plan?.name || "Premium Plan",
                        paymentId,
                    });
                }
            }
        }

        res.status(200).send("OK");
    } catch (error) {
        console.error("Webhook Processing Error:", error);
        res.status(500).send("Error");
    }
};
