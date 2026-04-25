import { LiveTest } from "../models/LiveTest.js";
import { LiveTestAttempt } from "../models/LiveTestAttempt.js";
import { ScheduledNotification } from "../models/ScheduledNotification.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";

/**
 * Create a new Live Test for a TestSeries
 * POST /api/live-test/admin/series/:seriesId
 */
export const createLiveTest = async (req, res, next) => {
    try {
        const { seriesId } = req.params;
        const {
            title,
            description,
            scheduledStart,
            scheduledEnd,
            duration,
            totalQuestions,
            difficulty,
            isNegativeMarking,
            negativeMarking,
            questions,
            maxParticipants,
            showLeaderboard
        } = req.body;

        // Validate scheduled times
        const startTime = new Date(scheduledStart);
        const endTime = new Date(scheduledEnd);

        if (endTime <= startTime) {
            return errorResponse(res, 400, "End time must be after start time");
        }

        const liveTest = await LiveTest.create({
            testSeries: seriesId,
            title,
            description,
            scheduledStart: startTime,
            scheduledEnd: endTime,
            duration,
            totalQuestions,
            difficulty,
            isNegativeMarking,
            negativeMarking,
            questions,
            maxParticipants,
            showLeaderboard
        });

        // ─── Auto-schedule countdown notifications ─────────────────────────
        const countdowns = [
            {
                offset: 24 * 60 * 60 * 1000,
                title: '⏰ Live Test Tomorrow!',
                body: `"${title}" goes live in 24 hours. Get ready!`,
                triggerKey: 'live_test_24h'
            },
            {
                offset: 60 * 60 * 1000,
                title: '🔔 Live Test in 1 Hour!',
                body: `"${title}" is starting soon. Warm up now!`,
                triggerKey: 'live_test_1h'
            },
            {
                offset: 0,
                title: '🔴 LIVE NOW — Join the Test!',
                body: `"${title}" has started! Join now before time runs out.`,
                triggerKey: 'live_test_now'
            }
        ];

        const scheduledDocs = countdowns
            .filter(c => {
                const fireAt = new Date(startTime.getTime() - c.offset);
                return fireAt > new Date(); // Only schedule future notifications
            })
            .map(c => ({
                title: c.title,
                body: c.body,
                channelId: 'high_priority',
                priority: 'high',
                data: { screen: 'LiveTest', testId: liveTest._id.toString(), triggerKey: c.triggerKey },
                targetType: 'all',
                scheduleType: 'once',
                scheduledAt: new Date(startTime.getTime() - c.offset),
                status: 'pending',
                isEnabled: true
            }));

        if (scheduledDocs.length > 0) {
            await ScheduledNotification.insertMany(scheduledDocs);
        }
        // ────────────────────────────────────────────────────────────────────

        return successResponse(res, "Live test created successfully", liveTest);
    } catch (error) {
        next(error);
    }
};

/**
 * Get all Live Tests for a TestSeries with pagination
 * GET /api/live-test/admin/series/:seriesId
 */
