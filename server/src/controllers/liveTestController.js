import { LiveTest } from "../models/LiveTest.js";
import { LiveTestAttempt } from "../models/LiveTestAttempt.js";
import { Question } from "../models/Question.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

// Helper to sanitize questions (remove correctAnswer and explanation before sending to client)
const sanitizeQuestions = (questions) => {
    return questions.map(q => {
        const sanitized = { ...q.toObject ? q.toObject() : q };
        delete sanitized.correctAnswer;
        delete sanitized.explanation;
        return sanitized;
    });
};

/**
 * Get all scheduled live tests
 * GET /api/live-test
 */
export const getAllLiveTests = async (req, res, next) => {
    try {
        const { status = "all", page = 1, limit = 10, search = "" } = req.query;
        const now = new Date();
        const pageNum = parseInt(page);
        const limitNum = parseInt(limit);
        const skip = (pageNum - 1) * limitNum;

        let query = { isVisible: true };

        if (status === "upcoming") {
            query.scheduledStart = { $gt: now };
        } else if (status === "ongoing") {
            query.scheduledStart = { $lte: now };
            query.scheduledEnd = { $gt: now };
        } else if (status === "completed") {
            query.scheduledEnd = { $lt: now };
        }

        if (search) {
            query.title = { $regex: search, $options: "i" };
        }

        const totalTests = await LiveTest.countDocuments(query);
        const liveTests = await LiveTest.find(query)
            .select("_id title description difficulty duration totalQuestions scheduledStart scheduledEnd currentParticipants totalAttempts")
            .sort({ scheduledStart: -1 })
            .skip(skip)
            .limit(limitNum)
            .lean();

        // Check user attempts if token is provided
        let userAttemptsMap = {};
        if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
            const token = req.headers.authorization.split(" ")[1];
            try {
                const decoded = jwt.verify(token, process.env.JWT_SECRET);
                if (decoded && decoded.id) {
                    const testIds = liveTests.map(t => t._id);
                    const attempts = await LiveTestAttempt.find({
                        user: decoded.id,
                        liveTest: { $in: testIds }
                    }).lean();
                    
                    attempts.forEach(attempt => {
                        userAttemptsMap[attempt.liveTest.toString()] = attempt;
                    });
                }
            } catch (err) {
                // Ignore token errors for public route, just proceed without attempts
                console.error("Error decoding token in getAllLiveTests:", err.message);
            }
        }

        // Add status and attempt fields to each test
        const testsWithStatus = liveTests.map(test => {
            let testStatus = "upcoming";
            if (now >= test.scheduledStart && now < test.scheduledEnd) {
                testStatus = "ongoing";
            } else if (now >= test.scheduledEnd) {
                testStatus = "completed";
            }

            const attempt = userAttemptsMap[test._id.toString()];

            return {
                ...test,
                status: testStatus,
                timeRemaining: testStatus === "ongoing" ? test.scheduledEnd - now : null,
                hasAttempted: !!attempt,
                attemptStatus: attempt ? attempt.status : null,
                attemptId: attempt ? attempt._id : null
            };
        });

        return successResponse(res, "Live tests fetched", {
            items: testsWithStatus,
            totalTests,
            totalPages: Math.ceil(totalTests / limitNum),
            currentPage: pageNum
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get a specific live test details
 * GET /api/live-test/:liveTestId
 */
export const getLiveTestDetails = async (req, res, next) => {
    try {
        const { liveTestId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(liveTestId)) {
            return errorResponse(res, 400, "Invalid Live Test ID");
        }

        const liveTest = await LiveTest.findById(liveTestId).populate("questions");

        if (!liveTest) return errorResponse(res, 404, "Live test not found");

        const now = new Date();
        let testStatus = "upcoming";
        if (now >= liveTest.scheduledStart && now < liveTest.scheduledEnd) {
            testStatus = "ongoing";
        } else if (now >= liveTest.scheduledEnd) {
            testStatus = "completed";
        }

        return successResponse(res, "Live test details fetched", {
            _id: liveTest._id,
            title: liveTest.title,
            description: liveTest.description,
            duration: liveTest.duration,
            totalQuestions: liveTest.totalQuestions,
            difficulty: liveTest.difficulty,
            isNegativeMarking: liveTest.isNegativeMarking,
            negativeMarking: liveTest.negativeMarking,
            currentParticipants: liveTest.currentParticipants,
            totalAttempts: liveTest.totalAttempts,
            scheduledStart: liveTest.scheduledStart,
            scheduledEnd: liveTest.scheduledEnd,
            status: testStatus,
            canJoin: testStatus !== "completed" && (testStatus === "ongoing" || now >= liveTest.scheduledStart),
            questions: testStatus !== "upcoming" ? sanitizeQuestions(liveTest.questions) : null
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Start or Resume a Live Test
 * POST /api/live-test/:liveTestId/start
 */
export const startLiveTest = async (req, res, next) => {
    try {
        const { liveTestId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(liveTestId)) {
            return errorResponse(res, 400, "Invalid Live Test ID");
        }

        const liveTest = await LiveTest.findById(liveTestId).populate("questions");
        if (!liveTest) return errorResponse(res, 404, "Live test not found");

        const now = new Date();

        // Check if test window is still open
        if (now < liveTest.scheduledStart) {
            return errorResponse(res, 400, `Test has not started yet. Starts at ${liveTest.scheduledStart}`);
        }

        if (now > liveTest.scheduledEnd) {
            return errorResponse(res, 400, "This live test has ended. No new attempts allowed.");
        }

        // Check max participants limit
        if (liveTest.maxParticipants && liveTest.currentParticipants >= liveTest.maxParticipants) {
            return errorResponse(res, 429, "This test has reached maximum participants. Please join the next live test.");
        }

        // 1. Check for an existing attempt by this user
        let attempt = await LiveTestAttempt.findOne({
            user: userId,
            liveTest: liveTestId
        }).populate("liveTest", "title duration");

        if (attempt) {
            if (attempt.status === "IN_PROGRESS") {
                // Resume existing attempt
                return successResponse(res, "Resumed existing live test attempt", {
                    attempt,
                    questions: sanitizeQuestions(liveTest.questions),
                    testTitle: liveTest.title,
                    testDuration: liveTest.duration,
                    timeRemaining: Math.max(0, liveTest.scheduledEnd - now) // milliseconds
                });
            } else if (attempt.status === "COMPLETED") {
                // User has already completed this live test
                return errorResponse(res, 400, "You have already completed this live test.");
            }
        }

        // 2. Create a new attempt
        const initialAnswers = liveTest.questions.map(q => ({
            question: q._id,
            selectedOption: null,
            timeSpent: 0,
            status: "NOT_VISITED"
        }));

        // Set the first question as NOT_ANSWERED (currently active/visited)
        if (initialAnswers.length > 0) {
            initialAnswers[0].status = "NOT_ANSWERED";
        }

        attempt = await LiveTestAttempt.create({
            user: userId,
            liveTest: liveTestId,
            answers: initialAnswers,
        });

        // Increment test participants and total attempts
        await LiveTest.findByIdAndUpdate(liveTestId, {
            $inc: { totalAttempts: 1, currentParticipants: 1 }
        });

        return successResponse(res, "Started new live test attempt", {
            attempt,
            questions: sanitizeQuestions(liveTest.questions),
            testTitle: liveTest.title,
            testDuration: liveTest.duration,
            timeRemaining: Math.max(0, liveTest.scheduledEnd - now) // milliseconds
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Save an answer for a specific question in live test (auto-save)
 * PUT /api/live-test/:attemptId/save-answer
 */
export const saveLiveTestAnswer = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const { questionId, selectedOption, status, timeSpent } = req.body;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await LiveTestAttempt.findOne({
            _id: attemptId,
            user: userId,
            status: "IN_PROGRESS"
        }).populate("liveTest");

        if (!attempt) return errorResponse(res, 404, "Active live test attempt not found");

        // Check if test window is still open
        const now = new Date();
        if (now > attempt.liveTest.scheduledEnd) {
            return errorResponse(res, 400, "This live test has ended. No more answers can be saved.");
        }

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
 * Submit the live test and calculate scores
 * POST /api/live-test/:attemptId/submit
 */
export const submitLiveTest = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await LiveTestAttempt.findOne({
            _id: attemptId,
            user: userId,
            status: "IN_PROGRESS"
        }).populate("liveTest");

        if (!attempt) return errorResponse(res, 404, "Active live test attempt not found or already submitted");

        const liveTest = attempt.liveTest;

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
                if (liveTest.isNegativeMarking) {
                    score -= (liveTest.negativeMarking || question.negativeMarks || 0);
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

        // Decrement current participants since test completed
        await LiveTest.findByIdAndUpdate(liveTest._id, {
            $inc: { currentParticipants: -1 }
        });

        const totalActiveTimeSeconds = attempt.answers.reduce((sum, ans) => sum + (ans.timeSpent || 0), 0);

        return successResponse(res, "Live test submitted successfully", {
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
 * Get detailed solutions for a completed live test attempt
 * GET /api/live-test/:attemptId/solutions
 */
export const getLiveTestSolutions = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await LiveTestAttempt.findById(attemptId);

        if (!attempt) {
            return errorResponse(res, 404, "Live test attempt record not found in database");
        }

        if (attempt.user.toString() !== userId.toString()) {
            return errorResponse(res, 403, "You are not authorized to view these solutions");
        }

        if (attempt.status !== "COMPLETED") {
            return errorResponse(res, 400, "Solutions are only available after the test is submitted (COMPLETED)");
        }

        // Now populate for the response
        const populatedAttempt = await LiveTestAttempt.findById(attemptId)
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
 * Get live test leaderboard (updates after test ended)
 * GET /api/live-test/:liveTestId/leaderboard
 */
export const getLiveTestLeaderboard = async (req, res, next) => {
    try {
        const { liveTestId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(liveTestId)) {
            return errorResponse(res, 400, "Invalid Live Test ID");
        }

        const liveTest = await LiveTest.findById(liveTestId);

        if (!liveTest) return errorResponse(res, 404, "Live test not found");

        const now = new Date();

        // Leaderboard only available after test ends (as per requirements)
        if (now < liveTest.scheduledEnd) {
            return errorResponse(res, 400, "Leaderboard will be available after the test ends");
        }

        if (!liveTest.showLeaderboard) {
            return errorResponse(res, 400, "Leaderboard is not available for this test");
        }

        // Get all completed attempts for this live test
        const leaderboard = await LiveTestAttempt.find({
            liveTest: liveTestId,
            status: "COMPLETED"
        })
            .populate("user", "name email profilePicture")
            .select("user score accuracy totalCorrect totalSkipped submittedAt")
            .sort({ score: -1, submittedAt: 1 })
            .lean();

        // Add ranks and update in database
        const rankedLeaderboard = leaderboard.map((entry, index) => ({
            ...entry,
            rank: index + 1
        }));

        // Update ranks in database
        for (let i = 0; i < rankedLeaderboard.length; i++) {
            await LiveTestAttempt.findByIdAndUpdate(
                rankedLeaderboard[i]._id,
                { rank: rankedLeaderboard[i].rank }
            );
        }

        // Mark leaderboard as published
        if (!liveTest.leaderboardPublished) {
            await LiveTest.findByIdAndUpdate(liveTestId, { leaderboardPublished: true });
        }

        return successResponse(res, "Live test leaderboard fetched", {
            liveTestId: liveTest._id,
            testTitle: liveTest.title,
            scheduledEnd: liveTest.scheduledEnd,
            totalParticipants: leaderboard.length,
            leaderboard: rankedLeaderboard.slice(0, 100) // Top 100
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get user's live test attempts
 * GET /api/live-test/my-attempts
 */
export const getMyLiveTestAttempts = async (req, res, next) => {
    try {
        const userId = req.user._id;

        const attempts = await LiveTestAttempt.find({ user: userId })
            .populate({
                path: 'liveTest',
                select: 'title scheduledStart scheduledEnd difficulty'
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

        return successResponse(res, "Live test attempts fetched", {
            totalCompleted,
            totalCorrect,
            avgScore,
            maxScore,
            avgAccuracy,
            recentAttempts: completedAttempts.slice(0, 15)
        });
    } catch (error) {
        next(error);
    }
};
/**
 * Get results for a specific live test attempt
 * GET /api/live-test/result/:attemptId
 */
export const getLiveTestResult = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await LiveTestAttempt.findOne({
            _id: attemptId,
            user: userId,
            status: "COMPLETED"
        }).populate("liveTest", "title totalQuestions");

        if (!attempt) {
            return errorResponse(res, 404, "Completed live test attempt not found");
        }

        return successResponse(res, "Live test result fetched", {
            score: attempt.score,
            totalCorrect: attempt.totalCorrect,
            totalIncorrect: attempt.totalIncorrect,
            totalSkipped: attempt.totalSkipped,
            accuracy: attempt.accuracy,
            timeTaken: Math.floor((attempt.endTime - attempt.startTime) / 1000),
            testTitle: attempt.liveTest?.title
        });
    } catch (error) {
        next(error);
    }
};
