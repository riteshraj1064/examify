import { NotificationTrigger } from "../models/NotificationTrigger.js";
import { NotificationLog } from "../models/NotificationLog.js";
import { User } from "../models/User.js";
import { Test } from "../models/Test.js";
import { TestAttempt } from "../models/TestAttempt.js";
import { sendNotificationToQueue } from "../utils/messageBroker.js";

/**
 * Replace {{placeholder}} variables in a string
 */
const interpolate = (text, vars = {}) => {
    let result = text;
    Object.keys(vars).forEach(key => {
        result = result.replace(new RegExp(`{{${key}}}`, 'g'), vars[key] ?? '');
    });
    return result;
};

/**
 * Build the FCM push payload from a trigger config + variables
 */
const buildPayload = (trigger, vars = {}) => {
    // Add common fallback variables if missing
    const safeVars = {
        userName: vars.userName || vars.name || 'Student',
        testName: vars.testName || vars.testTitle || 'Test',
        testSeriesName: vars.testSeriesName || vars.seriesName || 'Series',
        score: vars.score || '0',
        date: vars.date || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        ...vars
    };

    const title = interpolate(trigger.title, safeVars);
    const body = interpolate(trigger.body, safeVars);

    // Interpolate data values too (e.g., { testId: '{{testId}}' })
    const data = {};
    if (trigger.data) {
        Object.keys(trigger.data).forEach(k => {
            data[k] = interpolate(String(trigger.data[k]), safeVars);
        });
    }
    data.channelId = trigger.channelId || 'daily_practice';
    data.priority = trigger.priority || 'normal';

    return { title, body, imageUrl: trigger.imageUrl, data };
};

/**
 * Fire a trigger to a SINGLE user by their FCM token
 * @param {string} key - trigger key
 * @param {Object} user - user document (must have fcmToken)
 * @param {Object} vars - placeholder variables e.g. { name: 'Rahul', testTitle: 'Mock Test 1' }
 */
export const fireTriggerToUser = async (key, user, vars = {}) => {
    try {
        const trigger = await NotificationTrigger.findOne({ key, isEnabled: true });
        if (!trigger || !user?.fcmToken) return;

        const mergedVars = { 
            userName: user.name || 'Student', 
            name: user.name || 'Student', 
            ...vars 
        };
        const { title, body, imageUrl, data } = buildPayload(trigger, mergedVars);

        const log = await NotificationLog.create({
            userId: user._id,
            type: "push",
            title,
            body,
            templateKey: key,
            status: "sent"
        });

        await sendNotificationToQueue("push", {
            token: user.fcmToken,
            title,
            body,
            imageUrl,
            data: { ...data, logId: log._id.toString() }
        });

        console.log(`[Trigger] '${key}' sent to user ${user._id}`);
    } catch (err) {
        console.error(`[Trigger] Error firing '${key}' to user:`, err.message);
    }
};

/**
 * Fire a trigger to all users enrolled in a Test Series
 * (users who have attempted any test in the series)
 */
export const fireTriggerToSeries = async (key, seriesId, vars = {}) => {
    try {
        const trigger = await NotificationTrigger.findOne({ key, isEnabled: true });
        if (!trigger) return;

        // Find distinct user IDs who have attempted tests in this series
        const testsInSeries = await Test.find({ testSeries: seriesId }).select('_id').lean();
        const testIds = testsInSeries.map(t => t._id);

        const userIds = await TestAttempt.distinct('user', { test: { $in: testIds } });

        const cursor = User.find({
            _id: { $in: userIds },
            fcmToken: { $exists: true, $ne: null }
        }).cursor();

        let batchTokens = [];
        let batchLogs = [];

        const { title, body, imageUrl, data } = buildPayload(trigger, { ...vars, userName: 'Student', name: 'Student' });

        for (let user = await cursor.next(); user != null; user = await cursor.next()) {
            batchTokens.push(user.fcmToken);
            batchLogs.push({ userId: user._id, type: "push", title, body, templateKey: key, status: "sent" });

            if (batchTokens.length === 500) {
                await NotificationLog.insertMany(batchLogs);
                await sendNotificationToQueue("push_batch", { tokens: batchTokens, title, body, imageUrl, data });
                batchTokens = [];
                batchLogs = [];
            }
        }

        if (batchTokens.length > 0) {
            await NotificationLog.insertMany(batchLogs);
            await sendNotificationToQueue("push_batch", { tokens: batchTokens, title, body, imageUrl, data });
        }

        console.log(`[Trigger] '${key}' sent to series ${seriesId}`);
    } catch (err) {
        console.error(`[Trigger] Error firing '${key}' to series:`, err.message);
    }
};

/**
 * Fire a trigger to ALL users with an FCM token (cursor + batch for scale)
 */
export const fireTriggerToAll = async (key, vars = {}) => {
    try {
        const trigger = await NotificationTrigger.findOne({ key, isEnabled: true });
        if (!trigger) return;

        const { title, body, imageUrl, data } = buildPayload(trigger, { ...vars, userName: 'Student', name: 'Student' });

        const cursor = User.find({ fcmToken: { $exists: true, $ne: null } }).cursor();

        let batchTokens = [];
        let batchLogs = [];

        for (let user = await cursor.next(); user != null; user = await cursor.next()) {
            batchTokens.push(user.fcmToken);
            batchLogs.push({ userId: user._id, type: "push", title, body, templateKey: key, status: "sent" });

            if (batchTokens.length === 500) {
                await NotificationLog.insertMany(batchLogs);
                await sendNotificationToQueue("push_batch", { tokens: batchTokens, title, body, imageUrl, data });
                batchTokens = [];
                batchLogs = [];
            }
        }

        if (batchTokens.length > 0) {
            await NotificationLog.insertMany(batchLogs);
            await sendNotificationToQueue("push_batch", { tokens: batchTokens, title, body, imageUrl, data });
        }

        console.log(`[Trigger] '${key}' sent to ALL users`);
    } catch (err) {
        console.error(`[Trigger] Error firing '${key}' to all:`, err.message);
    }
};

/**
 * Fire an ad-hoc push to a list of FCM tokens (for ScheduledNotification broadcasts)
 * Does NOT rely on a NotificationTrigger document
 */
export const fireAdHocToTokens = async (tokens, payload, logs) => {
    try {
        const { title, body, imageUrl, data } = payload;
        let batchTokens = [];
        let batchLogs = [];

        for (let i = 0; i < tokens.length; i++) {
            batchTokens.push(tokens[i]);
            batchLogs.push(logs[i]);

            if (batchTokens.length === 500) {
                await NotificationLog.insertMany(batchLogs);
                await sendNotificationToQueue("push_batch", { tokens: batchTokens, title, body, imageUrl, data });
                batchTokens = [];
                batchLogs = [];
            }
        }

        if (batchTokens.length > 0) {
            await NotificationLog.insertMany(batchLogs);
            await sendNotificationToQueue("push_batch", { tokens: batchTokens, title, body, imageUrl, data });
        }
    } catch (err) {
        console.error(`[AdHoc] Error sending ad-hoc batch:`, err.message);
    }
};
