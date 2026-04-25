import { User } from "../models/User.js";
import { Category } from "../models/Category.js";
import { TestSeries } from "../models/TestSeries.js";
import { Test } from "../models/Test.js";
import { TestAttempt } from "../models/TestAttempt.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";

/**
 * @desc    Get dashboard statistics
 * @route   GET /api/admin/stats
 * @access  Private/Admin
 */
export const getDashboardStats = async (req, res, next) => {
    try {
        const [userCount, categoryCount, testSeriesCount, testCount] = await Promise.all([
            User.countDocuments(),
            Category.countDocuments(),
            TestSeries.countDocuments(),
            Test.countDocuments(),
        ]);

        return successResponse(res, "Dashboard statistics fetched successfully", {
            userCount,
            categoryCount,
            testSeriesCount,
            testCount,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Get all users (paginated)
 * @route   GET /api/admin/users
 * @access  Private/Admin
 */
export const getAllUsers = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = {};

        // Optional search filter
        if (req.query.search) {
            filter.$or = [
                { name: { $regex: req.query.search, $options: 'i' } },
                { email: { $regex: req.query.search, $options: 'i' } }
            ];
        }

        const [users, total] = await Promise.all([
            User.find(filter)
                .select('-password')
                .skip(skip)
                .limit(limit)
                .sort({ createdAt: -1 })
                .lean(),
            User.countDocuments(filter),
        ]);

        return successResponse(res, 'Users fetched successfully', users, {
            total, page, limit,
            totalPages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Get single user details
 * @route   GET /api/admin/users/:id
 * @access  Private/Admin
 */
export const getUserDetails = async (req, res, next) => {
    try {
        const user = await User.findById(req.params.id).select('-password').lean();
        if (!user) {
            return errorResponse(res, 404, "User not found");
        }
        return successResponse(res, "User details fetched successfully", user);
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Get user tracking/progress data
 * @route   GET /api/admin/users/:id/tracking
 * @access  Private/Admin
 */
export const getUserTracking = async (req, res, next) => {
    try {
        const userId = req.params.id;

        const user = await User.findById(userId).select('_id');
        if (!user) {
            return errorResponse(res, 404, "User not found");
        }

        // Fetch all attempts by this user
        const attempts = await TestAttempt.find({ user: userId })
            .populate({
                path: 'test',
                select: 'title testSeries totalQuestions duration createdAt',
                populate: {
                    path: 'testSeries',
                    select: 'title totalTests icon difficulty'
                }
            })
            .sort({ createdAt: -1 })
            .lean();

        // 1. High level stats
        let totalTestsStarted = 0;
        let totalTestsCompleted = 0;
        let totalScore = 0;
        let totalMaxScore = 0; // Simplified
        let totalCorrect = 0;
        let totalQuestionsAttempted = 0;
        let totalTimeSeconds = 0;

        // Group by series
        const seriesMap = {};

        attempts.forEach(attempt => {
            if (!attempt.test) return; // defensive

            totalTestsStarted++;
            if (attempt.status === 'COMPLETED') {
                totalTestsCompleted++;
                totalScore += (attempt.score || 0);
                totalCorrect += (attempt.totalCorrect || 0);
                totalQuestionsAttempted += ((attempt.totalCorrect || 0) + (attempt.totalIncorrect || 0));

                if (attempt.endTime && attempt.startTime) {
                    totalTimeSeconds += Math.floor((new Date(attempt.endTime) - new Date(attempt.startTime)) / 1000);
                }
            }

            const seriesId = attempt.test.testSeries._id.toString();

            if (!seriesMap[seriesId]) {
                seriesMap[seriesId] = {
                    seriesId: seriesId,
                    title: attempt.test.testSeries.title,
                    icon: attempt.test.testSeries.icon,
                    difficulty: attempt.test.testSeries.difficulty,
                    totalTestsInSeries: attempt.test.testSeries.totalTests || 0,
                    testsAttempted: new Set(),
                    testsCompleted: new Set(),
                    attempts: [] // individual test attempts
                };
            }

            seriesMap[seriesId].testsAttempted.add(attempt.test._id.toString());
            if (attempt.status === 'COMPLETED') {
                seriesMap[seriesId].testsCompleted.add(attempt.test._id.toString());
            }

            seriesMap[seriesId].attempts.push({
                attemptId: attempt._id,
                testId: attempt.test._id,
                testTitle: attempt.test.title,
                status: attempt.status,
                score: attempt.score,
                totalCorrect: attempt.totalCorrect,
                totalIncorrect: attempt.totalIncorrect,
                startTime: attempt.startTime,
                endTime: attempt.endTime,
                timeSpentSeconds: attempt.endTime ? Math.floor((new Date(attempt.endTime) - new Date(attempt.startTime)) / 1000) : 0
            });
        });

        // Convert Map to Array for frontend
        const seriesProgress = Object.values(seriesMap).map(s => ({
            ...s,
            testsAttemptedCount: s.testsAttempted.size,
            testsCompletedCount: s.testsCompleted.size,
            testsAttempted: undefined, // remove Set
            testsCompleted: undefined  // remove Set
        }));

        const stats = {
            totalTestsStarted,
            totalTestsCompleted,
            overallAccuracy: totalQuestionsAttempted > 0 ? ((totalCorrect / totalQuestionsAttempted) * 100).toFixed(1) : 0,
            totalScore,
            totalTimeSeconds
        };

        return successResponse(res, "User tracking fetched successfully", {
            stats,
            seriesProgress
        });

    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Get token failure statistics
 * @route   GET /api/admin/token-stats
 * @access  Private/Admin
 */
export const getTokenFailureStats = async (req, res, next) => {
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

        const result = stats.length > 0 ? stats[0] : {
            totalUsersWithTokens: 0,
            totalFailures: 0,
            blacklistedTokens: 0,
            usersWithFailures: 0
        };

        return successResponse(res, "Token failure statistics fetched successfully", result);
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Get users with token failures
 * @route   GET /api/admin/users/with-token-failures
 * @access  Private/Admin
 */
export const getUsersWithTokenFailures = async (req, res, next) => {
    try {
        const { skip, limit } = getPagination(req.query);

        const users = await User.find({ tokenFailureCount: { $gt: 0 } })
            .select('_id name email fcmToken tokenFailureCount lastTokenFailureAt isTokenBlacklisted')
            .skip(skip)
            .limit(limit)
            .sort({ lastTokenFailureAt: -1 })
            .lean();

        const total = await User.countDocuments({ tokenFailureCount: { $gt: 0 } });

        return successResponse(res, "Users with token failures fetched successfully", {
            users,
            total,
            page: Math.floor(skip / limit) + 1
        });
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Manually clear token failure for a user
 * @route   PUT /api/admin/users/:id/clear-token-failures
 * @access  Private/Admin
 */
export const clearUserTokenFailures = async (req, res, next) => {
    try {
        const userId = req.params.id;

        const user = await User.findByIdAndUpdate(
            userId,
            {
                $set: {
                    tokenFailureCount: 0,
                    lastTokenFailureAt: null,
                    isTokenBlacklisted: false
                }
            },
            { new: true }
        ).select('_id name email fcmToken tokenFailureCount');

        if (!user) {
            return errorResponse(res, 404, "User not found");
        }

        return successResponse(res, "Token failures cleared successfully", user);
    } catch (error) {
        next(error);
    }
};
