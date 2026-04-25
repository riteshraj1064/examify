import mongoose from "mongoose";

const { Schema, model } = mongoose;

const UserSchema = new Schema(
    {
        name: { type: String, required: true },
        email: { type: String, required: true, unique: true, index: true },
        password: { type: String }, // Optional for Google users
        role: { type: String, enum: ["USER", "ADMIN", "SUPER_ADMIN"], default: "USER" },
        permissions: [{ type: String }],
        avatar: { type: String, default: null },

        // Extended Profile Fields
        phone: { type: String, default: null },
        bio: { type: String, default: null },
        location: { type: String, default: null },

        // OTP & Verification
        isVerified: { type: Boolean, default: false },
        otpCode: { type: String, default: null },
        otpExpiresAt: { type: Date, default: null },

        // Google OAuth
        googleId: { type: String, default: null, index: true, sparse: true },
        authProvider: { type: String, enum: ["local", "google"], default: "local" },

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
            theme: { type: String, enum: ['system', 'light', 'dark'], default: 'system' }
        },
        
        // Monetization
        isPremium: { type: Boolean, default: false },
        premiumExpiryDate: { type: Date, default: null },
        premiumPlanName: { type: String, default: null }, // Stored for expiry notifications
    },
    { timestamps: true }
);

export const User = model("User", UserSchema);
