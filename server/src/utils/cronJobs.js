import cron from "node-cron";
import { User } from "../models/User.js";
import { NotificationTemplate } from "../models/NotificationTemplate.js";
import { NotificationLog } from "../models/NotificationLog.js";
import { ScheduledNotification } from "../models/ScheduledNotification.js";
import { SystemCronJob } from "../models/SystemCronJob.js";
import { sendNotificationToQueue } from "./messageBroker.js";
import { fireTriggerToAll, fireAdHocToTokens } from "../services/notificationTriggerService.js";
import { Test } from "../models/Test.js";
import { TestAttempt } from "../models/TestAttempt.js";

// ─── Helper ───────────────────────────────────────────────────────────────────
const formatMessage = (text, data) => {
    let formatted = text;
    Object.keys(data).forEach(key => {
        formatted = formatted.replace(new RegExp(`{{${key}}}`, 'g'), data[key]);
    });
    return formatted;
};

/**
 * Fire a ScheduledNotification document — resolves target, batches tokens & sends.
 */
const fireScheduledNotification = async (doc) => {
    const { title, body, imageUrl, channelId, priority, data, targetType, targetId } = doc;
    const pushData = { ...(data || {}), channelId: channelId || 'daily_practice', priority: priority || 'normal' };

    let userQuery = { fcmToken: { $exists: true, $ne: null } };

    if (targetType === 'user' && targetId) {
        userQuery._id = targetId;
    } else if (targetType === 'series' && targetId) {
        // Find all users who have attempted tests in this series
        const testsInSeries = await Test.find({ testSeries: targetId }).select('_id').lean();
        const testIds = testsInSeries.map(t => t._id);
        const userIds = await TestAttempt.distinct('user', { test: { $in: testIds } });
        userQuery._id = { $in: userIds };
    }

    const matchingUsers = await User.find(userQuery).select('_id fcmToken').lean();
    const tokens = matchingUsers.map(u => u.fcmToken);
    const logs = matchingUsers.map(u => ({
        userId: u._id, type: "push", title, body, templateKey: "scheduled", status: "sent"
    }));

    if (tokens.length > 0) {
        await fireAdHocToTokens(tokens, { title, body, imageUrl, data: pushData }, logs);
    }
};

// ─── Dynamic Cron State ───────────────────────────────────────────────────────
let activeCronTasks = [];

export const reloadSystemCrons = async () => {
    console.log("♻️ [Cron] Reloading System Crons...");
    // 1. Destroy existing dynamically loaded crons
    activeCronTasks.forEach(task => task.stop());
    activeCronTasks = [];

    // 2. Load from Database
    const systemJobs = await SystemCronJob.find({ isEnabled: true });

    for (const job of systemJobs) {
        if (job.jobKey === 'daily_test_available') {
            const task = cron.schedule(job.cronExpression, async () => {
                console.log("⏰ [Cron] Firing 'daily_test_available' trigger...");
                await fireTriggerToAll('daily_test_available', {
                    date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                });
            });
            activeCronTasks.push(task);
        }

        if (job.jobKey === 'inactive_nudges') {
            const task = cron.schedule(job.cronExpression, executeInactivityNudges);
            activeCronTasks.push(task);
        }

        if (job.jobKey === 'monetization_expiry_checks') {
            const task = cron.schedule(job.cronExpression, executePlanExpiryChecks);
            activeCronTasks.push(task);
        }
    }
    
    console.log(`✅ [Cron] Reloaded ${activeCronTasks.length} dynamic system tasks.`);
};

// ─── Job Handlers ─────────────────────────────────────────────────────────────

