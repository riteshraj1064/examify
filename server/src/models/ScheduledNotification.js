import mongoose from "mongoose";

const { Schema, model } = mongoose;

/**
 * ScheduledNotification — Admin-created automatic notifications.
 * A cron job polls this collection and fires scheduled pushes — no code required.
 */
const ScheduledNotificationSchema = new Schema(
    {
        // Content
        title: { type: String, required: true },
        body: { type: String, required: true },
        imageUrl: { type: String, default: "" },
        channelId: {
            type: String,
            enum: ["daily_practice", "high_priority", "system_alerts"],
            default: "daily_practice"
        },
        priority: { type: String, enum: ["normal", "high"], default: "normal" },
        data: { type: Schema.Types.Mixed, default: {} }, // e.g. { screen: 'DailyTests' }

        // Targeting
        targetType: {
            type: String,
            enum: ["all", "series", "user"],
            required: true,
            default: "all"
        },
        targetId: { type: String, default: null }, // seriesId or userId (when targetType != 'all')

        // Scheduling
        scheduleType: {
            type: String,
            enum: ["once", "daily", "weekly"],
            required: true,
            default: "once"
        },
        scheduledAt: { type: Date, default: null },     // For 'once' — exact datetime to fire
        cronExpression: { type: String, default: null }, // For 'daily'/'weekly' — e.g. "0 8 * * *"

        // State
        isEnabled: { type: Boolean, default: true },
        lastFiredAt: { type: Date, default: null },    // Prevents double-firing
        status: {
            type: String,
            enum: ["pending", "sent", "failed", "recurring"],
            default: "pending"
        },

        createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    },
    { timestamps: true }
);

// Index for the cron ticker — fast lookup of pending, enabled, scheduled notifications
ScheduledNotificationSchema.index({ status: 1, isEnabled: 1, scheduledAt: 1 });

export const ScheduledNotification = model("ScheduledNotification", ScheduledNotificationSchema);
