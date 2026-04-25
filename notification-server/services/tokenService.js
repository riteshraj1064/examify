import { User } from "../models/User.js";

const MAX_FAILURE_ATTEMPTS = 3; // Remove token after 3 failed attempts
const FAILURE_RESET_HOURS = 24; // Reset failure count after 24 hours

/**
 * Handle invalid/failed push notification token
 * Removes token if failures exceed limit
 * @param {String} token - FCM token that failed
 * @param {String} error - Error message from FCM
 * @returns {Promise<Object>} Result of token handling
 */
export const handleInvalidToken = async (token) => {
    try {
        if (!token) return { success: false, error: "No token provided" };

        const user = await User.findOne({ fcmToken: token });

        if (!user) {
            console.warn(`Token not found in database: ${token}`);
            return { success: false, error: "Token not found in database" };
        }

        // Check if failure count should be reset (24 hours passed)
        const lastFailureTime = user.lastTokenFailureAt ? new Date(user.lastTokenFailureAt) : null;
        const now = new Date();
        const hoursSinceLastFailure = lastFailureTime 
            ? (now - lastFailureTime) / (1000 * 60 * 60) 
            : null;

        let failureCount = user.tokenFailureCount || 0;

        // Reset counter if 24 hours have passed
        if (hoursSinceLastFailure !== null && hoursSinceLastFailure > FAILURE_RESET_HOURS) {
            failureCount = 1;
        } else {
            failureCount += 1;
        }

        // If failures exceed limit, remove token and blacklist
        if (failureCount >= MAX_FAILURE_ATTEMPTS) {
            await User.updateOne(
                { _id: user._id },
                {
                    $set: {
                        fcmToken: null,
                        isTokenBlacklisted: true,
                        tokenFailureCount: failureCount,
                        lastTokenFailureAt: now
                    }
                }
            );

            console.warn(
                `🚫 Token REMOVED for user ${user.email} after ${failureCount} failures. ` +
                `Token: ${token.substring(0, 20)}...`
            );

            return {
                success: true,
                removed: true,
                reason: `Max failures (${MAX_FAILURE_ATTEMPTS}) exceeded`,
                userId: user._id,
                email: user.email,
                failureCount
            };
        } else {
            // Just increment counter, don't remove yet
            await User.updateOne(
                { _id: user._id },
                {
                    $set: {
                        tokenFailureCount: failureCount,
                        lastTokenFailureAt: now
                    }
                }
            );

            console.warn(
                `⚠️ Token failure recorded for user ${user.email}. ` +
                `Failures: ${failureCount}/${MAX_FAILURE_ATTEMPTS}`
            );

            return {
                success: true,
                removed: false,
                failureCount,
                maxAttempts: MAX_FAILURE_ATTEMPTS,
                userId: user._id,
                email: user.email
            };
        }
    } catch (error) {
        console.error("Error handling invalid token:", error);
        return { success: false, error: error.message };
    }
};

/**
 * Reset token failure count for a user (when they provide new token)
 * @param {String} userId - User ID
 * @returns {Promise<Object>} Result
 */
export const resetTokenFailures = async (userId) => {
    try {
        await User.updateOne(
            { _id: userId },
            {
                $set: {
                    tokenFailureCount: 0,
                    lastTokenFailureAt: null,
                    isTokenBlacklisted: false
                }
            }
        );

        console.log(`✅ Token failure count reset for user: ${userId}`);
        return { success: true };
    } catch (error) {
        console.error("Error resetting token failures:", error);
        return { success: false, error: error.message };
    }
};

/**
 * Get token failure statistics
 * @returns {Promise<Object>} Stats about token failures
 */
export const getTokenFailureStats = async () => {
    try {
        const stats = await User.aggregate([
            {
                $match: { fcmToken: { $ne: null } }
            },
            {
                $group: {
                    _id: null,
                    totalUsersWithTokens: { $sum: 1 },
                    totalFailures: { $sum: "$tokenFailureCount" },
                    blacklistedTokens: {
                        $sum: { $cond: ["$isTokenBlacklisted", 1, 0] }
                    },
                    usersWithFailures: {
                        $sum: { $cond: [{ $gt: ["$tokenFailureCount", 0] }, 1, 0] }
                    }
                }
            }
        ]);

        return stats.length > 0 ? stats[0] : {
            totalUsersWithTokens: 0,
            totalFailures: 0,
            blacklistedTokens: 0,
            usersWithFailures: 0
        };
    } catch (error) {
        console.error("Error getting token stats:", error);
        return null;
    }
};
