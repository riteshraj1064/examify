import mongoose from "mongoose";

const { Schema, model } = mongoose;

const PlanSchema = new Schema(
    {
        name: { type: String, required: true }, // e.g., "Monthly Basic", "Yearly Premium"
        durationInDays: { type: Number, required: true },
        price: { type: Number, required: true },
        originalPrice: { type: Number }, // To show strikethrough price if discounted
        isActive: { type: Boolean, default: true },
        features: [{ type: String }], // Array of strings detailing the features
        displayOrder: { type: Number, default: 0 } // Useful for UI sorting
    },
    { timestamps: true }
);

export const Plan = model("Plan", PlanSchema);
