import { errorResponse } from "../utils/apiResponse.js";

export const admin = (req, res, next) => {
    if (req.user && (req.user.role === "ADMIN" || req.user.role === "SUPER_ADMIN")) {
        next();
    } else {
        return errorResponse(res, 403, "Not authorized as an admin");
    }
};
