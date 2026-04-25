import mongoose from "mongoose";

const { Schema, model } = mongoose;

const StudyMaterialSchema = new Schema(
    {
        title: { type: String, required: true },
        description: { type: String, required: true },
        type: { type: String, enum: ["PDF", "VIDEO", "ARTICLE", "NOTES"] },
        url: { type: String, required: true },
        thumbnail: { type: String, required: true },
        testSeries: { type: Schema.Types.ObjectId, ref: "TestSeries", index: true },
        isPremium: { type: Boolean, required: true },
        downloads: { type: Number, default: 0 },
        views: { type: Number, default: 0 },
    },
    { timestamps: true }
);

export const StudyMaterial = model("StudyMaterial", StudyMaterialSchema);
