import mongoose from "mongoose";

const { Schema } = mongoose;

const NotificationLogSchema = new Schema(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User" },
        type: { type: String, enum: ["email", "push"], required: true },
        title: { type: String },
        body: { type: String },
        imageUrl: { type: String },
        data: { type: Schema.Types.Mixed }, // Metadata like { screen: 'TestDetails' }
        status: { type: String, enum: ["sent", "failed"], default: "sent" },
        clicked: { type: Boolean, default: false },
        clickedAt: { type: Date },
        templateKey: { type: String }, // Which template was used, if any
    },
    { timestamps: true }
);

export const NotificationLog = mongoose.model("NotificationLog", NotificationLogSchema);
