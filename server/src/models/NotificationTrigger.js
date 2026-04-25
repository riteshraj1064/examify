import mongoose from "mongoose";

const { Schema, model } = mongoose;

/**
 * NotificationTrigger — Admin-configurable event-driven push notification templates.
 * Each document maps to one application event (e.g. test_unlock, live_test_now).
 */
const NotificationTriggerSchema = new Schema(
    {
        key: {
            type: String,
            required: true,
            unique: true,
            index: true,
            // Built-in keys: test_unlock, live_test_now, live_test_1h, live_test_24h,
            // daily_test_available, test_result_ready, inactivity_1d, inactivity_3d_email
        },
        name: { type: String, required: true },
        description: { type: String }, // Shown in admin panel to explain when this fires
        isEnabled: { type: Boolean, default: true },

        // Notification Content
        title: { type: String, required: true }, // Supports {{name}}, {{testTitle}}, etc.
        body: { type: String, required: true },  // Supports placeholders
        imageUrl: { type: String, default: "" },

        // Delivery Config
        channelId: {
            type: String,
            enum: ["daily_practice", "high_priority", "system_alerts"],
            default: "daily_practice"
        },
        priority: { type: String, enum: ["normal", "high"], default: "normal" },

        // Deep Link Data — e.g. { screen: 'Tests', testId: '{{testId}}' }
        data: { type: Schema.Types.Mixed, default: {} },

        // Placeholders available for admin reference
        placeholders: [{ type: String }],
    },
    { timestamps: true }
);

export const NotificationTrigger = model("NotificationTrigger", NotificationTriggerSchema);
