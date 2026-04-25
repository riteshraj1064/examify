import mongoose from "mongoose";

const { Schema, model } = mongoose;

const SubjectSchema = new Schema(
    {
        name: String,
        slug: String,
    },
    { timestamps: true }
);

export const Subject = model("Subject", SubjectSchema);
