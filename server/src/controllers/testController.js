import { Test } from "../models/Test.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import { sendNotificationToQueue } from "../utils/messageBroker.js";
import { NotificationTemplate } from "../models/NotificationTemplate.js";
import { NotificationLog } from "../models/NotificationLog.js";
import getPagination from "../utils/pagination.js";
import { User } from "../models/User.js"; // Added import for User model

export const createTest = async (req, res, next) => {
    try {
        const test = await Test.create(req.body);

        // BROADCAST NOTIFICATION
        // BROADCAST NOTIFICATION (Massive Scale 1M+)
        try {
            const template = await NotificationTemplate.findOne({ key: "new_test_alert" });
            const messageTitle = "New Test Available";
            const messageBody = template ? template.body.replace("{{testTitle}}", test.title) : `🚀 ${test.title} is now available!`;
            
            const cursor = User.find({ fcmToken: { $exists: true, $ne: "" } }).cursor();
            let batchTokens = [];
            let batchLogs = [];

            for (let user = await cursor.next(); user != null; user = await cursor.next()) {
                batchTokens.push(user.fcmToken);
                batchLogs.push({
                    userId: user._id,
                    type: "push",
                    title: messageTitle,
                    body: messageBody,
                    imageUrl: template?.image,
                    templateKey: "new_test_alert",
                    status: "sent"
                });

                if (batchTokens.length === 500) {
                    await NotificationLog.insertMany(batchLogs);
                    await sendNotificationToQueue("push_batch", {
                        tokens: batchTokens,
                        title: messageTitle,
                        body: messageBody,
                        imageUrl: template?.image,
                        data: { 
                            screen: "TestDetail", 
                            testId: test._id.toString(),
                            channelId: "high_priority",
                            priority: "high"
                        }
                    });
                    batchTokens = [];
                    batchLogs = [];
                }
            }

            if (batchTokens.length > 0) {
                await NotificationLog.insertMany(batchLogs);
                await sendNotificationToQueue("push_batch", {
                    tokens: batchTokens,
                    title: messageTitle,
                    body: messageBody,
                    imageUrl: template?.image,
                    data: { 
                        screen: "TestDetail", 
                        testId: test._id.toString(),
                        channelId: "high_priority",
                        priority: "high"
                    }
                });
            }
        } catch (notifErr) {
            console.error("Failed to broadcast new test notification:", notifErr);
        }

        return successResponse(res, "Test created successfully", test);
    } catch (error) {
        next(error);
    }
};

export const getTests = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = {};
        if (req.query.testSeries) filter.testSeries = req.query.testSeries;
        if (req.query.testCategory) filter.testCategory = req.query.testCategory;
        if (req.query.subject) filter.subject = req.query.subject;
        if (req.query.difficulty) filter.difficulty = req.query.difficulty;
        if (req.query.isFree !== undefined) filter.isFree = req.query.isFree === 'true';

        // Parallel query + count for speed
        const [tests, total] = await Promise.all([
            Test.find(filter, {
                title: 1, description: 1, duration: 1, totalQuestions: 1,
                difficulty: 1, isFree: 1, testSeries: 1, testCategory: 1, createdAt: 1,
            })
                .populate('testCategory', 'name type')
                .skip(skip)
                .limit(limit)
                .sort({ createdAt: 1 })
                .lean(),
            Test.countDocuments(filter),
        ]);

        return successResponse(res, 'Tests fetched successfully', tests, {
            total, page, limit,
            totalPages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
        });
    } catch (error) {
        next(error);
    }
};

export const updateTest = async (req, res, next) => {
    try {
        const test = await Test.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true,
        });
        if (!test) {
            return errorResponse(res, 404, "Test not found");
        }
        return successResponse(res, "Test updated successfully", test);
    } catch (error) {
        next(error);
    }
};

export const deleteTest = async (req, res, next) => {
    try {
        const test = await Test.findByIdAndDelete(req.params.id);
        if (!test) {
            return errorResponse(res, 404, "Test not found");
        }
        return successResponse(res, "Test deleted successfully");
    } catch (error) {
        next(error);
    }
};
