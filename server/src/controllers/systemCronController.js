import { SystemCronJob } from "../models/SystemCronJob.js";
import { reloadSystemCrons } from "../utils/cronJobs.js";

// Ensure default jobs exist
const initializeDefaultJobs = async () => {
    const defaults = [
        {
            jobKey: "daily_test_available",
            name: "Daily Test Availability Alert",
            description: "Fires every morning to notify users that the new daily test is unlocked.",
            cronExpression: "0 7 * * *", // 7 AM
        },
        {
            jobKey: "inactive_nudges",
            name: "Inactivity Engagement Nudges",
            description: "Fires to check if users have been inactive for 24h (Push) or 72h (Email) and sends engagement nudges.",
            cronExpression: "0 10 * * *", // 10 AM
        },
        {
            jobKey: "monetization_expiry_checks",
            name: "Premium Plan Expiry Check",
            description: "Runs daily at 8 AM. Finds expired premium subscribers, revokes their access, and sends email + push notifications to prompt renewal.",
            cronExpression: "0 8 * * *", // 8 AM
        }
    ];

    for (const job of defaults) {
        const exists = await SystemCronJob.findOne({ jobKey: job.jobKey });
        if (!exists) {
            await SystemCronJob.create(job);
        }
    }
};

// @desc    Get all system cron jobs
// @route   GET /api/admin/system-crons
// @access  Private/Admin
export const getSystemCrons = async (req, res, next) => {
    try {
        await initializeDefaultJobs(); // Run once on fetch to ensure defaults
        const crons = await SystemCronJob.find({}).sort({ name: 1 });
        res.status(200).json({ success: true, count: crons.length, data: crons });
    } catch (error) {
        next(error);
    }
};

// @desc    Update a system cron job
// @route   PUT /api/admin/system-crons/:id
// @access  Private/Admin
export const updateSystemCron = async (req, res, next) => {
    try {
        const { isEnabled, cronExpression } = req.body;
        
        let job = await SystemCronJob.findById(req.params.id);
        if (!job) {
            return res.status(404).json({ success: false, message: "System cron job not found" });
        }

        job.isEnabled = isEnabled !== undefined ? isEnabled : job.isEnabled;
        if (cronExpression) job.cronExpression = cronExpression;

        await job.save();

        // Dynamically reload cron jobs in the active Node process
        await reloadSystemCrons();

        res.status(200).json({ success: true, data: job });
    } catch (error) {
        next(error);
    }
};
