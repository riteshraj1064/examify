import { DailyTest } from "../models/DailyTest.js";
import { NotificationTemplate } from "../models/NotificationTemplate.js";
import { NotificationLog } from "../models/NotificationLog.js";
import { User } from "../models/User.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import { sendNotificationToQueue } from "../utils/messageBroker.js";
import getPagination from "../utils/pagination.js";

/**
 * Create a new Daily Test for a TestSeries
 * POST /api/daily-test/admin/series/:seriesId
 */
export const createDailyTest = async (req, res, next) => {
    try {
        const { seriesId } = req.params;
        const { date, title, description, duration, totalQuestions, difficulty, isNegativeMarking, negativeMarking, questions } = req.body;

        // Validate that date is provided
        if (!date) {
            return errorResponse(res, 400, "Date is required");
        }

        // Convert date to Date object for consistent comparison
        const dateObj = new Date(date);
        if (isNaN(dateObj.getTime())) {
            return errorResponse(res, 400, "Invalid date format");
        }

        // Check if date already has a test for this series
        const existingTest = await DailyTest.findOne({ testSeries: seriesId, date: dateObj });
        if (existingTest) {
            return errorResponse(res, 400, "A daily test already exists for this series on this date");
        }

        const dailyTest = await DailyTest.create({
            testSeries: seriesId,
            date: dateObj,
            title,
            description,
            duration,
            totalQuestions,
            difficulty,
            isNegativeMarking,
            negativeMarking,
            questions
        });

        // NOTIFY ALL USERS (Massive Scale 1M+)
        try {
            const template = await NotificationTemplate.findOne({ key: "daily_test_alert" });
            const messageTitle = "New Daily Test!";
            const messageBody = template ? template.body.replace("{{testTitle}}", title) : `Today's Daily Practice: ${title} is now live! 📚`;
            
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
                    templateKey: "daily_test_alert",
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
                            ...(template?.data || {}), 
                            screen: "DailyTests", 
                            seriesId: seriesId.toString(),
                            channelId: "daily_practice"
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
                        ...(template?.data || {}), 
                        screen: "DailyTests", 
                        seriesId: seriesId.toString(),
                        channelId: "daily_practice"
                    }
                });
            }
        } catch (notifErr) {
            console.error("Failed to broadcast daily test notification:", notifErr);
        }

        return successResponse(res, "Daily test created successfully", dailyTest);
    } catch (error) {
        next(error);
    }
};

/**
 * Get all Daily Tests for a TestSeries with pagination
 * GET /api/daily-test/admin/series/:seriesId
 */
export const getDailyTestsBySeriesId = async (req, res, next) => {
    try {
        const { seriesId } = req.params;
        const { skip, limit, page } = getPagination(req.query);
        const filter = { testSeries: seriesId };

        if (req.query.isActive !== undefined) {
            filter.isActive = req.query.isActive === 'true';
        }

        // Parallel query + count for speed
        const [dailyTests, total] = await Promise.all([
            DailyTest.find(filter, {
                title: 1,
                description: 1,
                date: 1,
                duration: 1,
                totalQuestions: 1,
                difficulty: 1,
                isActive: 1,
                attempts: 1,
                createdAt: 1,
            })
                .skip(skip)
                .limit(limit)
                .sort({ date: -1 })
                .lean(),
            DailyTest.countDocuments(filter),
        ]);

        console.log(dailyTests)

        return successResponse(res, 'Daily tests fetched successfully', dailyTests, {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get a specific Daily Test by ID
 * GET /api/daily-test/admin/series/:seriesId/:id
 */
export const getDailyTestById = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        const dailyTest = await DailyTest.findOne({ _id: id, testSeries: seriesId }).populate('questions');

        if (!dailyTest) {
            return errorResponse(res, 404, 'Daily test not found');
        }

        return successResponse(res, 'Daily test fetched successfully', dailyTest);
    } catch (error) {
        next(error);
    }
};

/**
 * Update a Daily Test
 * PUT /api/daily-test/admin/series/:seriesId/:id
 */
export const updateDailyTest = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        const { date, title, description, duration, totalQuestions, difficulty, isNegativeMarking, negativeMarking, questions, isActive } = req.body;

        // If changing date, check if new date is available for this series
        if (date) {
            const existingTest = await DailyTest.findOne({ testSeries: seriesId, date: new Date(date), _id: { $ne: id } });
            if (existingTest) {
                return errorResponse(res, 400, "A daily test already exists for this series on this date");
            }
        }

        const dailyTest = await DailyTest.findOneAndUpdate(
            { _id: id, testSeries: seriesId },
            {
                ...(date && { date: new Date(date) }),
                ...(title && { title }),
                ...(description !== undefined && { description }),
                ...(duration && { duration }),
                ...(totalQuestions && { totalQuestions }),
                ...(difficulty && { difficulty }),
                ...(isNegativeMarking !== undefined && { isNegativeMarking }),
                ...(negativeMarking !== undefined && { negativeMarking }),
                ...(questions && { questions }),
                ...(isActive !== undefined && { isActive })
            },
            { new: true, runValidators: true }
        );

        if (!dailyTest) {
            return errorResponse(res, 404, 'Daily test not found');
        }

        return successResponse(res, 'Daily test updated successfully', dailyTest);
    } catch (error) {
        next(error);
    }
};

/**
 * Delete a Daily Test
 * DELETE /api/daily-test/admin/series/:seriesId/:id
 */
export const deleteDailyTest = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        const dailyTest = await DailyTest.findOneAndDelete({ _id: id, testSeries: seriesId });

        if (!dailyTest) {
            return errorResponse(res, 404, 'Daily test not found');
        }

        return successResponse(res, 'Daily test deleted successfully');
    } catch (error) {
        next(error);
    }
};

/**
 * Toggle Daily Test Active Status
 * PATCH /api/daily-test/admin/series/:seriesId/:id/toggle
 */
export const toggleDailyTestStatus = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        const dailyTest = await DailyTest.findOne({ _id: id, testSeries: seriesId });

        if (!dailyTest) {
            return errorResponse(res, 404, 'Daily test not found');
        }

        dailyTest.isActive = !dailyTest.isActive;
        await dailyTest.save();

        return successResponse(res, 'Daily test status updated successfully', dailyTest);
    } catch (error) {
        next(error);
    }
};
