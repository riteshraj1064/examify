import mongoose from "mongoose";
const { Schema, model } = mongoose;

const SupportTicketSchema = new Schema({
    ticketId: { type: String, unique: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    subject: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    category: {
        type: String,
        enum: ["technical", "payment", "account", "question_error", "result_issue", "other"],
        default: "other"
    },
    priority: { type: String, enum: ["low", "medium", "high"], default: "low" },
    status: { type: String, enum: ["open", "in_progress", "resolved", "closed"], default: "open", index: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    attachments: [{ url: String, publicId: String, name: String }],
    lastMessageAt: { type: Date, default: Date.now }
}, { timestamps: true });

// Auto-generate ticketId before save
SupportTicketSchema.pre("save", async function() {
    if (!this.ticketId) {
        const count = await this.constructor.countDocuments();
        this.ticketId = `TKT-${String(count + 1).padStart(5, "0")}`;
    }
});

export const SupportTicket = model("SupportTicket", SupportTicketSchema);
