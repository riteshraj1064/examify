import mongoose from "mongoose";
import { NotificationTemplate } from "../models/NotificationTemplate.js";

const TEMPLATES = [
    {
        key: "plan_enrolled_push",
        name: "Plan Enrolled (Push)",
        type: "push",
        subject: "Welcome to Premium!",
        body: "Hey {{name}}, you've successfully enrolled in the {{planName}} plan! Enjoy your premium perks.",
        image: "",
        data: { screen: "Home" },
        placeholders: ["{{name}}", "{{planName}}", "{{expiryDate}}"]
    },
    {
        key: "plan_enrolled_email",
        name: "Plan Enrolled (Email)",
        type: "email",
        subject: "Premium Membership Activated 🎉",
        body: "<h3>Welcome to Premium, {{name}}!</h3><p>Your subscription to <strong>{{planName}}</strong> has been activated.</p><p>Your premium access is valid until <strong>{{expiryDate}}</strong>.</p><p>Thank you for upgrading!</p>",
        placeholders: ["{{name}}", "{{planName}}", "{{expiryDate}}"]
    },
    {
        key: "plan_expired_push",
        name: "Plan Expired (Push)",
        type: "push",
        subject: "Premium Expired",
        body: "Hey {{name}}, your {{planName}} subscription has expired. Renew now to restore your premium features!",
        image: "",
        data: { screen: "Premium" },
        placeholders: ["{{name}}", "{{planName}}"]
    },
    {
        key: "plan_expired_email",
        name: "Plan Expired (Email)",
        type: "email",
        subject: "Your Premium Membership has Expired",
        body: "<h3>Hi {{name}},</h3><p>We're writing to let you know that your <strong>{{planName}}</strong> subscription has expired.</p><p>Don't miss out on your ad-free experience and premium analytics. <a href='https://mydream.com/premium'>Renew your subscription today!</a></p>",
        placeholders: ["{{name}}", "{{planName}}"]
    }
];

export const seedNotificationTemplates = async () => {
    try {
        for (const template of TEMPLATES) {
            await NotificationTemplate.updateOne(
                { key: template.key },
                { $setOnInsert: template }, // Only insert if doesn't exist
                { upsert: true }
            );
        }
        console.log("✅ Notification templates seeded (upsert only)");
    } catch (err) {
        console.error("Error seeding templates:", err.message);
    }
};
