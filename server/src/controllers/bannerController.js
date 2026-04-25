import { Banner } from "../models/Banner.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";
import { v2 as cloudinary } from "cloudinary";

// ─────────────────────────────────────────────────────────────────
// ADMIN: CREATE BANNER
// ─────────────────────────────────────────────────────────────────
export const createBanner = async (req, res, next) => {
    try {
        const { title, imageBase64, redirectUrl, externalLink } = req.body;

        if (!title || !imageBase64 || !redirectUrl) {
            return errorResponse(res, 400, "Title, imageBase64, and redirectUrl are required.");
        }

        // Upload to Cloudinary
        let uploadResult;
        try {
            uploadResult = await cloudinary.uploader.upload(imageBase64, {
                folder: "banners",
                resource_type: "image",
            });
        } catch (error) {
            return errorResponse(res, 500, "Image upload failed");
        }

        const banner = await Banner.create({
            title,
            image: uploadResult.secure_url,
            publicId: uploadResult.public_id,
            redirectUrl,
            externalLink: !!externalLink,
            isActive: true,
        });

        return successResponse(res, "Banner created successfully", banner, undefined, 201);
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// ADMIN: GET ALL BANNERS
// ─────────────────────────────────────────────────────────────────
export const adminGetBanners = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);

        const [banners, total] = await Promise.all([
            Banner.find().sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
            Banner.countDocuments(),
        ]);

        return successResponse(res, "Banners fetched", banners, {
            total, page, limit, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total,
        });
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// ADMIN: UPDATE BANNER
// ─────────────────────────────────────────────────────────────────
export const updateBanner = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { title, redirectUrl, externalLink, isActive, imageBase64 } = req.body;

        const banner = await Banner.findById(id);
        if (!banner) return errorResponse(res, 404, "Banner not found");

        let updateData = {
            title: title ?? banner.title,
            redirectUrl: redirectUrl ?? banner.redirectUrl,
            externalLink: externalLink ?? banner.externalLink,
            isActive: isActive ?? banner.isActive,
        };

        // If a new image is provided, upload it and delete the old one
        if (imageBase64) {
            try {
                // Delete old image
                if (banner.publicId) {
                    await cloudinary.uploader.destroy(banner.publicId);
                }
                // Upload new image
                const uploadResult = await cloudinary.uploader.upload(imageBase64, {
                    folder: "banners",
                    resource_type: "image",
                });
                updateData.image = uploadResult.secure_url;
                updateData.publicId = uploadResult.public_id;
            } catch (error) {
                return errorResponse(res, 500, "Image replacement failed");
            }
        }

        const updatedBanner = await Banner.findByIdAndUpdate(id, updateData, { new: true });
        return successResponse(res, "Banner updated", updatedBanner);
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// ADMIN: DELETE BANNER
// ─────────────────────────────────────────────────────────────────
export const deleteBanner = async (req, res, next) => {
    try {
        const { id } = req.params;
        const banner = await Banner.findById(id);
        if (!banner) return errorResponse(res, 404, "Banner not found");

        if (banner.publicId) {
            await cloudinary.uploader.destroy(banner.publicId).catch(() => {});
        }

        await Banner.findByIdAndDelete(id);
        return successResponse(res, "Banner deleted");
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// PUBLIC/MOBILE: GET ACTIVE BANNERS
// ─────────────────────────────────────────────────────────────────
export const getActiveBanners = async (req, res, next) => {
    try {
        const banners = await Banner.find({ isActive: true }).sort({ createdAt: -1 }).lean();
        return successResponse(res, "Active banners fetched", banners);
    } catch (error) {
        next(error);
    }
};