export const getLiveTestsBySeriesId = async (req, res, next) => {
    try {
        const { seriesId } = req.params;
        const { skip, limit, page } = getPagination(req.query);
        const filter = { testSeries: seriesId };

        if (req.query.isVisible !== undefined) {
            filter.isVisible = req.query.isVisible === 'true';
        }

        // Parallel query + count for speed
        const [liveTests, total] = await Promise.all([
            LiveTest.find(filter, {
                title: 1,
                description: 1,
                scheduledStart: 1,
                scheduledEnd: 1,
                duration: 1,
                totalQuestions: 1,
                difficulty: 1,
                isVisible: 1,
                currentParticipants: 1,
                totalAttempts: 1,
                maxParticipants: 1,
                showLeaderboard: 1,
                createdAt: 1,
            })
                .skip(skip)
                .limit(limit)
                .sort({ scheduledStart: -1 })
                .lean(),
            LiveTest.countDocuments(filter),
        ]);

        return successResponse(res, 'Live tests fetched successfully', liveTests, {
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
 * Get a specific Live Test by ID
 * GET /api/live-test/admin/series/:seriesId/:id
 */
export const getLiveTestById = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        const liveTest = await LiveTest.findOne({ _id: id, testSeries: seriesId }).populate('questions');

        if (!liveTest) {
            return errorResponse(res, 404, 'Live test not found');
        }

        return successResponse(res, 'Live test fetched successfully', liveTest);
    } catch (error) {
        next(error);
    }
};

/**
 * Update a Live Test
 * PUT /api/live-test/admin/series/:seriesId/:id
 */
export const updateLiveTest = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        const {
            title,
            description,
            scheduledStart,
            scheduledEnd,
            duration,
            totalQuestions,
            difficulty,
            isNegativeMarking,
            negativeMarking,
            questions,
            maxParticipants,
            showLeaderboard,
            isVisible
        } = req.body;

        // Validate scheduled times if being updated
        if (scheduledStart || scheduledEnd) {
            const liveTest = await LiveTest.findOne({ _id: id, testSeries: seriesId });
            const startTime = new Date(scheduledStart || liveTest.scheduledStart);
            const endTime = new Date(scheduledEnd || liveTest.scheduledEnd);

            if (endTime <= startTime) {
                return errorResponse(res, 400, "End time must be after start time");
            }
        }

        const liveTest = await LiveTest.findOneAndUpdate(
            { _id: id, testSeries: seriesId },
            {
                ...(title && { title }),
                ...(description !== undefined && { description }),
                ...(scheduledStart && { scheduledStart: new Date(scheduledStart) }),
                ...(scheduledEnd && { scheduledEnd: new Date(scheduledEnd) }),
                ...(duration && { duration }),
                ...(totalQuestions && { totalQuestions }),
                ...(difficulty && { difficulty }),
                ...(isNegativeMarking !== undefined && { isNegativeMarking }),
                ...(negativeMarking !== undefined && { negativeMarking }),
                ...(questions && { questions }),
                ...(maxParticipants !== undefined && { maxParticipants }),
                ...(showLeaderboard !== undefined && { showLeaderboard }),
                ...(isVisible !== undefined && { isVisible })
            },
            { new: true, runValidators: true }
        );

        if (!liveTest) {
            return errorResponse(res, 404, 'Live test not found');
        }

        return successResponse(res, 'Live test updated successfully', liveTest);
    } catch (error) {
        next(error);
    }
};

/**
 * Delete a Live Test
 * DELETE /api/live-test/admin/series/:seriesId/:id
 */
export const deleteLiveTest = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        
        // Check if there are active attempts
        const activeAttempts = await LiveTestAttempt.countDocuments({
            liveTest: id,
            status: "IN_PROGRESS"
        });

        if (activeAttempts > 0) {
            return errorResponse(res, 400, "Cannot delete live test with active attempts. Wait for test to complete.");
        }

        const liveTest = await LiveTest.findOneAndDelete({ _id: id, testSeries: seriesId });

        if (!liveTest) {
            return errorResponse(res, 404, 'Live test not found');
        }

        return successResponse(res, 'Live test deleted successfully');
    } catch (error) {
        next(error);
    }
};

/**
 * Toggle Live Test Visibility
 * PATCH /api/live-test/admin/series/:seriesId/:id/toggle-visibility
 */
export const toggleLiveTestVisibility = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        const liveTest = await LiveTest.findOne({ _id: id, testSeries: seriesId });

        if (!liveTest) {
            return errorResponse(res, 404, 'Live test not found');
        }

        liveTest.isVisible = !liveTest.isVisible;
        await liveTest.save();

        return successResponse(res, 'Live test visibility updated successfully', liveTest);
    } catch (error) {
        next(error);
    }
};

/**
 * Get Live Test Statistics
 * GET /api/live-test/admin/series/:seriesId/:id/stats
 */
export const getLiveTestStats = async (req, res, next) => {
    try {
        const { seriesId, id } = req.params;
        const liveTest = await LiveTest.findOne({ _id: id, testSeries: seriesId });

        if (!liveTest) {
            return errorResponse(res, 404, 'Live test not found');
        }

        const attempts = await LiveTestAttempt.find({ liveTest: id });

        const completedAttempts = attempts.filter(a => a.status === "COMPLETED");
        const inProgressAttempts = attempts.filter(a => a.status === "IN_PROGRESS");

        let avgScore = 0;
        let avgAccuracy = 0;

        if (completedAttempts.length > 0) {
            const totalScore = completedAttempts.reduce((sum, a) => sum + a.score, 0);
            avgScore = totalScore / completedAttempts.length;
            const totalAccuracy = completedAttempts.reduce((sum, a) => sum + a.accuracy, 0);
            avgAccuracy = totalAccuracy / completedAttempts.length;
        }

        return successResponse(res, 'Live test statistics fetched', {
            totalAttempts: attempts.length,
            completedAttempts: completedAttempts.length,
            inProgressAttempts: inProgressAttempts.length,
            avgScore: parseFloat(avgScore.toFixed(2)),
            avgAccuracy: parseFloat(avgAccuracy.toFixed(2)),
            highestScore: completedAttempts.length > 0 ? Math.max(...completedAttempts.map(a => a.score)) : 0
        });
    } catch (error) {
        next(error);
    }
};
