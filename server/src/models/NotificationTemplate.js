import mongoose from "mongoose";

const { Schema, model } = mongoose;

const NotificationTemplateSchema = new Schema(
    {
        key: { type: String, required: true, unique: true, index: true }, // e.g., 'inactive_1d_push', 'inactive_3d_email'
        name: { type: String, required: true }, // Human readable name
        type: { type: String, enum: ["email", "push"], required: true },
        subject: { type: String }, // For emails
        body: { type: String, required: true }, // The message content (can contain HTML for emails)
        image: { type: String }, // Optional image URL for push notifications
        data: { type: Schema.Types.Mixed }, // Optional metadata for redirection (e.g., { screen: 'TestDetails', id: '123' })
        placeholders: [{ type: String }], // List of available placeholders like ['{{name}}']
    },
    { timestamps: true }
);

export const NotificationTemplate = model("NotificationTemplate", NotificationTemplateSchema);
