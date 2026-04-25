import { DailyTest } from "../models/DailyTest.js";
import { DailyTestAttempt } from "../models/DailyTestAttempt.js";
import { Question } from "../models/Question.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import mongoose from "mongoose";

// Helper to sanitize questions (remove correctAnswer and explanation before sending to client)
const sanitizeQuestions = (questions) => {
    return questions.map(q => {
        const sanitized = { ...q.toObject ? q.toObject() : q };
        delete sanitized.correctAnswer;
        delete sanitized.explanation;
        return sanitized;
    });
};

// Helper to get today's date at midnight UTC
const getTodayDateUTC = () => {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return today;
};

/**
 * Get today's daily test
 * GET /api/daily-test/today
 */
export const getTodaysDailyTest = async (req, res, next) => {
    try {
        const today = getTodayDateUTC();
        const tomorrow = new Date(today);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

        const dailyTest = await DailyTest.findOne({
            date: { $gte: today, $lt: tomorrow },
            isActive: true
        });

        if (!dailyTest) {
            return errorResponse(res, 404, "No daily test available for today");
        }

        // Check for user's attempt if user is authenticated (optional, but usually researchers/users)
        let userAttempt = null;
        if (req.user) {
            userAttempt = await DailyTestAttempt.findOne({
                user: req.user._id,
                dailyTest: dailyTest._id
            }).select("status score _id");
        }

        return successResponse(res, "Today's daily test fetched", {
            _id: dailyTest._id,
            title: dailyTest.title,
            description: dailyTest.description,
            duration: dailyTest.duration,
            totalQuestions: dailyTest.totalQuestions,
            difficulty: dailyTest.difficulty,
            isNegativeMarking: dailyTest.isNegativeMarking,
            negativeMarking: dailyTest.negativeMarking,
            userAttempt: userAttempt ? {
                _id: userAttempt._id,
                status: userAttempt.status,
                score: userAttempt.score
            } : null
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Start or Resume Today's Daily Test
 * POST /api/daily-test/start
 */
export const startDailyTest = async (req, res, next) => {
    try {
        const userId = req.user._id;
        const today = getTodayDateUTC();
        const tomorrow = new Date(today);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

        // Get today's daily test
        const dailyTest = await DailyTest.findOne({
            date: { $gte: today, $lt: tomorrow },
            isActive: true
        }).populate("questions");

        if (!dailyTest) {
            return errorResponse(res, 404, "No daily test available for today");
        }

        // 1. Check if user has already attempted today's test
        let attempt = await DailyTestAttempt.findOne({
            user: userId,
            dailyTest: dailyTest._id
        }).populate("dailyTest", "title duration");

        if (attempt) {
            if (attempt.status === "IN_PROGRESS") {
                // Resume existing attempt
                return successResponse(res, "Resumed existing daily test attempt", {
                    attempt,
                    questions: sanitizeQuestions(dailyTest.questions),
                    testTitle: dailyTest.title,
                    testDuration: dailyTest.duration
                });
            } else if (attempt.status === "COMPLETED") {
                // User has already completed today's test
                return errorResponse(res, 400, "You have already completed today's daily test. Try again tomorrow!");
            }
        }

        // 2. Create a new attempt for today
        const initialAnswers = dailyTest.questions.map(q => ({
            question: q._id,
            selectedOption: null,
            timeSpent: 0,
            status: "NOT_VISITED"
        }));

        // Set the first question as NOT_ANSWERED (currently active/visited)
        if (initialAnswers.length > 0) {
            initialAnswers[0].status = "NOT_ANSWERED";
        }

        attempt = await DailyTestAttempt.create({
            user: userId,
            dailyTest: dailyTest._id,
            answers: initialAnswers,
        });

        // Increment DailyTest attempts count
        await DailyTest.findByIdAndUpdate(dailyTest._id, { $inc: { attempts: 1 } });

        return successResponse(res, "Started new daily test attempt", {
            attempt,
            questions: sanitizeQuestions(dailyTest.questions),
            testTitle: dailyTest.title,
            testDuration: dailyTest.duration
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Save an answer for a specific question in daily test (auto-save)
 * PUT /api/daily-test/:attemptId/save-answer
 */
export const saveDailyTestAnswer = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const { questionId, selectedOption, status, timeSpent } = req.body;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await DailyTestAttempt.findOne({
            _id: attemptId,
            user: userId,
            status: "IN_PROGRESS"
        });

        if (!attempt) return errorResponse(res, 404, "Active daily test attempt not found");

        // Find the question in the answers array
        const answerIndex = attempt.answers.findIndex(a => a.question.toString() === questionId);
        if (answerIndex === -1) return errorResponse(res, 400, "Question not part of this test attempt");

        // Update the answer record
        attempt.answers[answerIndex].selectedOption = selectedOption !== undefined ? selectedOption : attempt.answers[answerIndex].selectedOption;

        // Accumulate time spent (ensure it's a number)
        if (timeSpent) {
            const time = parseInt(timeSpent);
            if (!isNaN(time)) attempt.answers[answerIndex].timeSpent += time;
        }

        if (status) attempt.answers[answerIndex].status = status;

        await attempt.save();

        return successResponse(res, "Answer saved successfully", attempt.answers[answerIndex]);
    } catch (error) {
        next(error);
    }
};

/**
 * Submit the daily test and calculate scores
 * POST /api/daily-test/:attemptId/submit
 */
export const submitDailyTest = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await DailyTestAttempt.findOne({
            _id: attemptId,
            user: userId,
            status: "IN_PROGRESS"
        }).populate("dailyTest");

        if (!attempt) return errorResponse(res, 404, "Active daily test attempt not found or already submitted");

        const dailyTest = attempt.dailyTest;

        // Fetch all questions to compare answers
        const questionIds = attempt.answers.map(a => a.question);
        const questions = await Question.find({ _id: { $in: questionIds } });

        // Calculate scores
        let score = 0;
        let totalCorrect = 0;
        let totalIncorrect = 0;
        let totalSkipped = 0;

        attempt.answers.forEach(answer => {
            const isAnswered = answer.status === "ANSWERED" || answer.status === "ANSWERED_AND_MARKED_FOR_REVIEW";

            if (!isAnswered || !answer.selectedOption) {
                totalSkipped++;
                return;
            }

            const question = questions.find(q => q._id.toString() === answer.question.toString());
            if (!question) return;

            // Simple comparison for MCQ
            if (answer.selectedOption === question.correctAnswer) {
                totalCorrect++;
                score += (question.marks || 1);
            } else {
                totalIncorrect++;
                if (dailyTest.isNegativeMarking) {
                    score -= (dailyTest.negativeMarking || question.negativeMarks || 0);
                }
            }
        });

        const accuracy = totalCorrect / (totalCorrect + totalIncorrect) * 100 || 0;

        attempt.status = "COMPLETED";
        attempt.endTime = Date.now();
        attempt.submittedAt = Date.now();
        attempt.score = score;
        attempt.totalCorrect = totalCorrect;
        attempt.totalIncorrect = totalIncorrect;
        attempt.totalSkipped = totalSkipped;
        attempt.accuracy = parseFloat(accuracy.toFixed(2));

        await attempt.save();

        const totalActiveTimeSeconds = attempt.answers.reduce((sum, ans) => sum + (ans.timeSpent || 0), 0);

        return successResponse(res, "Daily test submitted successfully", {
            score: attempt.score,
            totalCorrect: attempt.totalCorrect,
            totalIncorrect: attempt.totalIncorrect,
            totalSkipped: attempt.totalSkipped,
            accuracy: attempt.accuracy,
            timeTaken: totalActiveTimeSeconds
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get detailed solutions for yesterday's daily test or previous attempts
 * GET /api/daily-test/:dailyTestId/solutions
 */
export const getDailyTestSolutions = async (req, res, next) => {
    try {
        const { dailyTestId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(dailyTestId)) {
            return errorResponse(res, 400, "Invalid Daily Test ID");
        }

        const attempt = await DailyTestAttempt.findOne({
            user: userId,
            dailyTest: dailyTestId
        });

        if (!attempt) {
            return errorResponse(res, 404, "No attempt found for this daily test");
        }

        if (attempt.status !== "COMPLETED") {
            return errorResponse(res, 400, "Solutions are only available after the test is submitted (COMPLETED)");
        }

        // Now populate for the response
        const populatedAttempt = await DailyTestAttempt.findById(attempt._id)
            .populate({
                path: 'answers.question',
                select: 'questionText options correctAnswer explanation questionType marks negativeMarks'
            })
            .lean();

        return successResponse(res, "Solutions fetched successfully", populatedAttempt.answers);
    } catch (error) {
        next(error);
    }
};

/**
 * Get today's daily test leaderboard (top performers)
 * GET /api/daily-test/leaderboard
 */
export const getDailyTestLeaderboard = async (req, res, next) => {
    try {
        const today = getTodayDateUTC();
        const tomorrow = new Date(today);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

        const dailyTest = await DailyTest.findOne({
            date: { $gte: today, $lt: tomorrow },
            isActive: true
        });

        if (!dailyTest) {
            return errorResponse(res, 404, "No daily test available for today");
        }

        // Get top 100 completed attempts for today's daily test
        const leaderboard = await DailyTestAttempt.find({
            dailyTest: dailyTest._id,
            status: "COMPLETED"
        })
            .populate("user", "name email profilePicture")
            .select("user score accuracy totalCorrect totalSkipped submittedAt")
            .sort({ score: -1, submittedAt: 1 })
            .limit(100)
            .lean();

        // Add ranks
        const rankedLeaderboard = leaderboard.map((entry, index) => ({
            ...entry,
            rank: index + 1
        }));

        // Update ranks in database
        for (let i = 0; i < rankedLeaderboard.length; i++) {
            await DailyTestAttempt.findByIdAndUpdate(
                rankedLeaderboard[i]._id,
                { rank: rankedLeaderboard[i].rank }
            );
        }

        return successResponse(res, "Daily test leaderboard fetched", {
            dailyTestId: dailyTest._id,
            date: dailyTest.date,
            totalParticipants: leaderboard.length,
            leaderboard: rankedLeaderboard
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get user's daily test stats
 * GET /api/daily-test/my-stats
 */
export const getMyDailyTestStats = async (req, res, next) => {
    try {
        const userId = req.user._id;

        const attempts = await DailyTestAttempt.find({ user: userId })
            .populate({
                path: 'dailyTest',
                select: 'title date difficulty'
            })
            .sort({ createdAt: -1 })
            .lean();

        let totalCompleted = 0;
        let totalCorrect = 0;
        let avgScore = 0;
        let maxScore = 0;
        let avgAccuracy = 0;

        const completedAttempts = attempts.filter(att => att.status === "COMPLETED");

        if (completedAttempts.length > 0) {
            totalCompleted = completedAttempts.length;
            totalCorrect = completedAttempts.reduce((sum, att) => sum + att.totalCorrect, 0);
            const totalScores = completedAttempts.reduce((sum, att) => sum + att.score, 0);
            avgScore = parseFloat((totalScores / totalCompleted).toFixed(2));
            maxScore = Math.max(...completedAttempts.map(att => att.score));
            const totalAccuracy = completedAttempts.reduce((sum, att) => sum + att.accuracy, 0);
            avgAccuracy = parseFloat((totalAccuracy / totalCompleted).toFixed(2));
        }

        return successResponse(res, "Daily test stats fetched", {
            totalCompleted,
            totalCorrect,
            avgScore,
            maxScore,
            avgAccuracy,
            recentAttempts: completedAttempts.slice(0, 10)
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get results for a specific daily test attempt
 * GET /api/daily-test/result/:attemptId
 */
export const getDailyTestResult = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await DailyTestAttempt.findOne({
            _id: attemptId,
            user: userId,
            status: "COMPLETED"
        }).populate("dailyTest", "title totalQuestions");

        if (!attempt) {
            return errorResponse(res, 404, "Completed daily test attempt not found");
        }

        return successResponse(res, "Daily test result fetched", {
            score: attempt.score,
            totalCorrect: attempt.totalCorrect,
            totalIncorrect: attempt.totalIncorrect,
            totalSkipped: attempt.totalSkipped,
            accuracy: attempt.accuracy,
            timeTaken: Math.floor((attempt.endTime - attempt.startTime) / 1000),
            testTitle: attempt.dailyTest?.title
        });
    } catch (error) {
        next(error);
    }
};
