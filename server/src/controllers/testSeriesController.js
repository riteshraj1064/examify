import { TestSeries } from "../models/TestSeries.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";

export const createTestSeries = async (req, res, next) => {
    try {
        const testSeries = await TestSeries.create(req.body);
        return successResponse(res, "Test series created successfully", testSeries);
    } catch (error) {
        next(error);
    }
};

export const getTestSeriesById = async (req, res, next) => {
    try {
        const series = await TestSeries.findById(req.params.id)
            .populate('category', 'name')
            .lean();
        if (!series) return errorResponse(res, 404, 'Test series not found');
        return successResponse(res, 'Test series fetched successfully', series);
    } catch (error) {
        next(error);
    }
};

export const getTestSeries = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = {};
        if (req.query.category) filter.category = req.query.category;
        if (req.query.difficulty) filter.difficulty = req.query.difficulty;
        if (req.query.isPremium !== undefined) filter.isPremium = req.query.isPremium === 'true';
        if (req.query.search) {
            filter.title = { $regex: req.query.search, $options: 'i' };
        }

        // Run count and query in parallel for speed
        const [series, total] = await Promise.all([
            TestSeries.find(filter, {
                title: 1, slug: 1, icon: 1, difficulty: 1, isPremium: 1,
                estimatedHours: 1, totalTests: 1, category: 1, createdAt: 1, description: 1
            })
                .populate('category', 'name')
                .skip(skip)
                .limit(limit)
                .sort({ createdAt: -1 })
                .lean(),
            TestSeries.countDocuments(filter),
        ]);

        return successResponse(res, 'Test series fetched successfully', series, {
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

export const updateTestSeries = async (req, res, next) => {
    try {
        const testSeries = await TestSeries.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true,
        });
        if (!testSeries) {
            return errorResponse(res, 404, "Test series not found");
        }
        return successResponse(res, "Test series updated successfully", testSeries);
    } catch (error) {
        next(error);
    }
};

export const deleteTestSeries = async (req, res, next) => {
    try {
        const testSeries = await TestSeries.findByIdAndDelete(req.params.id);
        if (!testSeries) {
            return errorResponse(res, 404, "Test series not found");
        }
        return successResponse(res, "Test series deleted successfully");
    } catch (error) {
        next(error);
    }
};
