import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { errorResponse } from "../utils/apiResponse.js";

export const protect = async (req, res, next) => {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
        token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
        return errorResponse(res, 401, "Not authorized to access this route");
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = await User.findById(decoded.id);

        if (req.user) {
            // Update last active timestamp (fire and forget to avoid blocking)
            User.findByIdAndUpdate(req.user._id, { lastActiveAt: new Date() }).exec().catch(err => console.error("Error updating lastActiveAt:", err));
        }

        next();
    } catch (err) {
        return errorResponse(res, 401, "Not authorized to access this route");
    }
};
