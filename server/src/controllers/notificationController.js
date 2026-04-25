import { sendNotificationToQueue } from "../utils/messageBroker.js";
import { NotificationLog } from "../models/NotificationLog.js";

// @desc    Send Email via Microservice
// @route   POST /api/notifications/email
// @access  Private/Admin
export const sendEmail = async (req, res, next) => {
    try {
        const { to, subject, html } = req.body;
        
        if (!to || !subject || !html) {
            return res.status(400).json({ success: false, message: "Missing required fields" });
        }

        const log = await NotificationLog.create({
            type: "email",
            title: subject,
            body: html,
            status: "sent"
        });

        await sendNotificationToQueue("email", { to, subject, html, logId: log._id });
        res.status(200).json({ success: true, message: "Email queued for delivery" });
    } catch (error) {
        next(error);
    }
};

// @desc    Send Push Notification via Microservice
// @route   POST /api/notifications/push
// @access  Private/Admin
export const sendPush = async (req, res, next) => {
    try {
        const { token, topic, title, body, imageUrl, data = {} } = req.body;

        if ((!token && !topic) || !title || !body) {
            return res.status(400).json({ success: false, message: "Missing required fields" });
        }

        const log = await NotificationLog.create({
            type: "push",
            title,
            body,
            imageUrl,
            data,
            status: "sent"
        });

        // Add logId to the data payload for tracking
        const enhancedData = { ...data, logId: log._id.toString() };

        await sendNotificationToQueue("push", { token, topic, title, body, imageUrl, data: enhancedData });
        res.status(200).json({ success: true, message: "Push notification queued for delivery" });
    } catch (error) {
        next(error);
    }
};