const executeInactivityNudges = async () => {
    console.log("⏰ [Cron] Running Inactivity Engagement Jobs...");

    try {
        const now = new Date();

        // 1D Push Inactivity
        const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const twoDaysAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);
        const pushTemplate = await NotificationTemplate.findOne({ key: "inactive_1d_push" });

        if (pushTemplate) {
            const cursor = User.find({
                lastActiveAt: { $gte: twoDaysAgo, $lt: oneDayAgo },
                fcmToken: { $exists: true, $ne: null }
            }).cursor();

            let batchTokens = [];
            let batchLogs = [];

            for (let user = await cursor.next(); user != null; user = await cursor.next()) {
                const body = formatMessage(pushTemplate.body, { name: user.name || 'Student' });
                batchTokens.push(user.fcmToken);
                batchLogs.push({
                    userId: user._id, type: "push",
                    title: pushTemplate.title || "We miss you!",
                    body, templateKey: "inactive_1d_push", status: "sent"
                });

                if (batchTokens.length === 500) {
                    await NotificationLog.insertMany(batchLogs);
                    await sendNotificationToQueue("push_batch", {
                        tokens: batchTokens,
                        title: pushTemplate.title || "We miss you!",
                        body: formatMessage(pushTemplate.body, { name: 'Student' }),
                        imageUrl: pushTemplate.image,
                        data: { ...(pushTemplate.data || {}), channelId: 'daily_practice' }
                    });
                    batchTokens = [];
                    batchLogs = [];
                }
            }

            if (batchTokens.length > 0) {
                await NotificationLog.insertMany(batchLogs);
                await sendNotificationToQueue("push_batch", {
                    tokens: batchTokens,
                    title: pushTemplate.title || "We miss you!",
                    body: formatMessage(pushTemplate.body, { name: 'Student' }),
                    imageUrl: pushTemplate.image,
                    data: { ...(pushTemplate.data || {}), channelId: 'daily_practice' }
                });
            }
        }

        // 3D Email Inactivity
        const threeDaysAgo = new Date(now.getTime() - 72 * 60 * 60 * 1000);
        const fourDaysAgo = new Date(now.getTime() - 96 * 60 * 60 * 1000);
        const emailTemplate = await NotificationTemplate.findOne({ key: "inactive_3d_email" });

        if (emailTemplate) {
            const cursor = User.find({
                lastActiveAt: { $gte: fourDaysAgo, $lt: threeDaysAgo }
            }).cursor();

            for (let user = await cursor.next(); user != null; user = await cursor.next()) {
                const body = formatMessage(emailTemplate.body, { name: user.name || 'Student' });
                const log = await NotificationLog.create({
                    userId: user._id, type: "email",
                    title: emailTemplate.subject, body,
                    templateKey: "inactive_3d_email", status: "sent"
                });
                await sendNotificationToQueue("email", {
                    to: user.email,
                    subject: emailTemplate.subject,
                    html: body,
                    logId: log._id.toString()
                });
            }
        }

    } catch (err) {
        console.error("[Cron] Inactivity job error:", err.message);
    }
};

// ─── Plan Expiry Checker ──────────────────────────────────────────────────────
const executePlanExpiryChecks = async () => {
    console.log("⏰ [Cron] Running Premium Plan Expiry Checks...");
    try {
        const now = new Date();

        // 1. Find all premium users whose subscription has expired
        const expiredUsers = await User.find({
            isPremium: true,
            premiumExpiryDate: { $lte: now }
        }).select('_id name email fcmToken premiumPlanName').lean();

        if (expiredUsers.length === 0) {
            console.log("[Cron] No expired premium plans found.");
            return;
        }

        console.log(`[Cron] Found ${expiredUsers.length} expired premium accounts. Revoking...`);

        // 2. Bulk revoke premium status
        const expiredIds = expiredUsers.map(u => u._id);
        await User.updateMany(
            { _id: { $in: expiredIds } },
            { $set: { isPremium: false } }
        );

        // 3. Load notification templates
        const [pushTemplate, emailTemplate] = await Promise.all([
            NotificationTemplate.findOne({ key: 'plan_expired_push' }).lean(),
            NotificationTemplate.findOne({ key: 'plan_expired_email' }).lean(),
        ]);

        const formatMsg = (text, vars) => {
            if (!text) return '';
            let result = text;
            Object.keys(vars).forEach(k => { result = result.replace(new RegExp(`{{${k}}}`, 'g'), vars[k]); });
            return result;
        };

        // 4. Send notifications (batch push + individual emails)
        let batchTokens = [];
        let batchLogs = [];

        for (const user of expiredUsers) {
            const planName = user.premiumPlanName || 'Premium';
            const vars = { name: user.name || 'Student', planName };

            // Push notification batch
            if (pushTemplate && user.fcmToken) {
                const title = formatMsg(pushTemplate.subject, vars);
                const body = formatMsg(pushTemplate.body, vars);
                batchTokens.push(user.fcmToken);
                batchLogs.push({ userId: user._id, type: 'push', title, body, templateKey: 'plan_expired_push', status: 'sent' });

                if (batchTokens.length === 500) {
                    await NotificationLog.insertMany(batchLogs);
                    await sendNotificationToQueue('push_batch', {
                        tokens: batchTokens,
                        title: formatMsg(pushTemplate.subject, { name: 'Student', planName: 'Premium' }),
                        body: formatMsg(pushTemplate.body, { name: 'Student', planName: 'Premium' }),
                        data: { ...(pushTemplate.data || {}), channelId: 'system_alerts', priority: 'high' }
                    });
                    batchTokens = [];
                    batchLogs = [];
                }
            }

            // Individual email
            if (emailTemplate && user.email) {
                const subject = formatMsg(emailTemplate.subject, vars);
                const html = formatMsg(emailTemplate.body, vars);
                const log = await NotificationLog.create({
                    userId: user._id, type: 'email', title: subject, body: html,
                    templateKey: 'plan_expired_email', status: 'sent'
                });
                await sendNotificationToQueue('email', {
                    to: user.email, subject, html, logId: log._id.toString()
                });
            }
        }

        // Flush remaining push batch
        if (batchTokens.length > 0 && pushTemplate) {
            await NotificationLog.insertMany(batchLogs);
            await sendNotificationToQueue('push_batch', {
                tokens: batchTokens,
                title: formatMsg(pushTemplate.subject, { name: 'Student', planName: 'Premium' }),
                body: formatMsg(pushTemplate.body, { name: 'Student', planName: 'Premium' }),
                data: { ...(pushTemplate.data || {}), channelId: 'system_alerts', priority: 'high' }
            });
        }

        console.log(`✅ [Cron] Expiry check complete. Revoked ${expiredUsers.length} subscriptions.`);
    } catch (err) {
        console.error('[Cron] Plan expiry check error:', err.message);
    }
};

