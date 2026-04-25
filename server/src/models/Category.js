import mongoose from "mongoose";

const { Schema, model } = mongoose;

const CategorySchema = new Schema(
    {
        name: { type: String, required: true },
        slug: { type: String, unique: true },
        icon: String,
        description: String,
    },
    { timestamps: true }
);

export const Category = model("Category", CategorySchema);
