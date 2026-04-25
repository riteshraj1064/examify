import admin from "firebase-admin";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { handleInvalidToken } from "./tokenService.js";

dotenv.config();

let initialized = false;

try {
    const serviceAccountPath = path.resolve("genius-23a2e-firebase-adminsdk-fbsvc-5dc1965218.json");

    if (fs.existsSync(serviceAccountPath)) {
        const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
        });
        initialized = true;
        console.log("Firebase Admin Initialized using JSON file.");
    } else if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY) {
        admin.initializeApp({
            credential: admin.credential.cert({
                projectId: process.env.FIREBASE_PROJECT_ID,
                clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n').replace(/"/g, '').trim(),
            }),
        });
        initialized = true;
        console.log("Firebase Admin Initialized using environment variables.");
    } else {
        console.warn("Firebase Admin NOT initialized. Please ensure the JSON file or environment variables are present.");
    }
} catch (error) {
    console.error("Firebase Admin initialization error:", error);
}

export const sendPushNotification = async ({ token, topic, title, body, imageUrl, data = {} }) => {
    try {
        if (!initialized) {
            console.warn("FCM Push strictly not sent: FCM not configured.");
            return false;
        }

        const channelId = data.channelId || "default";
        const priority = data.priority === "high" ? "high" : "normal";

        const message = {
            notification: {
                title,
                body,
                ...(imageUrl && { image: imageUrl })
            },
            data: {
                ...data,
                click_action: "FLUTTER_NOTIFICATION_CLICK",
            },
            android: {
                priority: priority,
                notification: {
                    channelId: channelId,
                    ...(imageUrl && { image: imageUrl }),
                    sound: "default",
                }
            },
            apns: {
                payload: {
                    aps: {
                        badge: 1,
                        sound: "default",
                        ...(imageUrl && { "mutable-content": 1 })
                    }
                },
                fcm_options: {
                    ...(imageUrl && { image: imageUrl })
                }
            }
        };

        if (topic) {
            message.topic = topic;
        } else if (token) {
            message.token = token;
        } else {
            console.warn("FCM Push strictly not sent: Neither token nor topic provided.");
            return false;
        }

        const response = await admin.messaging().send(message);
        console.log(`Push notification sent to ${topic || token} [Channel: ${channelId}, Priority: ${priority}]:`, response);
        return true;
    } catch (error) {
        console.error("FCM Error:", error.code, error.message);
        
        // Check if error is due to invalid token
        const invalidTokenErrors = [
            "messaging/invalid-registration-token",
            "messaging/registration-token-not-registered",
            "messaging/mismatched-credential",
            "messaging/invalid-APNs-topic",
            "messaging/third-party-auth-error"
        ];

        if (token && invalidTokenErrors.includes(error.code)) {
            console.warn(`🔔 Invalid token detected: ${error.code}`);
            const result = await handleInvalidToken(token);
            return {
                success: false,
                error: error.message,
                tokenRemovalResult: result
            };
        }

        return { success: false, error: error.message };
    }
};

/**
 * Send Push Notifications to a batch of tokens
 * Removes invalid tokens and tracks failures
 * @param {Array} tokens - List of FCM registration tokens
 * @param {Object} payload - { title, body, imageUrl, data }
 */
export const sendPushBatch = async (tokens, { title, body, imageUrl, data = {} }) => {
    try {
        if (!tokens || tokens.length === 0) return { success: true };

        const channelId = data.channelId || "default";
        const priority = data.priority === "high" ? "high" : "normal";

        const message = {
            notification: {
                title,
                body,
                ...(imageUrl && { image: imageUrl }), 
            },
            data: {
                ...data,
                click_action: "FLUTTER_NOTIFICATION_CLICK"
            },
            tokens: tokens,
            android: {
                priority: priority,
                notification: {
                    channelId: channelId,
                    ...(imageUrl && { image: imageUrl }),
                    sound: "default",
                }
            },
            apns: {
                payload: {
                    aps: {
                        badge: 1,
                        sound: "default",
                        ...(imageUrl && { "mutable-content": 1 })
                    }
                },
                fcm_options: {
                    ...(imageUrl && { image: imageUrl })
                }
            }
        };

        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`Successfully sent ${response.successCount} notifications; ${response.failureCount} failed.`);
        
        // Process failures and remove invalid tokens
        const invalidTokensList = [];
        const failureDetails = [];

        if (response.failureCount > 0 && response.responses) {
            for (let i = 0; i < response.responses.length; i++) {
                const result = response.responses[i];
                
                if (!result.success) {
                    const token = tokens[i];
                    const errorCode = result.error?.code;
                    const errorMessage = result.error?.message;

                    failureDetails.push({
                        token: token.substring(0, 20) + "...",
                        error: errorCode,
                        message: errorMessage
                    });

                    // Check if error is due to invalid token
                    const invalidTokenErrors = [
                        "messaging/invalid-registration-token",
                        "messaging/registration-token-not-registered",
                        "messaging/mismatched-credential",
                        "messaging/invalid-APNs-topic",
                        "messaging/third-party-auth-error"
                    ];

                    if (invalidTokenErrors.includes(errorCode)) {
                        invalidTokensList.push(token);
                    }
                }
            }

            // Handle invalid tokens
            if (invalidTokensList.length > 0) {
                console.warn(`🔔 Removing ${invalidTokensList.length} invalid tokens from database...`);
                
                const removalResults = [];
                for (const token of invalidTokensList) {
                    const result = await handleInvalidToken(token);
                    removalResults.push(result);
                }

                return {
                    success: true,
                    successCount: response.successCount,
                    failureCount: response.failureCount,
                    invalidTokensRemoved: invalidTokensList.length,
                    removalResults,
                    failureDetails
                };
            }
        }
        
        return { 
            success: true, 
            successCount: response.successCount, 
            failureCount: response.failureCount,
            invalidTokensRemoved: 0
        };
    } catch (error) {
        console.error("FCM Batch Error:", error);
        return { success: false, error: error.message };
    }
};
