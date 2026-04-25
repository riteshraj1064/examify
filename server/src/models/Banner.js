import mongoose from "mongoose";

const bannerSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: [true, "Banner title is required"],
            trim: true,
        },
        image: {
            type: String,
            required: [true, "Banner image is required"],
        },
        publicId: {
            type: String,
            required: [true, "Cloudinary public ID is required"],
        },
        redirectUrl: {
            type: String,
            required: [true, "Redirect URL is required"],
            trim: true,
        },
        externalLink: {
            type: Boolean,
            default: false,
        },
        isActive: {
            type: Boolean,
            default: true,
        },
    },
    { timestamps: true }
);

export const Banner = mongoose.model("Banner", bannerSchema);
