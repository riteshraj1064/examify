import mongoose from "mongoose";
import { NotificationTrigger } from "../models/NotificationTrigger.js";

const TRIGGERS = [
    {
        key: "test_unlock",
        name: "Test Unlocked",
        description: "Fires when a user completes a test and the next one is unlocked",
        isEnabled: true,
        title: "🔓 New Test Unlocked!",
        body: "Hey {{name}}, you've unlocked \"{{testTitle}}\". Keep the momentum going!",
        channelId: "high_priority",
        priority: "high",
        data: { screen: "Tests", testId: "{{testId}}" },
        placeholders: ["{{name}}", "{{testTitle}}", "{{testId}}"]
    },
    {
        key: "test_result_ready",
        name: "Test Result Ready",
        description: "Fires immediately after a user submits any test",
        isEnabled: true,
        title: "📊 Your Result is Ready!",
        body: "You scored {{score}} marks with {{correct}} correct answers in \"{{testTitle}}\". View your detailed analysis!",
        channelId: "high_priority",
        priority: "high",
        data: { screen: "Results" },
        placeholders: ["{{name}}", "{{testTitle}}", "{{score}}", "{{correct}}"]
    },
    {
        key: "live_test_24h",
        name: "Live Test: 24 Hours Before",
        description: "Auto-scheduled 24 hours before a live test starts",
        isEnabled: true,
        title: "⏰ Live Test Tomorrow!",
        body: "\"{{testTitle}}\" goes live in 24 hours. Get ready and warm up!",
        channelId: "high_priority",
        priority: "high",
        data: { screen: "LiveTest" },
        placeholders: ["{{name}}", "{{testTitle}}"]
    },
    {
        key: "live_test_1h",
        name: "Live Test: 1 Hour Before",
        description: "Auto-scheduled 1 hour before a live test starts",
        isEnabled: true,
        title: "🔔 Live Test in 1 Hour!",
        body: "\"{{testTitle}}\" is starting soon! Get in the zone now.",
        channelId: "high_priority",
        priority: "high",
        data: { screen: "LiveTest" },
        placeholders: ["{{name}}", "{{testTitle}}"]
    },
    {
        key: "live_test_now",
        name: "Live Test: NOW LIVE",
        description: "Fires at the exact moment a live test starts",
        isEnabled: true,
        title: "🔴 LIVE NOW — Join the Test!",
        body: "\"{{testTitle}}\" has started! Join now before time runs out.",
        imageUrl: "",
        channelId: "high_priority",
        priority: "high",
        data: { screen: "LiveTest" },
        placeholders: ["{{name}}", "{{testTitle}}"]
    },
    {
        key: "daily_test_available",
        name: "Daily Test Available",
        description: "Fires every morning when the daily test is ready",
        isEnabled: true,
        title: "📚 Daily Test is Ready!",
        body: "Hey {{name}}, your daily practice test for {{date}} is live. Start now and build your streak!",
        channelId: "daily_practice",
        priority: "normal",
        data: { screen: "DailyTests" },
        placeholders: ["{{name}}", "{{date}}"]
    },
    {
        key: "inactivity_1d",
        name: "Inactivity: 1 Day",
        description: "Push to users who were last active 1 day ago",
        isEnabled: true,
        title: "👋 We Miss You!",
        body: "Hey {{name}}, you haven't practiced today. Even 15 minutes can make a difference!",
        channelId: "daily_practice",
        priority: "normal",
        data: { screen: "Home" },
        placeholders: ["{{name}}"]
    }
];

export const seedNotificationTriggers = async () => {
    try {
        for (const trigger of TRIGGERS) {
            await NotificationTrigger.updateOne(
                { key: trigger.key },
                { $setOnInsert: trigger }, // Only insert if doesn't exist — never overwrite admin changes
                { upsert: true }
            );
        }
        console.log("✅ Notification triggers seeded (upsert only, admin changes preserved)");
    } catch (err) {
        console.error("Error seeding triggers:", err.message);
    }
};
