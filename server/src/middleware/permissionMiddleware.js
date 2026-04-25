import { errorResponse } from "../utils/apiResponse.js";

/**
 * Ensures the user has the required permission for a given module.
 * SUPER_ADMIN role bypasses all permission checks.
 */
export const requirePermission = (moduleName) => {
    return (req, res, next) => {
        if (!req.user) {
            return errorResponse(res, 401, "Not authorized, no user found");
        }

        if (req.user.role === "SUPER_ADMIN") {
            return next();
        }

        if (req.user.role === "ADMIN") {
            const hasPermission = req.user.permissions && req.user.permissions.includes(moduleName);
            if (hasPermission) {
                return next();
            }
            // Return 403 with a specific metadata flag for LAM handling
            return res.status(403).json({
                success: false,
                message: "Access denied. You do not have permission for this module.",
                metadata: {
                    errorType: "LAM_PERMISSION_DENIED",
                    module: moduleName
                }
            });
        }

        return errorResponse(res, 403, "Not authorized to access this route");
    };
};
