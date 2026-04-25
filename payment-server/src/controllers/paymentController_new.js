import { Transaction } from "../models/Transaction.js";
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
        const diffTime = Math.abs(currentDate - purchaseDate);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays > 4) { // diffDays ceiling up from 0 to 1, check strictly against <=3 or just diffTime < 3 days. Let's do accurate Date diff
            const diffMs = currentDate.getTime() - purchaseDate.getTime();
            const daysPassed = diffMs / (1000 * 60 * 60 * 24);
            if (daysPassed > 3) {
                return res.status(400).json({ message: "Refunds are only available within 3 days of purchase." });
            }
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
