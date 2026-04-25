import { StudyMaterial } from "../models/StudyMaterial.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";

export const createStudyMaterial = async (req, res, next) => {
    try {
        const material = await StudyMaterial.create(req.body);
        return successResponse(res, "Study material created successfully", material);
    } catch (error) {
        next(error);
    }
};

export const getStudyMaterials = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = {};
        if (req.query.testSeries) filter.testSeries = req.query.testSeries;
        if (req.query.type) filter.type = req.query.type;
        if (req.query.isPremium !== undefined) filter.isPremium = req.query.isPremium === 'true';

        // Parallel query + count for speed
        const [materials, total] = await Promise.all([
            StudyMaterial.find(filter, {
                title: 1, description: 1, type: 1, url: 1, thumbnail: 1,
                isPremium: 1, downloads: 1, views: 1, createdAt: 1, testSeries: 1
            })
                .skip(skip)
                .limit(limit)
                .sort({ createdAt: -1 })
                .lean(),
            StudyMaterial.countDocuments(filter),
        ]);

        return successResponse(res, "Study materials fetched successfully", materials, {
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

export const updateStudyMaterial = async (req, res, next) => {
    try {
        const material = await StudyMaterial.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true,
        });
        if (!material) {
            return errorResponse(res, 404, "Study material not found");
        }
        return successResponse(res, "Study material updated successfully", material);
    } catch (error) {
        next(error);
    }
};

export const deleteStudyMaterial = async (req, res, next) => {
    try {
        const material = await StudyMaterial.findByIdAndDelete(req.params.id);
        if (!material) {
            return errorResponse(res, 404, "Study material not found");
        }
        return successResponse(res, "Study material deleted successfully");
    } catch (error) {
        next(error);
    }
};