// ─── Cron Jobs ────────────────────────────────────────────────────────────────
export const initCronJobs = () => {

    // ── 1. EVERY MINUTE: fire Due ScheduledNotifications ──────────────────────
    cron.schedule("* * * * *", async () => {
        try {
            const now = new Date();

            // Fetch 'once' notifications that are due and still pending
            const dueOnce = await ScheduledNotification.find({
                scheduleType: 'once',
                status: 'pending',
                isEnabled: true,
                scheduledAt: { $lte: now }
            });

            for (const doc of dueOnce) {
                try {
                    await fireScheduledNotification(doc);
                    await ScheduledNotification.findByIdAndUpdate(doc._id, {
                        status: 'sent',
                        lastFiredAt: now
                    });
                    console.log(`[Cron] Fired scheduled notification: "${doc.title}"`);
                } catch (err) {
                    await ScheduledNotification.findByIdAndUpdate(doc._id, { status: 'failed' });
                    console.error(`[Cron] Failed to fire scheduled notification ${doc._id}:`, err.message);
                }
            }

            // Fetch 'daily'/'weekly' recurring notifications
            const recurringDocs = await ScheduledNotification.find({
                scheduleType: { $in: ['daily', 'weekly'] },
                status: 'recurring',
                isEnabled: true
            });

            for (const doc of recurringDocs) {
                // Prevent double-firing: skip if already fired in the last 55 minutes
                const lastFired = doc.lastFiredAt ? new Date(doc.lastFiredAt) : null;
                const msSinceLast = lastFired ? now - lastFired : Infinity;
                if (msSinceLast < 55 * 60 * 1000) continue;

                // Check if it's time to fire using a simple cron-expression match
                // For simplicity: check if the current time matches the cronExpression
                if (doc.cronExpression && cron.validate(doc.cronExpression)) {
                    // If cron task would fire "now" (within same minute)
                    // We use the scheduledAt time components for recurring
                    if (doc.scheduledAt) {
                        const scheduledHour = doc.scheduledAt.getHours();
                        const scheduledMinute = doc.scheduledAt.getMinutes();
                        const scheduledDay = doc.scheduledAt.getDay(); // 0=Sun
                        const isRightTime = now.getHours() === scheduledHour && now.getMinutes() === scheduledMinute;
                        const isRightDay = doc.scheduleType === 'daily' || now.getDay() === scheduledDay;

                        if (isRightTime && isRightDay) {
                            try {
                                await fireScheduledNotification(doc);
                                await ScheduledNotification.findByIdAndUpdate(doc._id, { lastFiredAt: now });
                            } catch (err) {
                                console.error(`[Cron] Recurring notification error ${doc._id}:`, err.message);
                            }
                        }
                    }
                }
            }

        } catch (err) {
            console.error("[Cron] Scheduler tick error:", err.message);
        }
    });

    // ── 2. DYNAMICALLY LOAD OTHERS FROM DB ─────────────────────────
    reloadSystemCrons();

    console.log("✅ Cron Jobs Initialized (Scheduler: every min | Dynamic Jobs Loaded)");
};
