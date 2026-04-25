import { Category } from "../models/Category.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";

export const createCategory = async (req, res, next) => {
    try {
        const category = await Category.create(req.body);
        return successResponse(res, "Category created successfully", category);
    } catch (error) {
        next(error);
    }
};

export const getCategories = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = {};
        if (req.query.search) {
            filter.name = { $regex: req.query.search, $options: "i" };
        }

        const categories = await Category.find(filter)
            .skip(skip)
            .limit(limit)
            .sort({ createdAt: -1 });

        const total = await Category.countDocuments(filter);

        return successResponse(res, "Categories fetched successfully", categories, {
            total,
            page,
            limit,
        });
    } catch (error) {
        next(error);
    }
};

export const updateCategory = async (req, res, next) => {
    try {
        const category = await Category.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true,
        });
        if (!category) {
            return errorResponse(res, 404, "Category not found");
        }
        return successResponse(res, "Category updated successfully", category);
    } catch (error) {
        next(error);
    }
};

export const deleteCategory = async (req, res, next) => {
    try {
        const category = await Category.findByIdAndDelete(req.params.id);
        if (!category) {
            return errorResponse(res, 404, "Category not found");
        }
        return successResponse(res, "Category deleted successfully");
    } catch (error) {
        next(error);
    }
};
