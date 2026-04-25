import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { User } from "../models/User.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import { sendNotificationToQueue } from "../utils/messageBroker.js";
import { NotificationTemplate } from "../models/NotificationTemplate.js";

const generateToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE });
const generateOtp = () => Math.floor(100000 + Math.random() * 900000).toString();

const buildUserResponse = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: user.permissions || [],
    avatar: user.avatar,
    phone: user.phone,
    bio: user.bio,
    location: user.location,
    authProvider: user.authProvider,
    settings: user.settings || { notificationsEnabled: true, theme: 'system' },
    isPremium: user.isPremium || false,
    premiumExpiryDate: user.premiumExpiryDate,
    premiumPlanName: user.premiumPlanName,
    createdAt: user.createdAt,
});

/** Helper: send a templated email via the notification queue */
const sendTemplateEmail = async (templateKey, toEmail, vars = {}) => {
    try {
        const template = await NotificationTemplate.findOne({ key: templateKey });
        if (!template || template.type !== "email") return;

        let subject = template.subject || "";
        let body = template.body || "";

        // Interpolate all {{placeholder}} variables
        Object.keys(vars).forEach(k => {
            subject = subject.replace(new RegExp(`{{${k}}}`, "g"), vars[k] ?? "");
            body = body.replace(new RegExp(`{{${k}}}`, "g"), vars[k] ?? "");
        });

        await sendNotificationToQueue("email", { to: toEmail, subject, html: body });
    } catch (err) {
        console.error(`[Auth Email] Error sending '${templateKey}':`, err.message);
    }
};

// ── Register ──────────────────────────────────────────────────────────────────
export const register = async (req, res, next) => {
    try {
        const { name, email, password, role } = req.body;

        const userExists = await User.findOne({ email });
        if (userExists) return errorResponse(res, 400, "User already exists");

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const user = await User.create({ name, email, password: hashedPassword, role: role || "USER", isVerified: false });
        
        const otpCode = generateOtp();
        user.otpCode = otpCode;
        user.otpExpiresAt = new Date(Date.now() + 10 * 60000); // 10 mins expiration
        await user.save();

        // Send OTP
        sendTemplateEmail("otp_2fa_email", email, { name, email, otpCode });

        return successResponse(res, "OTP sent to email", { requiresOtp: true, email: user.email, flowType: "register" });
    } catch (error) { next(error); }
};

// ── Login ─────────────────────────────────────────────────────────────────────
export const login = async (req, res, next) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });
        if (!user) return errorResponse(res, 401, "Invalid credentials");

        // Block Google-only accounts from password login
        if (user.authProvider === "google" && !user.password) {
            return errorResponse(res, 400, "This account uses Google Sign-In. Please sign in with Google.");
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return errorResponse(res, 401, "Invalid credentials");

        const otpCode = generateOtp();
        user.otpCode = otpCode;
        user.otpExpiresAt = new Date(Date.now() + 10 * 60000); // 10 mins
        await user.save();

        // Send OTP
        sendTemplateEmail("otp_2fa_email", email, { name: user.name, email, otpCode });

        return successResponse(res, "OTP sent to email", { requiresOtp: true, email: user.email, flowType: "login" });
    } catch (error) { next(error); }
};

