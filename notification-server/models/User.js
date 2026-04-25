import mongoose from "mongoose";

const { Schema, model } = mongoose;

const UserSchema = new Schema(
    {
        name: { type: String, required: true },
        email: { type: String, required: true, unique: true, index: true },
        password: { type: String },

        // Push Notifications
        fcmToken: { type: String, default: null },
        
        // Token failure tracking
        tokenFailureCount: { type: Number, default: 0 },
        lastTokenFailureAt: { type: Date, default: null },
        isTokenBlacklisted: { type: Boolean, default: false },

        lastActiveAt: { type: Date, default: Date.now },

        // App Settings
        settings: {
            notificationsEnabled: { type: Boolean, default: true },
        },

        // Monetization
        isPremium: { type: Boolean, default: false },
        premiumExpiryDate: { type: Date, default: null },
    },
    { timestamps: true }
);

// Index for quick lookups of users with valid tokens
UserSchema.index({ fcmToken: 1, isTokenBlacklisted: 1 });

export const User = model("User", UserSchema);
