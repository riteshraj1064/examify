/**
 * paymentNotificationService.js
 * 
 * Shared utility used by the payment-server controller.
 * Formats and dispatches push + email notifications via MQTT for:
 *   - payment_success
 *   - payment_failed
 *   - payment_refunded
 * 
 * All templates must already be seeded in MongoDB (NotificationTemplate).
 * All messages are published to the 'notifications' MQTT topic, which the
 * notification-server picks up and dispatches via FCM / Brevo.
 */

import { NotificationTemplate } from "../models/NotificationTemplate.js";
import { NotificationLog } from "../models/NotificationLog.js";
import { mqttClient } from "../index.js";

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Replace {{placeholder}} tokens in a string */
const format = (text, vars) => {
    if (!text) return "";
    return Object.keys(vars).reduce(
        (acc, k) => acc.replace(new RegExp(`{{${k}}}`, "g"), vars[k] ?? ""),
        text
    );
};

/** Publish a single notification message to the MQTT broker */
const publish = (type, payload) => {
    if (!mqttClient || !mqttClient.connected) {
        console.warn("[PaymentNotif] MQTT client not connected — notification dropped.");
        return;
    }
    mqttClient.publish("notifications", JSON.stringify({ type, payload }));
};

// ── Core dispatcher ───────────────────────────────────────────────────────────

/**
 * sendPaymentNotification
 * 
 * @param {'payment_success'|'payment_failed'|'payment_refunded'} event
 * @param {object} user   - Mongoose User document (needs: _id, name, email, fcmToken)
 * @param {object} vars   - Template variable values: { amount, planName, expiryDate, paymentId }
 */
export const sendPaymentNotification = async (event, user, vars) => {
    const pushKey = `${event}_push`;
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
            const body = format(pushTemplate.body, allVars);

            const log = await NotificationLog.create({
                userId: user._id,
                type: "push",
                title,
                body,
                templateKey: pushKey,
                status: "sent",
            });

            publish("push", {
                token: user.fcmToken,
                title,
                body,
                data: {
                    ...(pushTemplate.data || {}),
                    channelId: pushTemplate.data?.channelId || "high_priority",
                    priority: pushTemplate.data?.priority || "high",
                    logId: log._id.toString(),
                },
            });

            console.log(`[PaymentNotif] Push (${pushKey}) dispatched to ${user.name}`);
        }

        // ── Email ───────────────────────────────────────────────────────────
        if (emailTemplate && user.email) {
            const subject = format(emailTemplate.subject, allVars);
            const html = format(emailTemplate.body, allVars);

            const log = await NotificationLog.create({
                userId: user._id,
                type: "email",
                title: subject,
                body: html,
                templateKey: emailKey,
                status: "sent",
            });

            publish("email", {
                to: user.email,
                subject,
                html,
                logId: log._id.toString(),
            });

            console.log(`[PaymentNotif] Email (${emailKey}) dispatched to ${user.email}`);
        }

        if (!pushTemplate) console.warn(`[PaymentNotif] Template not found: ${pushKey}`);
        if (!emailTemplate) console.warn(`[PaymentNotif] Template not found: ${emailKey}`);

    } catch (err) {
        // Non-fatal — log but never throw so the main payment flow is not disrupted
        console.error(`[PaymentNotif] Error dispatching ${event} notifications:`, err.message);
    }
};
