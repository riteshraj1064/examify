import { TestAttempt } from "../models/TestAttempt.js";
import {DailyTestAttempt} from "../models/DailyTestAttempt.js"
import {LiveTestAttempt} from "../models/LiveTestAttempt.js"
import { Test } from "../models/Test.js";
import { Question } from "../models/Question.js";
import { User } from "../models/User.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import { fireTriggerToUser } from "../services/notificationTriggerService.js";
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

/**
 * Start or Resume a Test Attempt
 * POST /api/test-attempt/:testId/start
 */
export const startTestAttempt = async (req, res, next) => {
    try {
        const { testId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(testId)) {
            return errorResponse(res, 400, "Invalid Test ID");
        }

        const test = await Test.findById(testId).populate("questions");
        if (!test) return errorResponse(res, 404, "Test not found");

        // 1. Check for an existing IN_PROGRESS attempt
        let attempt = await TestAttempt.findOne({
            user: userId,
            test: testId,
            status: "IN_PROGRESS",
        }).populate("test", "title duration"); // Get title and duration for frontend

        if (attempt) {
            // Resume existing attempt
            return successResponse(res, "Resumed existing test attempt", {
                attempt,
                questions: sanitizeQuestions(test.questions),
                testTitle: test.title,
                testDuration: test.duration
            });
        }

        // --- NEW ATTEMPT VALIDATIONS ---
        // 1. Sequential Unlock & Daily Limit Check needs the context of this test series
        const testsInSeries = await Test.find({ testSeries: test.testSeries })
            .sort({ createdAt: 1 })
            .select('_id title')
            .lean();

        const testIdsInSeries = testsInSeries.map(t => t._id.toString());
        const testIndex = testIdsInSeries.findIndex(id => id === testId.toString());

        // Validation A: Sequential Unlock
        if (testIndex > 0) {
            const prevTestId = testIdsInSeries[testIndex - 1];
            const prevAttempt = await TestAttempt.findOne({
                user: userId,
                test: prevTestId,
                status: "COMPLETED"
            });

            if (!prevAttempt) {
                return errorResponse(res, 403, "You must complete the previous test to unlock this one.");
            }
        }

        // Validation B: Daily Limit (Max 2 new tests per series per day)
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const attemptsToday = await TestAttempt.countDocuments({
            user: userId,
            test: { $in: testIdsInSeries },
            startTime: { $gte: today }
        });

        if (attemptsToday >= 2) {
            return errorResponse(res, 429, "Daily limit reached. You can only start 2 new tests per day in this series.");
        }
        // -------------------------------

        // 2. Create a new attempt
        const initialAnswers = test.questions.map(q => ({
            question: q._id,
            selectedOption: null,
            timeSpent: 0,
            status: "NOT_VISITED"
        }));

        // Set the first question as NOT_ANSWERED (currently active/visited)
        if (initialAnswers.length > 0) {
            initialAnswers[0].status = "NOT_ANSWERED";
        }

        attempt = await TestAttempt.create({
            user: userId,
            test: testId,
            answers: initialAnswers,
        });

        // Increment Test attempts count
        await Test.findByIdAndUpdate(testId, { $inc: { attempts: 1 } });

        return successResponse(res, "Started new test attempt", {
            attempt,
            questions: sanitizeQuestions(test.questions),
            testTitle: test.title,
            testDuration: test.duration
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Save an answer for a specific question (auto-save during test)
 * PUT /api/test-attempt/:attemptId/save-answer
 */
export const saveAnswer = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const { questionId, selectedOption, status, timeSpent } = req.body;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await TestAttempt.findOne({ _id: attemptId, user: userId, status: "IN_PROGRESS" });
        if (!attempt) return errorResponse(res, 404, "Active test attempt not found");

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
 * Submit the test and calculate scores
 * POST /api/test-attempt/:attemptId/submit
 */
export const submitTest = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await TestAttempt.findOne({ _id: attemptId, user: userId, status: "IN_PROGRESS" })
            .populate("test");

        if (!attempt) return errorResponse(res, 404, "Active test attempt not found or already submitted");

        const test = attempt.test;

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

            // Simple comparison for MCQ. Expand for multiple-choice-multiple-correct if needed
            if (answer.selectedOption === question.correctAnswer) {
                totalCorrect++;
                score += (question.marks || 1);
            } else {
                totalIncorrect++;
                if (test.isNegativeMarking) {
                    score -= (test.negativeMarking || question.negativeMarks || 0);
                }
            }
        });

        attempt.status = "COMPLETED";
        attempt.endTime = Date.now();
        attempt.score = score;
        attempt.totalCorrect = totalCorrect;
        attempt.totalIncorrect = totalIncorrect;
        attempt.totalSkipped = totalSkipped;

        await attempt.save();

        // ─── Event Triggers ───────────────────────────────────────────────
        // 1. Fire result-ready notification to the user
        const user = await User.findById(userId).select('name fcmToken').lean();
        if (user?.fcmToken) {
            fireTriggerToUser('test_result_ready', user, {
                testTitle: test.title,
                score: score.toString(),
                correct: totalCorrect.toString()
            }).catch(e => console.error('[Trigger] test_result_ready failed:', e.message));
        }

        // 2. Check if next test in series is now unlocked
        try {
            const allTests = await Test.find({ testSeries: test.testSeries })
                .sort({ createdAt: 1 }).select('_id title').lean();
            const currentIdx = allTests.findIndex(t => t._id.toString() === test._id.toString());
            if (currentIdx >= 0 && currentIdx < allTests.length - 1) {
                const nextTest = allTests[currentIdx + 1];
                if (user?.fcmToken) {
                    fireTriggerToUser('test_unlock', user, {
                        testTitle: nextTest.title,
                        testId: nextTest._id.toString()
                    }).catch(e => console.error('[Trigger] test_unlock failed:', e.message));
                }
            }
        } catch (e) {
            console.error('[Trigger] Unlock check error:', e.message);
        }
        // ─────────────────────────────────────────────────────────────────

        // Calculate actual active time taken across all questions
        const totalActiveTimeSeconds = attempt.answers.reduce((sum, ans) => sum + (ans.timeSpent || 0), 0);

        return successResponse(res, "Test submitted successfully", {
            score: attempt.score,
            totalCorrect: attempt.totalCorrect,
            totalIncorrect: attempt.totalIncorrect,
            totalSkipped: attempt.totalSkipped,
            timeTaken: totalActiveTimeSeconds
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get all attempts for a user in a specific test series
 * GET /api/test-attempt/series/:seriesId
 */
export const getUserAttemptsForSeries = async (req, res, next) => {
    try {
        const { seriesId } = req.params;
        const userId = req.user._id;

        // Find all attempts for the user where the test belongs to the series
        // Since TestAttempt refers to Test, we can either populate Test and filter,
        // or find tests in the series first.

        const testsInSeries = await Test.find({ testSeries: seriesId }).sort({ createdAt: 1 }).select('_id');
        const testIds = testsInSeries.map(t => t._id.toString());

        const attempts = await TestAttempt.find({
            user: userId,
            test: { $in: testIds }
        }).select('test status score totalCorrect totalIncorrect totalSkipped startTime endTime').lean();

        // Convert to a dictionary for easy frontend lookup
        const attemptMap = {};
        let testsStartedToday = 0;
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        attempts.forEach(att => {
            const tId = att.test.toString();
            if (!attemptMap[tId] || att.status === 'IN_PROGRESS') {
                attemptMap[tId] = att;
            }
            if (new Date(att.startTime) >= today) {
                testsStartedToday++;
            }
        });

        // Compute which tests are unlocked
        const unlockedTestIds = [];
        let firstUnattemptedFound = false;

        testIds.forEach((testId, index) => {
            const hasAttempt = !!attemptMap[testId];

            if (hasAttempt) {
                unlockedTestIds.push(testId);
            } else if (!firstUnattemptedFound) {
                firstUnattemptedFound = true;
                let canUnlock = true;

                // Must have completed previous test
                if (index > 0) {
                    const prevTestId = testIds[index - 1];
                    const prevAttempt = attemptMap[prevTestId];
                    if (!prevAttempt || prevAttempt.status !== 'COMPLETED') {
                        canUnlock = false;
                    }
                }

                // Must not exceed daily limit
                if (testsStartedToday >= 2) {
                    canUnlock = false;
                }

                if (canUnlock) {
                    unlockedTestIds.push(testId);
                }
            }
        });

        return successResponse(res, "User attempts fetched", { attemptMap, unlockedTestIds });
    } catch (error) {
        next(error);
    }
};

/**
 * Get detailed solutions for a completed test attempt
 * GET /api/test-attempt/:attemptId/solutions
 */
// export const getAttemptSolutions = async (req, res, next) => {
//     try {
//         const { attemptId } = req.params;
//         const userId = req.user._id;
        

//         if (!mongoose.Types.ObjectId.isValid(attemptId)) {
//             return errorResponse(res, 400, "Invalid Attempt ID");
//         }
//          console.log(attemptId)
//         const [testAttempt, dailyTestAttempt, liveTestAttempt] = await Promise.all([
//             TestAttempt.findById(attemptId),
//             DailyTestAttempt.findById(attemptId),
//             LiveTestAttempt.findById(attemptId)
//         ]);

//         const attempt = testAttempt || dailyTestAttempt || liveTestAttempt;
//         console.log(attempt)

//         if (!attempt) {
//             return errorResponse(res, 404, "Test attempt record not found in database");
//         }

//         if (attempt.user.toString() !== userId.toString()) {
//             return errorResponse(res, 403, "You are not authorized to view these solutions");
//         }

//         if (attempt.status !== "COMPLETED") {
//             return errorResponse(res, 400, "Solutions are only available after the test is submitted (COMPLETED)");
//         }

//         // Now populate for the response
//         const populatedAttempt = await TestAttempt.findById(attemptId)
//             .populate({
//                 path: 'answers.question',
//                 select: 'questionText options correctAnswer explanation questionType marks negativeMarks'
//             })
//             .lean();

//         return successResponse(res, "Solutions fetched successfully", populatedAttempt.answers);
//     } catch (error) {
//         next(error);
//     }
// };

export const getAttemptSolutions = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const [testAttempt, dailyTestAttempt, liveTestAttempt] = await Promise.all([
            TestAttempt.findById(attemptId),
            DailyTestAttempt.findById(attemptId),
            LiveTestAttempt.findById(attemptId)
        ]);

        const attempt = testAttempt || dailyTestAttempt || liveTestAttempt;

        if (!attempt) {
            return errorResponse(res, 404, "Test attempt record not found in database");
        }

        if (attempt.user.toString() !== userId.toString()) {
            return errorResponse(res, 403, "You are not authorized to view these solutions");
        }

        if (attempt.status !== "COMPLETED") {
            return errorResponse(res, 400, "Solutions are only available after the test is submitted");
        }

        // populate directly on found document
        await attempt.populate({
            path: "answers.question",
            select: "questionText options correctAnswer explanation questionType marks negativeMarks"
        });

        return successResponse(res, "Solutions fetched successfully", attempt.answers);

    } catch (error) {
        next(error);
    }
};

/**
 * Get logged-in user's own profile stats grouped by test series
 * GET /api/test-attempt/my-profile
 */
export const getMyProfile = async (req, res, next) => {
    try {
        const userId = req.user._id;

        const attempts = await TestAttempt.find({ user: userId })
            .populate({
                path: 'test',
                select: 'title testSeries totalQuestions duration',
                populate: { path: 'testSeries', select: 'title totalTests icon difficulty' }
            })
            .sort({ createdAt: -1 })
            .lean();

        let totalTestsCompleted = 0;
        let totalCorrect = 0;
        let totalQuestionsAttempted = 0;
        let totalTimeSeconds = 0;
        let totalScore = 0;

        const seriesMap = {};

        attempts.forEach(attempt => {
            if (!attempt.test || !attempt.test.testSeries) return;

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
                    seriesId,
                    title: attempt.test.testSeries.title,
                    icon: attempt.test.testSeries.icon,
                    difficulty: attempt.test.testSeries.difficulty,
                    totalTestsInSeries: attempt.test.testSeries.totalTests || 0,
                    completedSet: new Set(),
                    attemptedSet: new Set(),
                    lastAttempt: attempt.startTime,
                };
            }
            seriesMap[seriesId].attemptedSet.add(attempt.test._id.toString());
            if (attempt.status === 'COMPLETED') {
                seriesMap[seriesId].completedSet.add(attempt.test._id.toString());
            }
        });

        const seriesProgress = Object.values(seriesMap).map(s => ({
            seriesId: s.seriesId,
            title: s.title,
            icon: s.icon,
            difficulty: s.difficulty,
            totalTestsInSeries: s.totalTestsInSeries,
            testsAttempted: s.attemptedSet.size,
            testsCompleted: s.completedSet.size,
            lastAttempt: s.lastAttempt,
        }));

        return successResponse(res, "Profile fetched", {
            stats: {
                totalTestsCompleted,
                totalScore,
                overallAccuracy: totalQuestionsAttempted > 0 ? +((totalCorrect / totalQuestionsAttempted) * 100).toFixed(1) : 0,
                totalTimeSeconds,
                totalSeriesEnrolled: seriesProgress.length,
            },
            seriesProgress,
        });
    } catch (error) {
        next(error);
    }
};



