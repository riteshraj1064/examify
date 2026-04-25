import { NotificationTemplate } from "../models/NotificationTemplate.js";
import { NotificationLog } from "../models/NotificationLog.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";

// @desc    Get all notification templates
// @route   GET /api/notifications/templates
// @access  Private (Super Admin)
export const getTemplates = async (req, res) => {
    try {
        const templates = await NotificationTemplate.find();
        return successResponse(res, "Templates retrieved", templates);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

export const createTemplate = async (req, res) => {
    try {
        const { key, name, type, subject, body, image, data, placeholders } = req.body;

        if (!key || !name || !type || !body) {
            return errorResponse(res, 400, "Key, name, type, and body are required");
        }

        const exactTemplate = await NotificationTemplate.findOne({ key });
        if (exactTemplate) return errorResponse(res, 400, "A template with this key already exists");

        const template = await NotificationTemplate.create({
            key, name, type, subject, body, image, data, placeholders
        });

        return successResponse(res, "Template created successfully", template);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// @desc    Update a notification template
// @route   PUT /api/notifications/templates/:key
// @access  Private (Super Admin)
export const updateTemplate = async (req, res) => {
    try {
        const { key } = req.params;
        const { subject, body, image, data } = req.body;

        const template = await NotificationTemplate.findOneAndUpdate(
            { key },
            { subject, body, image, data },
            { new: true }
        );

        if (!template) return errorResponse(res, 404, "Template not found");

        return successResponse(res, "Template updated successfully", template);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// Seed function to initialize default templates
export const seedDefaultTemplates = async () => {
    const defaults = [
        {
            key: "inactive_1d_push",
            name: "1-Day Inactive Push",
            type: "push",
            body: "Hi {{name}}, we missed you today! 🚀 New tests are waiting for you in Examify.",
            placeholders: ["{{name}}"]
        },
        {
            key: "inactive_3d_email",
            name: "3-Day Inactive Email",
            type: "email",
            subject: "We miss you at Examify! 🚀",
            body: "<h1>Hello {{name}}!</h1><p>It's been a few days since we saw you. Continuous practice is the key to success!</p><p>Check out the latest live tests and daily quizzes available now.</p>",
            placeholders: ["{{name}}"]
        },
        {
            key: "new_test_alert",
            name: "New Test Alert (Push)",
            type: "push",
            body: "🚀 New Exam Alert: {{testTitle}} is now available! Take the test now.",
            placeholders: ["{{testTitle}}"]
        },
        {
            key: "daily_test_alert",
            name: "Daily Test Alert (Push)",
            type: "push",
            body: "Today's Daily Practice: {{testTitle}} is now live! 📚",
            placeholders: ["{{testTitle}}"]
        },
        {
            key: "welcome_email",
            name: "Welcome Email",
            type: "email",
            subject: "Welcome to Examify, {{name}}! 🌟",
            body: "<h1>Welcome to Examify!</h1><p>Hi {{name}},</p><p>We are thrilled to have you on board. Start exploring our test series and live quizzes to accelerate your learning journey.</p><p>Best,<br>The Examify Team</p>",
            placeholders: ["{{name}}", "{{email}}"]
        },
        {
            key: "login_alert_email",
            name: "New Login Alert",
            type: "email",
            subject: "Security Alert: New Sign-In to your account",
            body: "<h2>New Sign-In Detected</h2><p>Hi {{name}},</p><p>We noticed a new login to your account (<strong>{{email}}</strong>) at <strong>{{loginTime}}</strong>.</p><p>If this was you, you can safely ignore this email. If you don't recognize this activity, please contact support immediately.</p>",
            placeholders: ["{{name}}", "{{email}}", "{{loginTime}}"]
        },
        {
            key: "otp_2fa_email",
            name: "Login/Signup OTP Verification",
            type: "email",
            subject: "Your Examify Verification Code 🔒",
            body: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden">
  <div style="background:linear-gradient(135deg,#06b6d4,#3b82f6);padding:32px;text-align:center">
    <h1 style="margin:0;font-size:24px;color:#fff">Verification Required</h1>
  </div>
  <div style="padding:32px;text-align:center">
    <p style="font-size:16px;margin-top:0">Hi <strong>{{name}}</strong>,</p>
    <p style="color:#94a3b8;line-height:1.6">Please use the verification code below to securely access your account:</p>
    
    <div style="background:#1e293b;border:1px solid #334155;border-radius:12px;padding:24px;margin:32px 0">
      <div style="font-size:36px;font-weight:900;letter-spacing:12px;color:#38bdf8">{{otpCode}}</div>
    </div>
    
    <p style="color:#f87171;font-size:13px;line-height:1.6">This code will expire in 10 minutes. If you did not request this, please disregard this email.</p>
  </div>
</div>`,
            placeholders: ["{{name}}", "{{email}}", "{{otpCode}}"]
        },
        {
            key: "otp_reset_password_email",
            name: "Password Reset Request",
            type: "email",
            subject: "Reset your Examify password 🔑",
            body: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden">
  <div style="background:linear-gradient(135deg,#f43f5e,#a855f7);padding:32px;text-align:center">
    <h1 style="margin:0;font-size:24px;color:#fff">Reset Password</h1>
  </div>
  <div style="padding:32px;text-align:center">
    <p style="font-size:16px;margin-top:0">Hi <strong>{{name}}</strong>,</p>
    <p style="color:#94a3b8;line-height:1.6">We received a request to reset the password for your Examify account associated with <strong>{{email}}</strong>.</p>
    
    <div style="background:#1e293b;border:1px solid #334155;border-radius:12px;padding:24px;margin:32px 0">
      <div style="font-size:36px;font-weight:900;letter-spacing:12px;color:#f43f5e">{{otpCode}}</div>
    </div>
    
    <p style="color:#f87171;font-size:13px;line-height:1.6">This code will expire in 10 minutes. Do not share this code with anyone.</p>
  </div>
</div>`,
            placeholders: ["{{name}}", "{{email}}", "{{otpCode}}"]
        },
        // ── Payment: Success ────────────────────────────────────────────────
        {
            key: "payment_success_push",
            name: "Payment Success (Push)",
            type: "push",
            subject: "🎉 You're now Premium!",
            body: "Hi {{name}}! Your payment of ₹{{amount}} for {{planName}} was successful. Enjoy premium access until {{expiryDate}}! 🚀",
            placeholders: ["{{name}}", "{{amount}}", "{{planName}}", "{{expiryDate}}"],
            data: { screen: "Premium", channelId: "high_priority", priority: "high" }
        },
        {
            key: "payment_success_email",
            name: "Payment Success (Email)",
            type: "email",
            subject: "🎉 Payment Confirmed — Welcome to Examify Premium!",
            body: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden">
  <div style="background:linear-gradient(135deg,#7c3aed,#a855f7);padding:40px 32px;text-align:center">
    <div style="font-size:52px;margin-bottom:12px">🎉</div>
    <h1 style="margin:0;font-size:26px;font-weight:900;color:#fff">Payment Confirmed!</h1>
    <p style="margin:8px 0 0;font-size:15px;color:rgba(255,255,255,0.8)">Welcome to Examify Premium</p>
  </div>
  <div style="padding:32px">
    <p style="font-size:16px;margin-top:0">Hi <strong>{{name}}</strong>,</p>
    <p style="color:#94a3b8;line-height:1.6">Your payment has been successfully processed. You now have full premium access!</p>

    <div style="background:#1e293b;border:1px solid #334155;border-radius:12px;padding:20px;margin:24px 0">
      <table style="width:100%;border-collapse:collapse">
        <tr><td style="padding:8px 0;color:#64748b;font-size:13px">Plan</td><td style="padding:8px 0;color:#fff;font-weight:700;text-align:right">{{planName}}</td></tr>
        <tr style="border-top:1px solid #334155"><td style="padding:8px 0;color:#64748b;font-size:13px">Amount Paid</td><td style="padding:8px 0;color:#a855f7;font-weight:900;font-size:18px;text-align:right">₹{{amount}}</td></tr>
        <tr style="border-top:1px solid #334155"><td style="padding:8px 0;color:#64748b;font-size:13px">Valid Until</td><td style="padding:8px 0;color:#10b981;font-weight:700;text-align:right">{{expiryDate}}</td></tr>
        <tr style="border-top:1px solid #334155"><td style="padding:8px 0;color:#64748b;font-size:13px">Payment ID</td><td style="padding:8px 0;color:#94a3b8;font-size:12px;text-align:right;font-family:monospace">{{paymentId}}</td></tr>
      </table>
    </div>

    <div style="background:#0f2818;border:1px solid #166534;border-radius:12px;padding:16px;margin-bottom:24px">
      <p style="margin:0;color:#4ade80;font-size:14px">✅ Ad-free experience &nbsp; ✅ Deep analytics &nbsp; ✅ Priority support</p>
    </div>

    <a href="https://mydream.app" style="display:block;background:linear-gradient(135deg,#7c3aed,#a855f7);color:#fff;text-decoration:none;text-align:center;padding:16px;border-radius:12px;font-weight:900;font-size:15px;letter-spacing:0.5px">Open Examify App →</a>
  </div>
  <div style="padding:20px 32px;border-top:1px solid #1e293b;text-align:center;color:#475569;font-size:12px">
    <p style="margin:0">Examify · This is a system-generated email · <a href="mailto:support@thegeniuss.co.in" style="color:#7c3aed;text-decoration:none">Contact Support</a></p>
  </div>
</div>`,
            placeholders: ["{{name}}", "{{amount}}", "{{planName}}", "{{expiryDate}}", "{{paymentId}}"]
        },

        // ── Payment: Failed ─────────────────────────────────────────────────
        {
            key: "payment_failed_push",
            name: "Payment Failed (Push)",
            type: "push",
            subject: "⚠️ Payment Failed",
            body: "Hi {{name}}, your payment of ₹{{amount}} could not be processed. Please try again or contact support.",
            placeholders: ["{{name}}", "{{amount}}"],
            data: { screen: "Premium", channelId: "high_priority", priority: "high" }
        },
        {
            key: "payment_failed_email",
            name: "Payment Failed (Email)",
            type: "email",
            subject: "⚠️ Payment Failed — Examify",
            body: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden">
  <div style="background:linear-gradient(135deg,#7f1d1d,#ef4444);padding:40px 32px;text-align:center">
    <div style="font-size:52px;margin-bottom:12px">⚠️</div>
    <h1 style="margin:0;font-size:26px;font-weight:900;color:#fff">Payment Failed</h1>
    <p style="margin:8px 0 0;font-size:15px;color:rgba(255,255,255,0.8)">We could not process your payment</p>
  </div>
  <div style="padding:32px">
    <p style="font-size:16px;margin-top:0">Hi <strong>{{name}}</strong>,</p>
    <p style="color:#94a3b8;line-height:1.6">Unfortunately, your payment of <strong style="color:#f87171">₹{{amount}}</strong> for the <strong>{{planName}}</strong> plan could not be processed.</p>

    <div style="background:#1e0a0a;border:1px solid #7f1d1d;border-radius:12px;padding:16px;margin:24px 0">
      <p style="margin:0;color:#fca5a5;font-size:14px">Common reasons: insufficient funds, card declined, or connection timeout. No amount has been deducted.</p>
    </div>

    <a href="https://mydream.app/premium" style="display:block;background:linear-gradient(135deg,#7c3aed,#a855f7);color:#fff;text-decoration:none;text-align:center;padding:16px;border-radius:12px;font-weight:900;font-size:15px;letter-spacing:0.5px">Try Again →</a>

    <p style="color:#64748b;font-size:13px;text-align:center;margin-top:20px">Need help? <a href="mailto:support@thegeniuss.co.in" style="color:#7c3aed;text-decoration:none">Contact Support</a></p>
  </div>
  <div style="padding:20px 32px;border-top:1px solid #1e293b;text-align:center;color:#475569;font-size:12px">
    <p style="margin:0">Examify · <a href="mailto:support@thegeniuss.co.in" style="color:#7c3aed;text-decoration:none">support@thegeniuss.co.in</a></p>
  </div>
</div>`,
            placeholders: ["{{name}}", "{{amount}}", "{{planName}}"]
        },

        // ── Payment: Refunded ───────────────────────────────────────────────
        {
            key: "payment_refunded_push",
            name: "Payment Refunded (Push)",
            type: "push",
            subject: "↩️ Refund Initiated",
            body: "Hi {{name}}, your refund of ₹{{amount}} for {{planName}} has been initiated. It may take 5-7 business days.",
            placeholders: ["{{name}}", "{{amount}}", "{{planName}}"],
            data: { screen: "Support", channelId: "high_priority", priority: "high" }
        },
        {
            key: "payment_refunded_email",
            name: "Payment Refunded (Email)",
            type: "email",
            subject: "↩️ Refund Initiated — Examify",
            body: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden">
  <div style="background:linear-gradient(135deg,#0c4a6e,#0ea5e9);padding:40px 32px;text-align:center">
    <div style="font-size:52px;margin-bottom:12px">↩️</div>
    <h1 style="margin:0;font-size:26px;font-weight:900;color:#fff">Refund Initiated</h1>
    <p style="margin:8px 0 0;font-size:15px;color:rgba(255,255,255,0.8)">Your refund is being processed</p>
  </div>
  <div style="padding:32px">
    <p style="font-size:16px;margin-top:0">Hi <strong>{{name}}</strong>,</p>
    <p style="color:#94a3b8;line-height:1.6">We have initiated a refund of <strong style="color:#38bdf8">₹{{amount}}</strong> for your <strong>{{planName}}</strong> subscription.</p>

    <div style="background:#1e293b;border:1px solid #334155;border-radius:12px;padding:20px;margin:24px 0">
      <table style="width:100%;border-collapse:collapse">
        <tr><td style="padding:8px 0;color:#64748b;font-size:13px">Plan</td><td style="padding:8px 0;color:#fff;font-weight:700;text-align:right">{{planName}}</td></tr>
        <tr style="border-top:1px solid #334155"><td style="padding:8px 0;color:#64748b;font-size:13px">Refund Amount</td><td style="padding:8px 0;color:#38bdf8;font-weight:900;font-size:18px;text-align:right">₹{{amount}}</td></tr>
        <tr style="border-top:1px solid #334155"><td style="padding:8px 0;color:#64748b;font-size:13px">Expected Timeline</td><td style="padding:8px 0;color:#fff;text-align:right">5–7 Business Days</td></tr>
      </table>
    </div>

    <div style="background:#0c1a2e;border:1px solid #1e3a5f;border-radius:12px;padding:16px;margin-bottom:24px">
      <p style="margin:0;color:#7dd3fc;font-size:14px;line-height:1.6">Please note: Your premium access has been revoked. The refund will be credited to your original payment method via Razorpay.</p>
    </div>

    <p style="color:#64748b;font-size:13px;text-align:center">Questions? <a href="mailto:support@thegeniuss.co.in" style="color:#0ea5e9;text-decoration:none">Contact Support</a></p>
  </div>
  <div style="padding:20px 32px;border-top:1px solid #1e293b;text-align:center;color:#475569;font-size:12px">
    <p style="margin:0">Examify · <a href="mailto:support@thegeniuss.co.in" style="color:#0ea5e9;text-decoration:none">support@thegeniuss.co.in</a></p>
  </div>
</div>`,
            placeholders: ["{{name}}", "{{amount}}", "{{planName}}"]
        },

        // ── Plan Enrolled (existing ones seeded here too for completeness) ──
        {
            key: "plan_enrolled_push",
            name: "Plan Enrolled (Push)",
            type: "push",
            subject: "🎉 You're Premium!",
            body: "Hi {{name}}! You've successfully subscribed to {{planName}}. Access premium content until {{expiryDate}} 🚀",
            placeholders: ["{{name}}", "{{planName}}", "{{expiryDate}}"],
            data: { screen: "Premium", channelId: "high_priority", priority: "high" }
        },
        {
            key: "plan_enrolled_email",
            name: "Plan Enrolled (Email)",
            type: "email",
            subject: "🎉 Welcome to Examify Premium — {{planName}}!",
            body: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden">
  <div style="background:linear-gradient(135deg,#7c3aed,#a855f7);padding:40px 32px;text-align:center">
    <div style="font-size:52px;margin-bottom:12px">🌟</div>
    <h1 style="margin:0;font-size:26px;font-weight:900;color:#fff">Welcome to Premium!</h1>
  </div>
  <div style="padding:32px">
    <p style="font-size:16px;margin-top:0">Hi <strong>{{name}}</strong>,</p>
    <p style="color:#94a3b8;line-height:1.6">You are now a <strong>{{planName}}</strong> member. Enjoy all premium features until <strong style="color:#10b981">{{expiryDate}}</strong>.</p>
    <a href="https://mydream.app" style="display:block;background:linear-gradient(135deg,#7c3aed,#a855f7);color:#fff;text-decoration:none;text-align:center;padding:16px;border-radius:12px;font-weight:900;font-size:15px;margin-top:24px">Start Learning →</a>
  </div>
</div>`,
            placeholders: ["{{name}}", "{{planName}}", "{{expiryDate}}"]
        }
    ];

    for (const t of defaults) {
        await NotificationTemplate.findOneAndUpdate({ key: t.key }, t, { upsert: true });
    }
    console.log("✅ Notification Templates Seeded");
};


// @desc    Track notification click
// @route   POST /api/notifications/track-click/:logId
// @access  Public
export const trackClick = async (req, res) => {
    try {
        const { logId } = req.params;
        const log = await NotificationLog.findByIdAndUpdate(
            logId,
            { clicked: true, clickedAt: new Date() },
            { new: true }
        );

        if (!log) return errorResponse(res, 404, "Notification log not found");

        return successResponse(res, "Click tracked successfully", log);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// @desc    Get notification analytics
// @route   GET /api/notifications/stats
// @access  Private (Admin)
export const getNotificationStats = async (req, res) => {
    try {
        const stats = await NotificationLog.aggregate([
            {
                $group: {
                    _id: { templateKey: "$templateKey", type: "$type" },
                    sent: { $sum: 1 },
                    clicked: { $sum: { $cond: ["$clicked", 1, 0] } }
                }
            },
            {
                $project: {
                    templateKey: { $ifNull: ["$_id.templateKey", "Manual/Direct"] },
                    type: "$_id.type",
                    sent: 1,
                    clicked: 1,
                    ctr: {
                        $multiply: [
                            { $cond: [{ $eq: ["$sent", 0] }, 0, { $divide: ["$clicked", "$sent"] }] },
                            100
                        ]
                    }
                }
            },
            { $sort: { sent: -1 } }
        ]);

        return successResponse(res, "Notification stats retrieved", stats);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};
