import { Question } from "../models/Question.js";
import { Test } from "../models/Test.js";
import { DailyTest } from "../models/DailyTest.js";
import { LiveTest } from "../models/LiveTest.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import { parseQuestionsExcel } from "../services/excelImportService.js";
import getPagination from "../utils/pagination.js";

export const createQuestion = async (req, res, next) => {
    try {
        const { testId, testType, ...questionData } = req.body;
        const question = await Question.create(questionData);


        if (testId) {
            if (testType === 'daily') {
                await DailyTest.findByIdAndUpdate(testId, {
                    $push: { questions: question._id }
                });
            } else if (testType === 'live') {
                await LiveTest.findByIdAndUpdate(testId, {
                    $push: { questions: question._id }
                });
            } else {
                await Test.findByIdAndUpdate(testId, {
                    $push: { questions: question._id }
                });
            }
        }

        return successResponse(res, "Question created successfully", question);
    } catch (error) {
        next(error);
    }
};

export const bulkUploadQuestions = async (req, res, next) => {
    try {
        if (!req.file) {
            return errorResponse(res, 400, "Please upload an excel file");
        }

        const testId = req.body.testId || req.query.testId;
        const testType = req.body.testType || req.query.testType || 'normal';

        const questionsData = parseQuestionsExcel(req.file.buffer);
        const questions = await Question.insertMany(questionsData);

        if (testId) {
            const questionIds = questions.map(q => q._id);
            if (testType === 'daily') {
                await DailyTest.findByIdAndUpdate(testId, {
                    $push: { questions: { $each: questionIds } }
                });
            } else if (testType === 'live') {
                await LiveTest.findByIdAndUpdate(testId, {
                    $push: { questions: { $each: questionIds } }
                });
            } else {
                await Test.findByIdAndUpdate(testId, {
                    $push: { questions: { $each: questionIds } }
                });
            }
        }

        return successResponse(res, `${questions.length} questions uploaded successfully`, questions);
    } catch (error) {
        next(error);
    }
};

export const getQuestions = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const testId = req.params.id;

        // Try to find test in all three models
        let test = await Test.findById(testId)
            .populate({
                path: "questions",
                options: {
                    skip,
                    limit,
                    sort: { createdAt: -1 }
                }
            });

        if (!test) {
            test = await DailyTest.findById(testId)
                .populate({
                    path: "questions",
                    options: {
                        skip,
                        limit,
                        sort: { createdAt: -1 }
                    }
                });
        }

        

        if (!test) {
            test = await LiveTest.findById(testId)
                .populate({
                    path: "questions",
                    options: {
                        skip,
                        limit,
                        sort: { createdAt: -1 }
                    }
                });
        }

        if (!test) {
            return errorResponse(res, 404, "Test not found");
        }

        const total = test.questions.length;

        return successResponse(res, "Questions fetched successfully", test.questions, {
            total,
            page,
            limit
        });

    } catch (error) {
        next(error);
    }
};

export const updateQuestion = async (req, res, next) => {
    try {
        const question = await Question.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true,
        });
        if (!question) {
            return errorResponse(res, 404, "Question not found");
        }
        return successResponse(res, "Question updated successfully", question);
    } catch (error) {
        next(error);
    }
};

export const deleteQuestion = async (req, res, next) => {
    try {
        const question = await Question.findByIdAndDelete(req.params.id);
        if (!question) {
            return errorResponse(res, 404, "Question not found");
        }
        return successResponse(res, "Question deleted successfully");
    } catch (error) {
        next(error);
    }
};
