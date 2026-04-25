import { TestAttempt } from "../models/TestAttempt.js";
import { Test } from "../models/Test.js";
import { TestSeries } from "../models/TestSeries.js";
import { Question } from "../models/Question.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import mongoose from "mongoose";

// ─── Helper: Classify answer behavior ─────────────────────────────────────────
const classifyBehavior = (isCorrect, timeSpent, idealTime) => {
    if (!idealTime) {
        return isCorrect ? "CORRECT" : "INCORRECT";
    }
    if (isCorrect && timeSpent <= idealTime) return "PERFECT";       // Fast & Right
    if (isCorrect && timeSpent > idealTime) return "OVERTIME";       // Slow & Right
    if (!isCorrect && timeSpent <= idealTime * 0.6) return "CARELESS"; // Rushed & Wrong
    return "WASTED_TIME";                                             // Slow & Wrong
};

// ─── Helper: Classify strength level ──────────────────────────────────────────
const getStrengthLabel = (accuracy) => {
    if (accuracy >= 75) return "STRONG";
    if (accuracy >= 50) return "AVERAGE";
    return "WEAK";
};

/**
 * GET /api/analytics/test/:attemptId
 * Deep analysis of a single test attempt
 */
export const getTestAnalysis = async (req, res, next) => {
    try {
        const { attemptId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(attemptId)) {
            return errorResponse(res, 400, "Invalid Attempt ID");
        }

        const attempt = await TestAttempt.findOne({
            _id: attemptId,
            user: userId,
            status: "COMPLETED"
        }).populate("test", "title duration totalQuestions difficulty").lean();

        if (!attempt) return errorResponse(res, 404, "Completed attempt not found");

        // Fetch all questions with full metadata
        const questionIds = attempt.answers.map(a => a.question);
        const questions = await Question.find({ _id: { $in: questionIds } })
            .select("correctAnswer subject topic difficulty idealTime marks negativeMarks")
            .lean();

        const qMap = {};
        questions.forEach(q => { qMap[q._id.toString()] = q; });

        // ── Per-question deep processing ──────────────────────────────────────
        const subjectMap = {};  // { subject: { correct, incorrect, skipped, timeSpent, topicMap } }
        const difficultyMap = { EASY: { correct: 0, incorrect: 0, skipped: 0 }, MEDIUM: { correct: 0, incorrect: 0, skipped: 0 }, HARD: { correct: 0, incorrect: 0, skipped: 0 } };
        const behaviorCounts = { PERFECT: 0, OVERTIME: 0, CARELESS: 0, WASTED_TIME: 0, CORRECT: 0, INCORRECT: 0 };
        const questionDetails = [];

        attempt.answers.forEach(ans => {
            const q = qMap[ans.question.toString()];
            if (!q) return;

            const isAnswered = ans.status === "ANSWERED" || ans.status === "ANSWERED_AND_MARKED_FOR_REVIEW";
            const isSkipped = !isAnswered || !ans.selectedOption;
            const isCorrect = !isSkipped && ans.selectedOption === q.correctAnswer;

            const subject = q.subject || "General";
            const topic = q.topic || "General";
            const difficulty = q.difficulty || "MEDIUM";
            const behavior = isSkipped ? "SKIPPED" : classifyBehavior(isCorrect, ans.timeSpent || 0, q.idealTime);

            // Subject aggregation
            if (!subjectMap[subject]) {
                subjectMap[subject] = { correct: 0, incorrect: 0, skipped: 0, totalTime: 0, topics: {} };
            }
            const sub = subjectMap[subject];
            if (isSkipped) sub.skipped++;
            else if (isCorrect) sub.correct++;
            else sub.incorrect++;
            sub.totalTime += (ans.timeSpent || 0);

            // Topic aggregation within subject
            if (!sub.topics[topic]) {
                sub.topics[topic] = { correct: 0, incorrect: 0, skipped: 0, totalTime: 0 };
            }
            const top = sub.topics[topic];
            if (isSkipped) top.skipped++;
            else if (isCorrect) top.correct++;
            else top.incorrect++;
            top.totalTime += (ans.timeSpent || 0);

            // Difficulty aggregation
            if (!difficultyMap[difficulty]) difficultyMap[difficulty] = { correct: 0, incorrect: 0, skipped: 0 };
            if (isSkipped) difficultyMap[difficulty].skipped++;
            else if (isCorrect) difficultyMap[difficulty].correct++;
            else difficultyMap[difficulty].incorrect++;

            // Behavior counting
            if (!isSkipped) behaviorCounts[behavior] = (behaviorCounts[behavior] || 0) + 1;

            questionDetails.push({
                questionId: q._id,
                subject,
                topic,
                difficulty,
                isCorrect,
                isSkipped,
                timeSpent: ans.timeSpent || 0,
                idealTime: q.idealTime || null,
                behavior,
            });
        });

        // ── Build subject summary with strength labels ──────────────────────
        const subjectAnalysis = Object.entries(subjectMap).map(([name, data]) => {
            const attempted = data.correct + data.incorrect;
            const accuracy = attempted > 0 ? +((data.correct / attempted) * 100).toFixed(1) : 0;
            const avgTime = attempted + data.skipped > 0 ? +(data.totalTime / (attempted + data.skipped)).toFixed(1) : 0;

            const topics = Object.entries(data.topics).map(([topicName, td]) => {
                const tAttempted = td.correct + td.incorrect;
                const tAccuracy = tAttempted > 0 ? +((td.correct / tAttempted) * 100).toFixed(1) : 0;
                return {
                    topic: topicName,
                    correct: td.correct,
                    incorrect: td.incorrect,
                    skipped: td.skipped,
                    accuracy: tAccuracy,
                    avgTime: +(td.totalTime / Math.max(tAttempted + td.skipped, 1)).toFixed(1),
                    strength: getStrengthLabel(tAccuracy),
                };
            });

            return {
                subject: name,
                correct: data.correct,
                incorrect: data.incorrect,
                skipped: data.skipped,
                accuracy,
                avgTime,
                strength: getStrengthLabel(accuracy),
                topics,
            };
        });

        // ── Identify weakness & strength topics across all subjects ───────────
        const allTopics = subjectAnalysis.flatMap(s =>
            s.topics.map(t => ({ ...t, subject: s.subject }))
        );
        const strongTopics = allTopics.filter(t => t.strength === "STRONG").sort((a, b) => b.accuracy - a.accuracy);
        const weakTopics = allTopics.filter(t => t.strength === "WEAK").sort((a, b) => a.accuracy - b.accuracy);

        // ── Difficulty breakdown ──────────────────────────────────────────────
        const difficultyAnalysis = Object.entries(difficultyMap).map(([level, d]) => {
            const attempted = d.correct + d.incorrect;
            return {
                level,
                correct: d.correct,
                incorrect: d.incorrect,
                skipped: d.skipped,
                accuracy: attempted > 0 ? +((d.correct / attempted) * 100).toFixed(1) : 0,
            };
        });

        // ── Time stats ────────────────────────────────────────────────────────
        const totalActiveTime = attempt.answers.reduce((s, a) => s + (a.timeSpent || 0), 0);
        const avgTimePerQuestion = +(totalActiveTime / Math.max(attempt.answers.length, 1)).toFixed(1);

        return successResponse(res, "Test analysis fetched", {
            testInfo: {
                title: attempt.test?.title,
                difficulty: attempt.test?.difficulty,
                totalQuestions: attempt.test?.totalQuestions,
                score: attempt.score,
                totalCorrect: attempt.totalCorrect,
                totalIncorrect: attempt.totalIncorrect,
                totalSkipped: attempt.totalSkipped,
                accuracy: attempt.totalCorrect + attempt.totalIncorrect > 0
                    ? +((attempt.totalCorrect / (attempt.totalCorrect + attempt.totalIncorrect)) * 100).toFixed(1)
                    : 0,
                totalActiveTime,
                avgTimePerQuestion,
            },
            subjectAnalysis,
            difficultyAnalysis,
            behaviorCounts,
            strongTopics: strongTopics.slice(0, 5),
            weakTopics: weakTopics.slice(0, 5),
            questionDetails,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/analytics/series/:seriesId
 * Aggregated deep analysis across all tests in a series
 */
export const getSeriesAnalysis = async (req, res, next) => {
    try {
        const { seriesId } = req.params;
        const userId = req.user._id;

        if (!mongoose.Types.ObjectId.isValid(seriesId)) {
            return errorResponse(res, 400, "Invalid Series ID");
        }

        const series = await TestSeries.findById(seriesId).select("title").lean();
        if (!series) return errorResponse(res, 404, "Series not found");

        const tests = await Test.find({ testSeries: seriesId })
            .sort({ createdAt: 1 })
            .select("title difficulty totalQuestions duration")
            .lean();

        const testIds = tests.map(t => t._id);

        const attempts = await TestAttempt.find({
            user: userId,
            test: { $in: testIds },
            status: "COMPLETED"
        }).lean();

        if (!attempts.length) {
            return successResponse(res, "No completed attempts in this series yet", {
                series: { title: series.title },
                testProgressions: [],
                subjectAnalysis: [],
                overallStats: {},
                strongTopics: [],
                weakTopics: [],
            });
        }

        // collect all question IDs across all attempts
        const allQuestionIds = [...new Set(attempts.flatMap(a => a.answers.map(ans => ans.question.toString())))];
        const questions = await Question.find({ _id: { $in: allQuestionIds } })
            .select("correctAnswer subject topic difficulty idealTime marks")
            .lean();
        const qMap = {};
        questions.forEach(q => { qMap[q._id.toString()] = q; });

        // ── Test-level progression ────────────────────────────────────────────
        const testProgressions = tests.map(test => {
            const att = attempts.find(a => a.test.toString() === test._id.toString());
            if (!att) return { testId: test._id, title: test.title, attempted: false };
            const attempted = att.totalCorrect + att.totalIncorrect;
            return {
                testId: test._id,
                title: test.title,
                attempted: true,
                score: att.score,
                totalCorrect: att.totalCorrect,
                totalIncorrect: att.totalIncorrect,
                totalSkipped: att.totalSkipped,
                accuracy: attempted > 0 ? +((att.totalCorrect / attempted) * 100).toFixed(1) : 0,
                timeTaken: att.answers.reduce((s, a) => s + (a.timeSpent || 0), 0),
            };
        });

        // ── Aggregated Subject Analysis across the whole series ───────────────
        const subjectMap = {};
        const behaviorCounts = { PERFECT: 0, OVERTIME: 0, CARELESS: 0, WASTED_TIME: 0, CORRECT: 0, INCORRECT: 0 };

        attempts.forEach(att => {
            att.answers.forEach(ans => {
                const q = qMap[ans.question.toString()];
                if (!q) return;

                const isAnswered = ans.status === "ANSWERED" || ans.status === "ANSWERED_AND_MARKED_FOR_REVIEW";
                const isSkipped = !isAnswered || !ans.selectedOption;
                const isCorrect = !isSkipped && ans.selectedOption === q.correctAnswer;
                const subject = q.subject || "General";
                const topic = q.topic || "General";
                const behavior = isSkipped ? "SKIPPED" : classifyBehavior(isCorrect, ans.timeSpent || 0, q.idealTime);

                if (!subjectMap[subject]) {
                    subjectMap[subject] = { correct: 0, incorrect: 0, skipped: 0, totalTime: 0, topics: {} };
                }
                const sub = subjectMap[subject];
                if (isSkipped) sub.skipped++;
                else if (isCorrect) sub.correct++;
                else sub.incorrect++;
                sub.totalTime += (ans.timeSpent || 0);

                if (!sub.topics[topic]) {
                    sub.topics[topic] = { correct: 0, incorrect: 0, skipped: 0, totalTime: 0 };
                }
                const top = sub.topics[topic];
                if (isSkipped) top.skipped++;
                else if (isCorrect) top.correct++;
                else top.incorrect++;
                top.totalTime += (ans.timeSpent || 0);

                if (!isSkipped) behaviorCounts[behavior] = (behaviorCounts[behavior] || 0) + 1;
            });
        });

        const subjectAnalysis = Object.entries(subjectMap).map(([name, data]) => {
            const attempted = data.correct + data.incorrect;
            const accuracy = attempted > 0 ? +((data.correct / attempted) * 100).toFixed(1) : 0;
            const topics = Object.entries(data.topics).map(([topicName, td]) => {
                const tAttempted = td.correct + td.incorrect;
                const tAccuracy = tAttempted > 0 ? +((td.correct / tAttempted) * 100).toFixed(1) : 0;
                return {
                    topic: topicName,
                    correct: td.correct,
                    incorrect: td.incorrect,
                    skipped: td.skipped,
                    accuracy: tAccuracy,
                    avgTime: +(td.totalTime / Math.max(tAttempted + td.skipped, 1)).toFixed(1),
                    strength: getStrengthLabel(tAccuracy),
                };
            });

            return {
                subject: name,
                correct: data.correct,
                incorrect: data.incorrect,
                skipped: data.skipped,
                accuracy,
                avgTime: +(data.totalTime / Math.max(data.correct + data.incorrect + data.skipped, 1)).toFixed(1),
                strength: getStrengthLabel(accuracy),
                topics,
            };
        });

        const allTopics = subjectAnalysis.flatMap(s => s.topics.map(t => ({ ...t, subject: s.subject })));
        const strongTopics = allTopics.filter(t => t.strength === "STRONG").sort((a, b) => b.accuracy - a.accuracy).slice(0, 5);
        const weakTopics = allTopics.filter(t => t.strength === "WEAK").sort((a, b) => a.accuracy - b.accuracy).slice(0, 5);

        const totalScore = attempts.reduce((s, a) => s + a.score, 0);
        const totalCorrect = attempts.reduce((s, a) => s + a.totalCorrect, 0);
        const totalIncorrect = attempts.reduce((s, a) => s + a.totalIncorrect, 0);
        const totalSkipped = attempts.reduce((s, a) => s + a.totalSkipped, 0);
        const totalAttempted = totalCorrect + totalIncorrect;

        return successResponse(res, "Series analysis fetched", {
            series: { title: series.title, totalTests: tests.length },
            overallStats: {
                testsCompleted: attempts.length,
                totalScore,
                totalCorrect,
                totalIncorrect,
                totalSkipped,
                overallAccuracy: totalAttempted > 0 ? +((totalCorrect / totalAttempted) * 100).toFixed(1) : 0,
            },
            testProgressions,
            subjectAnalysis,
            behaviorCounts,
            strongTopics,
            weakTopics,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/analytics/overall
 * Deep lifetime analysis across all tests for the user natively
 */
export const getOverallAnalysis = async (req, res, next) => {
    try {
        const userId = req.user._id;

        const attempts = await TestAttempt.find({
            user: userId,
            status: "COMPLETED"
        }).sort({ createdAt: 1 }).lean();

        if (!attempts.length) {
            return successResponse(res, "No completed tests yet", {
                lifetimeStats: { testsCompleted: 0, totalScore: 0, accuracy: 0, totalTimeSpent: 0 },
                dailyTrend: [],
                monthlyTrend: [],
                subjectAnalysis: [],
                strongTopics: [],
                weakTopics: [],
                behaviorCounts: { PERFECT: 0, OVERTIME: 0, CARELESS: 0, WASTED_TIME: 0, CORRECT: 0, INCORRECT: 0 }
            });
        }

        const allQuestionIds = [...new Set(attempts.flatMap(a => a.answers.map(ans => ans.question.toString())))];
        const questions = await Question.find({ _id: { $in: allQuestionIds } })
            .select("correctAnswer subject topic difficulty idealTime")
            .lean();
        const qMap = {};
        questions.forEach(q => { qMap[q._id.toString()] = q; });

        let totalScore = 0;
        let totalCorrect = 0;
        let totalIncorrect = 0;
        let totalSkipped = 0;
        let totalTimeSpent = 0;

        const dailyMap = {};
        const monthlyMap = {};
        const subjectMap = {};
        const behaviorCounts = { PERFECT: 0, OVERTIME: 0, CARELESS: 0, WASTED_TIME: 0, CORRECT: 0, INCORRECT: 0 };

        attempts.forEach(att => {
            totalScore += att.score;
            totalCorrect += att.totalCorrect;
            totalIncorrect += att.totalIncorrect;
            totalSkipped += att.totalSkipped;

            const date = new Date(att.createdAt);
            const dayKey = date.toISOString().split('T')[0]; // YYYY-MM-DD
            const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; // YYYY-MM

            if (!dailyMap[dayKey]) dailyMap[dayKey] = { tests: 0, correct: 0, incorrect: 0, timeSpent: 0 };
            dailyMap[dayKey].tests++;
            dailyMap[dayKey].correct += att.totalCorrect;
            dailyMap[dayKey].incorrect += att.totalIncorrect;

            if (!monthlyMap[monthKey]) monthlyMap[monthKey] = { tests: 0, correct: 0, incorrect: 0, timeSpent: 0 };
            monthlyMap[monthKey].tests++;
            monthlyMap[monthKey].correct += att.totalCorrect;
            monthlyMap[monthKey].incorrect += att.totalIncorrect;

            att.answers.forEach(ans => {
                const q = qMap[ans.question.toString()];
                if (!q) return;

                const isAnswered = ans.status === "ANSWERED" || ans.status === "ANSWERED_AND_MARKED_FOR_REVIEW";
                const isSkipped = !isAnswered || !ans.selectedOption;
                const isCorrect = !isSkipped && ans.selectedOption === q.correctAnswer;
                const subject = q.subject || "General";
                const topic = q.topic || "General";
                const behavior = isSkipped ? "SKIPPED" : classifyBehavior(isCorrect, ans.timeSpent || 0, q.idealTime);
                const tSpent = ans.timeSpent || 0;

                totalTimeSpent += tSpent;
                dailyMap[dayKey].timeSpent += tSpent;
                monthlyMap[monthKey].timeSpent += tSpent;

                if (!subjectMap[subject]) {
                    subjectMap[subject] = { correct: 0, incorrect: 0, skipped: 0, totalTime: 0, topics: {} };
                }
                const sub = subjectMap[subject];
                if (isSkipped) sub.skipped++;
                else if (isCorrect) sub.correct++;
                else sub.incorrect++;
                sub.totalTime += tSpent;

                if (!sub.topics[topic]) {
                    sub.topics[topic] = { correct: 0, incorrect: 0, skipped: 0, totalTime: 0 };
                }
                const top = sub.topics[topic];
                if (isSkipped) top.skipped++;
                else if (isCorrect) top.correct++;
                else top.incorrect++;
                top.totalTime += tSpent;

                if (!isSkipped) behaviorCounts[behavior] = (behaviorCounts[behavior] || 0) + 1;
            });
        });

        const totalAttempted = totalCorrect + totalIncorrect;
        const accuracy = totalAttempted > 0 ? +((totalCorrect / totalAttempted) * 100).toFixed(1) : 0;

        const parseTrend = (mapObj) => Object.entries(mapObj).map(([date, data]) => {
            const attempted = data.correct + data.incorrect;
            return {
                date,
                tests: data.tests,
                accuracy: attempted > 0 ? +((data.correct / attempted) * 100).toFixed(1) : 0,
                timeSpent: data.timeSpent
            };
        });

        const dailyTrend = parseTrend(dailyMap);
        const monthlyTrend = parseTrend(monthlyMap);

        const subjectAnalysis = Object.entries(subjectMap).map(([name, data]) => {
            const attempted = data.correct + data.incorrect;
            const subAcc = attempted > 0 ? +((data.correct / attempted) * 100).toFixed(1) : 0;
            const topics = Object.entries(data.topics).map(([topicName, td]) => {
                const tAttempted = td.correct + td.incorrect;
                const tAcc = tAttempted > 0 ? +((td.correct / tAttempted) * 100).toFixed(1) : 0;
                return {
                    topic: topicName,
                    correct: td.correct,
                    incorrect: td.incorrect,
                    skipped: td.skipped,
                    accuracy: tAcc,
                    avgTime: +(td.totalTime / Math.max(tAttempted + td.skipped, 1)).toFixed(1),
                    strength: getStrengthLabel(tAcc),
                };
            });

            return {
                subject: name,
                correct: data.correct,
                incorrect: data.incorrect,
                skipped: data.skipped,
                accuracy: subAcc,
                avgTime: +(data.totalTime / Math.max(data.correct + data.incorrect + data.skipped, 1)).toFixed(1),
                strength: getStrengthLabel(subAcc),
                topics,
            };
        });

        const allTopics = subjectAnalysis.flatMap(s => s.topics.map(t => ({ ...t, subject: s.subject })));
        const strongTopics = allTopics.filter(t => t.strength === "STRONG").sort((a, b) => b.accuracy - a.accuracy).slice(0, 10);
        const weakTopics = allTopics.filter(t => t.strength === "WEAK").sort((a, b) => a.accuracy - b.accuracy).slice(0, 10);

        return successResponse(res, "Overall analysis fetched", {
            lifetimeStats: {
                testsCompleted: attempts.length,
                totalScore,
                totalCorrect,
                totalIncorrect,
                totalSkipped,
                accuracy,
                totalTimeSpent, // in seconds
            },
            dailyTrend,
            monthlyTrend,
            subjectAnalysis,
            strongTopics,
            weakTopics,
            behaviorCounts,
        });
    } catch (error) {
        next(error);
    }
};
