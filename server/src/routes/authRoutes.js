import express from "express";
import { register, login, getMe, updateFcmToken, googleLogin, updateProfile, updateAvatar, verifyOtp, forgotPassword, resetPassword, changePassword } from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/google", googleLogin);
router.post("/verify-otp", verifyOtp);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);

router.get("/me", protect, getMe);
router.put("/profile", protect, updateProfile);
router.put("/profile/avatar", protect, updateAvatar);
router.post("/fcm-token", protect, updateFcmToken);
router.put("/change-password", protect, changePassword);

export default router;
