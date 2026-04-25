import { NotificationTrigger } from "../models/NotificationTrigger.js";
import { ScheduledNotification } from "../models/ScheduledNotification.js";
import { NotificationLog } from "../models/NotificationLog.js";
import { User } from "../models/User.js";
import { Test } from "../models/Test.js";
import { TestAttempt } from "../models/TestAttempt.js";
import { TestSeries } from "../models/TestSeries.js";
import { sendNotificationToQueue } from "../utils/messageBroker.js";
import { fireAdHocToTokens } from "../services/notificationTriggerService.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";

// ── Notification Triggers ──────────────────────────────────────────────────────

/**
 * GET /api/admin/notification-triggers
 * List all triggers
 */
export const listTriggers = async (req, res, next) => {
    try {
        const triggers = await NotificationTrigger.find().sort({ key: 1 }).lean();
        return successResponse(res, "Triggers fetched", triggers);
    } catch (err) { next(err); }
};

/**
 * PUT /api/admin/notification-triggers/:key
 * Update a trigger's content, enabled state, or delivery config.
 * Also handles upsert so new keys can be created if needed.
 */
export const updateTrigger = async (req, res, next) => {
    try {
        const { key } = req.params;
        const { name, description, isEnabled, title, body, imageUrl, channelId, priority, data } = req.body;

        const trigger = await NotificationTrigger.findOneAndUpdate(
            { key },
            { $set: { name, description, isEnabled, title, body, imageUrl, channelId, priority, data } },
            { new: true, runValidators: true, upsert: false }
        );

        if (!trigger) return errorResponse(res, 404, "Trigger not found");
        return successResponse(res, "Trigger updated", trigger);
    } catch (err) { next(err); }
};

// ── Scheduled Notifications ────────────────────────────────────────────────────

/**
 * GET /api/admin/scheduled-notifications
 */
export const listScheduled = async (req, res, next) => {
    try {
        const docs = await ScheduledNotification.find().sort({ createdAt: -1 }).lean();
        return successResponse(res, "Scheduled notifications fetched", docs);
    } catch (err) { next(err); }
};

/**
 * POST /api/admin/scheduled-notifications
 * Admin creates a new scheduled notification — no code required.
 */
export const createScheduled = async (req, res, next) => {
    try {
        const {
            title, body, imageUrl, channelId, priority, data,
            targetType, targetId,
            scheduleType, scheduledAt, cronExpression
        } = req.body;

        if (!title || !body) return errorResponse(res, 400, "Title and body are required");
        if (scheduleType === 'once' && !scheduledAt) return errorResponse(res, 400, "scheduledAt required for once type");

        const status = scheduleType === 'once' ? 'pending' : 'recurring';

        const doc = await ScheduledNotification.create({
            title, body, imageUrl, channelId, priority, data,
            targetType: targetType || 'all',
            targetId: targetId || null,
            scheduleType,
            scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
            cronExpression: cronExpression || null,
            status,
            isEnabled: true,
            createdBy: req.user?._id
        });

        return successResponse(res, "Scheduled notification created", doc);
    } catch (err) { next(err); }
};

/**
 * PUT /api/admin/scheduled-notifications/:id
 */
export const updateScheduled = async (req, res, next) => {
    try {
        const doc = await ScheduledNotification.findByIdAndUpdate(
            req.params.id,
            { $set: req.body },
            { new: true, runValidators: true }
        );
        if (!doc) return errorResponse(res, 404, "Scheduled notification not found");
        return successResponse(res, "Updated", doc);
    } catch (err) { next(err); }
};

/**
 * DELETE /api/admin/scheduled-notifications/:id
 */
export const deleteScheduled = async (req, res, next) => {
    try {
        const doc = await ScheduledNotification.findByIdAndDelete(req.params.id);
        if (!doc) return errorResponse(res, 404, "Not found");
        return successResponse(res, "Deleted");
    } catch (err) { next(err); }
};

// ── Manual Broadcast ───────────────────────────────────────────────────────────

/**
 * POST /api/admin/notifications/broadcast
 * Broadcast to: all users / test series subscribers / single user
 */
export const manualBroadcast = async (req, res, next) => {
    try {
        const {
            targetType, targetId,
            title, body, imageUrl,
            channelId, priority, data
        } = req.body;

        if (!title || !body) return errorResponse(res, 400, "Title and body are required");

        const pushData = {
            ...(data || {}),
            channelId: channelId || 'daily_practice',
            priority: priority || 'normal'
        };

        let userQuery = { fcmToken: { $exists: true, $ne: null } };

        if (targetType === 'user') {
            // Support lookup by userId, email, or name
            const isObjectId = /^[0-9a-fA-F]{24}$/.test(targetId);
            if (isObjectId) {
                userQuery._id = targetId;
            } else {
                const matched = await User.findOne({
                    $or: [{ email: targetId }, { name: { $regex: targetId, $options: 'i' } }]
                });
                if (!matched) return errorResponse(res, 404, "User not found");
                userQuery._id = matched._id;
            }
        } else if (targetType === 'series') {
            const testsInSeries = await Test.find({ testSeries: targetId }).select('_id').lean();
            const testIds = testsInSeries.map(t => t._id);
            const userIds = await TestAttempt.distinct('user', { test: { $in: testIds } });
            userQuery._id = { $in: userIds };
        }
        // 'all' → no extra filter needed

        const matchingUsers = await User.find(userQuery).select('_id fcmToken name').lean();
        const tokens = matchingUsers.map(u => u.fcmToken);
        const logs = matchingUsers.map(u => ({
            userId: u._id, type: "push", title, body,
            templateKey: "manual_broadcast", status: "sent"
        }));

        await fireAdHocToTokens(tokens, { title, body, imageUrl, data: pushData }, logs);

        return successResponse(res, `Broadcast sent to ${tokens.length} device(s)`, { sent: tokens.length });
    } catch (err) { next(err); }
};

/**
 * GET /api/admin/notifications/test-series-list
 * For the admin UI dropdown — simple list of series name + id
 */
export const getSeriesList = async (req, res, next) => {
    try {
        const series = await TestSeries.find().select('title _id').lean();
        return successResponse(res, "Series list", series);
    } catch (err) { next(err); }
};
