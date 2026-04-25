import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/my-dream";

export const connectDB = async () => {
    try {
        await mongoose.connect(MONGODB_URI);
        console.log("✅ MongoDB connected from Notification Server");
    } catch (error) {
        console.error("❌ MongoDB connection error (Notification Server):", error.message);
        // Don't exit on connection failure - notification server can queue locally
        console.warn("Continuing without DB - token removal will not work until connection is restored");
    }
};

export const disconnectDB = async () => {
    try {
        await mongoose.disconnect();
        console.log("✅ MongoDB disconnected");
    } catch (error) {
        console.error("❌ Error disconnecting from MongoDB:", error.message);
    }
};

export default mongoose;
