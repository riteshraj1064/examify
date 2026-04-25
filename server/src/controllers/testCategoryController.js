import { TestCategory } from "../models/TestCategory.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";

export const createTestCategory = async (req, res, next) => {
    try {
        const testCategory = await TestCategory.create(req.body);
        return successResponse(res, "Test category created successfully", testCategory);
    } catch (error) {
        next(error);
    }
};

export const getTestCategories = async (req, res, next) => {
    try {
        const filter = {};
        if (req.params.id) filter.testSeries = req.params.id;

        // Fetch all categories for a series (no pagination needed — usually small set)
        const [categories, total] = await Promise.all([
            TestCategory.find(filter, { name: 1, type: 1, description: 1, order: 1, testSeries: 1 })
                .sort({ order: 1 })
                .lean(),
            TestCategory.countDocuments(filter),
        ]);

        return successResponse(res, 'Test categories fetched successfully', categories, { total });
    } catch (error) {
        next(error);
    }
};

export const updateTestCategory = async (req, res, next) => {
    try {
        const testCategory = await TestCategory.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true,
        });
        if (!testCategory) {
            return errorResponse(res, 404, "Test category not found");
        }
        return successResponse(res, "Test category updated successfully", testCategory);
    } catch (error) {
        next(error);
    }
};

export const deleteTestCategory = async (req, res, next) => {
    try {
        const testCategory = await TestCategory.findByIdAndDelete(req.params.id);
        if (!testCategory) {
            return errorResponse(res, 404, "Test category not found");
        }
        return successResponse(res, "Test category deleted successfully");
    } catch (error) {
        next(error);
    }
};
