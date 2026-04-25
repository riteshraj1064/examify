import mongoose from "mongoose";

const { Schema, model } = mongoose;

const TestCategorySchema = new Schema(
    {
        name: String,
        type: {
            type: String,
            enum: ["FULL_TEST", "SUBJECT_TEST", "PYP", "CHAPTER_TEST", "MINI_TEST"],
            required: true,
        },
        testSeries: { type: Schema.Types.ObjectId, ref: "TestSeries", index: true },
        description: String,
        order: Number,
    },
    { timestamps: true }
);

export const TestCategory = model("TestCategory", TestCategorySchema);