// ── Google Sign-In ────────────────────────────────────────────────────────────
export const googleLogin = async (req, res, next) => {
    try {
        const { idToken } = req.body;
        if (!idToken) return errorResponse(res, 400, "idToken is required");

        // Verify Google ID token by calling Google's tokeninfo endpoint
        const googleRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${idToken}`);
        if (!googleRes.ok) return errorResponse(res, 401, "Invalid Google token");

        const payload = await googleRes.json();
        if (payload.error) return errorResponse(res, 401, payload.error_description || "Google token error");

        const { sub: googleId, email, name, picture } = payload;
        if (!email) return errorResponse(res, 400, "Google account has no email");

        // Find or create user
        let user = await User.findOne({ $or: [{ googleId }, { email }] });
        let isNewUser = false;


        if (!user) {
            isNewUser = true;
            user = await User.create({
                name: name || email.split("@")[0],
                email,
                googleId,
                avatar: picture || null,
                authProvider: "google",
                role: "USER",
                isVerified: true
            });
            // Welcome email for new Google users
            sendTemplateEmail("welcome_email", email, { name: user.name, email });
        } else if (!user.googleId) {
            // Link Google to existing email account
            user.googleId = googleId;
            user.authProvider = "google";
            user.isVerified = true;
            if (!user.avatar && picture) user.avatar = picture;
            await user.save();
        }

        user.isVerified = true; // Ensure explicitly true
        user.lastActiveAt = new Date();
        await user.save();
        const loginTime = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
        sendTemplateEmail("login_alert_email", user.email, { name: user.name, email: user.email, loginTime });

        const token = generateToken(user._id);
        return successResponse(res, isNewUser ? "Account created with Google" : "Google login successful", {
            user: buildUserResponse(user), token
        });
    } catch (error) { next(error); }
};

// ── Get Me ────────────────────────────────────────────────────────────────────
export const getMe = async (req, res, next) => {
    try {
        const user = await User.findById(req.user._id).select("-password");
        if (!user) return errorResponse(res, 404, "User not found");
        return successResponse(res, "User validated", buildUserResponse(user));
    } catch (error) { next(error); }
};

// ── Update Profile ────────────────────────────────────────────────────────────
export const updateProfile = async (req, res, next) => {
    try {
        const { name, phone, bio, location, settings } = req.body;
        const user = await User.findById(req.user._id);
        if (!user) return errorResponse(res, 404, "User not found");

        if (name) user.name = name;
        if (phone !== undefined) user.phone = phone;
        if (bio !== undefined) user.bio = bio;
        if (location !== undefined) user.location = location;
        
        if (settings) {
            user.settings = { ...user.settings, ...settings };
        }

        await user.save();
        return successResponse(res, "Profile updated successfully", buildUserResponse(user));
    } catch (error) { next(error); }
};

// ── Update Avatar (base64 or URL) ─────────────────────────────────────────────
export const updateAvatar = async (req, res, next) => {
    try {
        const { avatar } = req.body; // Accepts a URL (from Cloudinary) or base64 string
        if (!avatar) return errorResponse(res, 400, "avatar is required");

        const user = await User.findByIdAndUpdate(
            req.user._id,
            { avatar },
            { new: true }
        );
        if (!user) return errorResponse(res, 404, "User not found");
        return successResponse(res, "Avatar updated", { avatar: user.avatar });
    } catch (error) { next(error); }
};

// ── Update FCM Token ──────────────────────────────────────────────────────────
export const updateFcmToken = async (req, res, next) => {
    try {
        const { fcmToken } = req.body;
        if (!fcmToken) return errorResponse(res, 400, "fcmToken is required");
        const user = await User.findById(req.user._id);
        if (!user) return errorResponse(res, 404, "User not found");
        
        user.fcmToken = fcmToken;
        // Reset token failure tracking when new token is provided
        user.tokenFailureCount = 0;
        user.lastTokenFailureAt = null;
        user.isTokenBlacklisted = false;
        
        await user.save();
        return successResponse(res, "FCM Token updated successfully");
    } catch (error) { next(error); }
};

// ── Verify OTP ────────────────────────────────────────────────────────────────
export const verifyOtp = async (req, res, next) => {
    try {
        const { email, otpCode } = req.body;
        if (!email || !otpCode) return errorResponse(res, 400, "Email and OTP are required");

        const user = await User.findOne({ email });
        if (!user) return errorResponse(res, 404, "User not found");

        if (user.otpCode !== otpCode) return errorResponse(res, 400, "Invalid OTP");
        if (user.otpExpiresAt < Date.now()) return errorResponse(res, 400, "OTP has expired");

        // Success - clear OTP and verify
        user.otpCode = null;
        user.otpExpiresAt = null;
        user.isVerified = true;
        user.lastActiveAt = new Date();
        await user.save();

        const token = generateToken(user._id);
        const loginTime = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
        sendTemplateEmail("login_alert_email", email, { name: user.name, email, loginTime });

        return successResponse(res, "OTP verified successfully", { user: buildUserResponse(user), token });
    } catch (error) { next(error); }
};

// ── Forgot Password ───────────────────────────────────────────────────────────
export const forgotPassword = async (req, res, next) => {
    try {
        const { email } = req.body;
        const user = await User.findOne({ email });
        if (!user) return errorResponse(res, 404, "User not found");

        const otpCode = generateOtp();
        user.otpCode = otpCode;
        user.otpExpiresAt = new Date(Date.now() + 10 * 60000); // 10 mins
        await user.save();

        sendTemplateEmail("otp_reset_password_email", email, { name: user.name, email, otpCode });

        return successResponse(res, "Password reset OTP sent to email", { requiresOtp: true, email: user.email, flowType: "reset" });
    } catch (error) { next(error); }
};

// ── Reset Password ────────────────────────────────────────────────────────────
export const resetPassword = async (req, res, next) => {
    try {
        const { email, otpCode, newPassword } = req.body;
        if (!email || !otpCode || !newPassword) return errorResponse(res, 400, "Email, OTP, and new password are required");

        const user = await User.findOne({ email });
        if (!user) return errorResponse(res, 404, "User not found");

        if (user.otpCode !== otpCode) return errorResponse(res, 400, "Invalid OTP");
        if (user.otpExpiresAt < Date.now()) return errorResponse(res, 400, "OTP has expired");

        // Hash new password
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        
        user.otpCode = null;
        user.otpExpiresAt = null;
        await user.save();

        return successResponse(res, "Password has been reset successfully");
    } catch (error) { next(error); }
};

// ── Change Password (Authenticated) ───────────────────────────────────────────
export const changePassword = async (req, res, next) => {
    try {
        const { oldPassword, newPassword } = req.body;
        if (!oldPassword || !newPassword) return errorResponse(res, 400, "Old and new passwords are required");

        const user = await User.findById(req.user._id);
        if (!user) return errorResponse(res, 404, "User not found");

        // Check old password
        const isMatch = await bcrypt.compare(oldPassword, user.password);
        if (!isMatch) return errorResponse(res, 400, "Incorrect old password");

        // Hash new password
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        
        await user.save();

        return successResponse(res, "Password updated successfully");
    } catch (error) { next(error); }
};

