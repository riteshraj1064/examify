/**
 * paymentNotificationService.js (Main Server)
 * 
 * Helper to dispatch payment-related notifications (success, failed, refunded).
 * Uses the main server's messageBroker to publish to MQTT.
 */
import { NotificationTemplate } from "../models/NotificationTemplate.js";
import { NotificationLog } from "../models/NotificationLog.js";
import { sendNotificationToQueue } from "../utils/messageBroker.js";

const format = (text, vars) => {
    if (!text) return "";
    return Object.keys(vars).reduce(
        (acc, k) => acc.replace(new RegExp(`{{${k}}}`, "g"), vars[k] ?? ""),
        text
    );
};

export const sendPaymentNotification = async (event, user, vars) => {
    const pushKey  = `${event}_push`;
    const emailKey = `${event}_email`;

    try {
        const [pushTemplate, emailTemplate] = await Promise.all([
            NotificationTemplate.findOne({ key: pushKey }).lean(),
            NotificationTemplate.findOne({ key: emailKey }).lean(),
        ]);

        const allVars = { name: user.name || "Student", ...vars };

        // ── Push ────────────────────────────────────────────────────────────
        if (pushTemplate && user.fcmToken) {
            const title = format(pushTemplate.subject || pushTemplate.name, allVars);
            const body  = format(pushTemplate.body, allVars);

            const log = await NotificationLog.create({
                userId: user._id,
                type:   "push",
                title,
                body,
                templateKey: pushKey,
                status: "sent",
            });

            sendNotificationToQueue("push", {
                token: user.fcmToken,
                title,
                body,
                data: {
                    ...(pushTemplate.data || {}),
                    channelId: pushTemplate.data?.channelId || "high_priority",
                    priority:  pushTemplate.data?.priority  || "high",
                    logId:     log._id.toString(),
                },
            });
        }

        // ── Email ───────────────────────────────────────────────────────────
        if (emailTemplate && user.email) {
            const subject = format(emailTemplate.subject, allVars);
            const html    = format(emailTemplate.body,    allVars);

            const log = await NotificationLog.create({
                userId: user._id,
                type:   "email",
                title:  subject,
                body:   html,
                templateKey: emailKey,
                status: "sent",
            });

            sendNotificationToQueue("email", {
                to:      user.email,
                subject,
                html,
                logId:   log._id.toString(),
            });
        }
    } catch (err) {
        console.error(`[PaymentNotif Admin] Error dispatching ${event} notifications:`, err.message);
    }
};
