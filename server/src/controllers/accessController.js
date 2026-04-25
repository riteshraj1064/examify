import { AccessRequest } from "../models/AccessRequest.js";
import { User } from "../models/User.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import { sendNotificationToQueue } from "../utils/messageBroker.js";

const ADMIN_FRONTEND_URL = process.env.ADMIN_FRONTEND_URL || "http://localhost:3000";

// @desc    Request access to a module
// @route   POST /api/access/request
// @access  Private (Admin)
export const requestAccess = async (req, res) => {
    try {
        const { module } = req.body;
        if (!module) return errorResponse(res, 400, "Module name is required");

        // Check if a pending request already exists
        const existingRequest = await AccessRequest.findOne({
            user: req.user._id,
            module,
            status: "pending",
        });

        if (existingRequest) {
            return errorResponse(res, 400, "A pending request for this module already exists");
        }

        // Check if user already has access (unless SUPER_ADMIN, who doesn't need to request)
        if (req.user.role === "SUPER_ADMIN" || (req.user.permissions && req.user.permissions.includes(module))) {
            return errorResponse(res, 400, "You already have access to this module");
        }

        const accessRequest = await AccessRequest.create({
            user: req.user._id,
            module,
            status: "pending",
        });

        // NOTIFY SUPER ADMINS
        try {
            const superAdmins = await User.find({ role: "SUPER_ADMIN" });
            for (const admin of superAdmins) {
                await sendNotificationToQueue("email", {
                    to: admin.email,
                    subject: "New Access Request - LAM",
                    html: `
                        <div style="font-family: sans-serif; padding: 20px; color: #333;">
                            <h2 style="color: #f59e0b;">New Access Request</h2>
                            <p><strong>Admin:</strong> ${req.user.name} (${req.user.email})</p>
                            <p><strong>Requested Module:</strong> <span style="text-transform: uppercase;">${module}</span></p>
                            <p>A new access request has been submitted and is pending your review.</p>
                            <div style="margin-top: 20px;">
                                <a href="${ADMIN_FRONTEND_URL}/admin/access-requests" 
                                   style="background: #f59e0b; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
                                   Review Request
                                </a>
                            </div>
                        </div>
                    `
                });
            }
        } catch (emailErr) {
            console.error("Failed to queue super-admin notification:", emailErr);
        }

        return successResponse(res, "Access request submitted successfully", accessRequest);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// @desc    Get current user's access requests
// @route   GET /api/access/my-requests
// @access  Private (Admin)
export const getMyRequests = async (req, res) => {
    try {
        const requests = await AccessRequest.find({ user: req.user._id }).sort("-createdAt");
        return successResponse(res, "My requests retrieved", requests);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// @desc    Get all access requests
// @route   GET /api/access/requests
// @access  Private (Super Admin)
export const getAllRequests = async (req, res) => {
    try {
        const requests = await AccessRequest.find()
            .populate("user", "name email role avatar")
            .populate("reviewedBy", "name email")
            .sort("-createdAt");
        return successResponse(res, "All requests retrieved", requests);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// @desc    Approve an access request
// @route   PUT /api/access/requests/:id/approve
// @access  Private (Super Admin)
export const approveRequest = async (req, res) => {
    try {
        const { reviewComment } = req.body;
        
        const accessRequest = await AccessRequest.findById(req.params.id);
        if (!accessRequest) return errorResponse(res, 404, "Access request not found");

        if (accessRequest.status !== "pending") {
            return errorResponse(res, 400, `Request is already ${accessRequest.status}`);
        }

        accessRequest.status = "approved";
        accessRequest.reviewedBy = req.user._id;
        accessRequest.reviewComment = reviewComment || "";
        accessRequest.reviewedAt = new Date();
        await accessRequest.save();

        // Grant permission to user
        const user = await User.findById(accessRequest.user);
        if (user) {
            if (!user.permissions) user.permissions = [];
            if (!user.permissions.includes(accessRequest.module)) {
                user.permissions.push(accessRequest.module);
                await user.save();
            }

            // NOTIFY USER OF APPROVAL
            try {
                await sendNotificationToQueue("email", {
                    to: user.email,
                    subject: "Access Request Approved",
                    html: `
                        <div style="font-family: sans-serif; padding: 20px; color: #333;">
                            <h2 style="color: #10b981;">Access Approved!</h2>
                            <p>Hello ${user.name},</p>
                            <p>Your request for access to the <strong>${accessRequest.module.toUpperCase()}</strong> module has been <strong>approved</strong>.</p>
                            ${reviewComment ? `<p><strong>Comment:</strong> ${reviewComment}</p>` : ""}
                            <p>You can now access the module from your dashboard.</p>
                            <div style="margin-top: 20px;">
                                <a href="${ADMIN_FRONTEND_URL}/admin" 
                                   style="background: #10b981; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">
                                   Go to Dashboard
                                </a>
                            </div>
                        </div>
                    `
                });
            } catch (emailErr) {
                console.error("Failed to queue approval notification:", emailErr);
            }
        }

        return successResponse(res, "Access request approved successfully", accessRequest);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// @desc    Reject an access request
// @route   PUT /api/access/requests/:id/reject
// @access  Private (Super Admin)
export const rejectRequest = async (req, res) => {
    try {
        const { reviewComment } = req.body;
        
        const accessRequest = await AccessRequest.findById(req.params.id);
        if (!accessRequest) return errorResponse(res, 404, "Access request not found");

        if (accessRequest.status !== "pending") {
            return errorResponse(res, 400, `Request is already ${accessRequest.status}`);
        }

        accessRequest.status = "rejected";
        accessRequest.reviewedBy = req.user._id;
        accessRequest.reviewComment = reviewComment || "";
        accessRequest.reviewedAt = new Date();
        await accessRequest.save();

        // NOTIFY USER OF REJECTION
        try {
            const user = await User.findById(accessRequest.user);
            if (user) {
                await sendNotificationToQueue("email", {
                    to: user.email,
                    subject: "Access Request Update",
                    html: `
                        <div style="font-family: sans-serif; padding: 20px; color: #333;">
                            <h2 style="color: #ef4444;">Access Request Update</h2>
                            <p>Hello ${user.name},</p>
                            <p>Your request for access to the <strong>${accessRequest.module.toUpperCase()}</strong> module has been <strong>rejected</strong>.</p>
                            ${reviewComment ? `<p><strong>Comment:</strong> ${reviewComment}</p>` : ""}
                            <p>If you have any questions, please contact your Super Admin.</p>
                        </div>
                    `
                });
            }
        } catch (emailErr) {
            console.error("Failed to queue rejection notification:", emailErr);
        }

        return successResponse(res, "Access request rejected successfully", accessRequest);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// @desc    Get all admin users and their permissions
// @route   GET /api/access/admins
// @access  Private (Super Admin)
export const getAllAdmins = async (req, res) => {
    try {
        const admins = await User.find({ role: "ADMIN" })
            .select("-password")
            .sort("-createdAt");
        return successResponse(res, "Admins retrieved successfully", admins);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};

// @desc    Update an admin's permissions
// @route   PUT /api/access/admins/:id/permissions
// @access  Private (Super Admin)
export const updateAdminPermissions = async (req, res) => {
    try {
        const { id } = req.params;
        const { permissions } = req.body;

        if (!Array.isArray(permissions)) {
            return errorResponse(res, 400, "Permissions must be an array");
        }

        const user = await User.findById(id);
        if (!user) return errorResponse(res, 404, "User not found");
        if (user.role !== "ADMIN") return errorResponse(res, 400, "Can only update permissions for ADMIN users");

        user.permissions = permissions;
        await user.save();

        // NOTIFY USER OF PERMISSION UPDATE
        try {
            await sendNotificationToQueue("email", {
                to: user.email,
                subject: "Permissions Updated",
                html: `
                    <div style="font-family: sans-serif; padding: 20px; color: #333;">
                        <h2 style="color: #3b82f6;">Permissions Updated</h2>
                        <p>Hello ${user.name},</p>
                        <p>Your administrative permissions have been updated by a Super Admin.</p>
                        <p><strong>Your current allowed modules:</strong></p>
                        <ul style="background: #f3f4f6; padding: 15px 30px; border-radius: 8px;">
                            ${permissions.length > 0 
                                ? permissions.map(m => `<li style="text-transform: capitalize; margin-bottom: 5px;">${m}</li>`).join("") 
                                : "<li>None</li>"}
                        </ul>
                        <p>Please refresh your dashboard to see the changes.</p>
                    </div>
                `
            });
        } catch (emailErr) {
            console.error("Failed to queue update notification:", emailErr);
        }

        return successResponse(res, "Permissions updated successfully", user);
    } catch (error) {
        return errorResponse(res, 500, "Server Error", error);
    }
};
