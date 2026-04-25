import mongoose from "mongoose";

const { Schema, model } = mongoose;

/**
 * SystemCronJob — Manages core backend automation jobs (Inactivity Check, Daily Available).
 * Admin can adjust the execution times (cronExpression) directly from the UI.
 */
const SystemCronJobSchema = new Schema(
    {
        jobKey: {
            type: String,
            required: true,
            unique: true,
            index: true,
            // e.g. inactive_1d_push, inactive_3d_email, daily_test_available
        },
        name: { type: String, required: true },
        description: { type: String },
        isEnabled: { type: Boolean, default: true },
        
        // Timing
        cronExpression: { type: String, required: true, default: "0 10 * * *" }, // e.g. "0 10 * * *" mapping to 10:00 AM

        // Links to a specific NotificationTemplate or System internal trigger
        templateKey: { type: String }, 
        
        // Advanced Custom Filters parsed by backend mapped conditionally to this job
        timeConfig: { type: Schema.Types.Mixed, default: {} },
    },
    { timestamps: true }
);

export const SystemCronJob = model("SystemCronJob", SystemCronJobSchema);
