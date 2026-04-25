import { v2 as cloudinary } from "cloudinary";
import { SupportTicket } from "../models/SupportTicket.js";
import { TicketMessage } from "../models/TicketMessage.js";
import { FAQ } from "../models/FAQ.js";
import { QuestionReport } from "../models/QuestionReport.js";
import { Question } from "../models/Question.js";
import { Test } from "../models/Test.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();



cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});



// ─────────────────────────────────────────────────────────────────
// UPLOAD
// ─────────────────────────────────────────────────────────────────
/**
 * POST /api/support/upload
 * Upload a single file to Cloudinary
 */
export const uploadFile = async (req, res, next) => {
    try {
        const { base64, fileName } = req.body;
        
        if (!base64 || !fileName) {
            return errorResponse(res, 400, "base64 data and fileName are required");
        }
        
        // Validate base64 size (max 50MB)
        const maxSizeBytes = 50 * 1024 * 1024;
        if (base64.length > maxSizeBytes) {
            return errorResponse(res, 413, `File too large. Maximum size is 50MB. Current size: ${(base64.length / 1024 / 1024).toFixed(2)}MB`);
        }
        
        // Validate base64 format (should be data URI or raw base64)
        if (!base64.includes('base64,') && !/^[A-Za-z0-9+/=]+$/.test(base64.slice(0, 50))) {
            return errorResponse(res, 400, "Invalid base64 format");
        }
        
        console.log(`[UPLOAD] Starting upload for: ${fileName}, Size: ${(base64.length / 1024 / 1024).toFixed(2)}MB`);
        
        try {
            const result = await cloudinary.uploader.upload(base64, {
                folder: "support_attachments",
                resource_type: "auto",
                use_filename: true,
                unique_filename: true,
                timeout: 120000, // 120 second timeout
                max_file_size: 52428800, // 50MB
            });
            
            if (!result || !result.secure_url || !result.public_id) {
                console.error("[UPLOAD] Cloudinary returned invalid response:", result);
                return errorResponse(res, 500, "Cloudinary upload failed - invalid response");
            }
            
            console.log(`[UPLOAD] Success: ${fileName} -> ${result.public_id}`);
            
            return successResponse(res, "File uploaded", {
                url: result.secure_url,
                publicId: result.public_id,
                name: fileName,
            });
        } catch (cloudinaryError) {
            console.error("[UPLOAD] Cloudinary error:", {
                message: cloudinaryError.message,
                code: cloudinaryError.http_code,
                name: cloudinaryError.name,
            });
            
            let errorMsg = "File upload failed";
            if (cloudinaryError.message?.includes("Timeout") || cloudinaryError.name === "TimeoutError") {
                errorMsg = "Upload timeout. The file is too large or your connection is slow. Please try a smaller file or check your connection.";
            } else if (cloudinaryError.message?.includes("size") || cloudinaryError.message?.includes("too large")) {
                errorMsg = "File is too large. Try a file smaller than 50MB.";
            }
            
            return errorResponse(res, 500, errorMsg);
        }
    } catch (error) {
        console.error("[UPLOAD] Endpoint error:", error);
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// USER — TICKETS
// ─────────────────────────────────────────────────────────────────
/**
 * POST /api/support/ticket
 */
export const createTicket = async (req, res, next) => {
    try {
        const { subject, description, category, priority, attachments } = req.body;
        if (!subject || !description) {
            return errorResponse(res, 400, "subject and description are required");
        }
        const ticket = await SupportTicket.create({
            user: req.user._id,
            subject,
            description,
            category: category || "other",
            priority: priority || "low",
            attachments: attachments || [],
        });

        // Emit to admin channel via socket (attached to req.app)
        const io = req.app.get("io");
        if (io) io.to("admin_room").emit("new_ticket", { ticket });

        return successResponse(res, "Support ticket created", ticket, undefined, 201);
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/support/my-tickets
 */
export const getMyTickets = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = { user: req.user._id };
        if (req.query.status) filter.status = req.query.status;

        const [tickets, total] = await Promise.all([
            SupportTicket.find(filter)
                .select("ticketId subject category priority status lastMessageAt createdAt")
                .sort({ lastMessageAt: -1 })
                .skip(skip).limit(limit).lean(),
            SupportTicket.countDocuments(filter),
        ]);
        return successResponse(res, "Tickets fetched", tickets, {
            total, page, limit, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/support/ticket/:id
 */
export const getTicketById = async (req, res, next) => {
    try {
        const ticket = await SupportTicket.findOne({ _id: req.params.id, user: req.user._id })
            .populate("assignedTo", "name email")
            .lean();
        if (!ticket) return errorResponse(res, 404, "Ticket not found");

        const messages = await TicketMessage.find({ ticket: ticket._id })
            .populate("sender", "name email avatar")
            .sort({ createdAt: 1 }).lean();
        return successResponse(res, "Ticket fetched", { ticket, messages });
    } catch (error) {
        next(error);
    }
};

/**
 * POST /api/support/ticket/:id/message
 */
export const sendMessage = async (req, res, next) => {
    try {
        const { message, attachments } = req.body;
        
        // Validate input
        const messageText = message ? String(message).trim() : '';
        const attachmentsList = Array.isArray(attachments) ? attachments : [];
        
        if (!messageText && attachmentsList.length === 0) {
            return errorResponse(res, 400, "Message or attachment is required");
        }
        
        // Validate attachments structure if present
        if (attachmentsList.length > 0) {
            for (let att of attachmentsList) {
                if (!att.url || !att.name) {
                    return errorResponse(res, 400, "Each attachment must have url and name");
                }
            }
        }
        
        const ticket = await SupportTicket.findOne({ _id: req.params.id, user: req.user._id });
        if (!ticket) return errorResponse(res, 404, "Ticket not found");

        try {
            const msg = await TicketMessage.create({
                ticket: ticket._id,
                senderType: "user",
                sender: req.user._id,
                message: messageText,
                attachments: attachmentsList,
            });

            await SupportTicket.findByIdAndUpdate(ticket._id, { lastMessageAt: Date.now() });

            const populated = await msg.populate("sender", "name email avatar");
            
            const io = req.app.get("io");
            if (io) {
                io.to(`ticket_${ticket._id}`).emit("new_message", populated);
                io.to("admin_room").emit("ticket_message", { ticketId: ticket._id, msg: populated });
            }

            return successResponse(res, "Message sent", populated, undefined, 201);
        } catch (dbError) {
            console.error("Database error creating message:", dbError);
            return errorResponse(res, 500, `Failed to save message: ${dbError.message}`);
        }
    } catch (error) {
        console.error("Send message endpoint error:", error);
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// USER — FAQ
// ─────────────────────────────────────────────────────────────────
/**
 * GET /api/support/faq
 */
export const getFAQs = async (req, res, next) => {
    try {
        const filter = { isActive: true };
        if (req.query.category) filter.category = req.query.category;
        if (req.query.q) {
            filter.$or = [
                { question: { $regex: req.query.q, $options: "i" } },
                { answer: { $regex: req.query.q, $options: "i" } },
            ];
        }
        const faqs = await FAQ.find(filter).sort({ views: -1 }).lean();
        return successResponse(res, "FAQs fetched", faqs);
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// USER — QUESTION REPORT
// ─────────────────────────────────────────────────────────────────
/**
 * POST /api/support/question-report
 */
export const createQuestionReport = async (req, res, next) => {
    try {
        const { questionId, testId, issueType, description } = req.body;
        
        console.log("[REPORT] Request body:", { questionId, testId, issueType, description });
        
        // Validate required fields
        if (!questionId || !testId || !issueType) {
            return errorResponse(res, 400, "questionId, testId, and issueType are required");
        }
        
        // Validate issueType enum
        const validIssueTypes = ["wrong_answer", "typo", "duplicate", "missing_option", "other"];
        if (!validIssueTypes.includes(issueType)) {
            return errorResponse(res, 400, `Invalid issueType. Must be one of: ${validIssueTypes.join(", ")}`);
        }
        
        // Validate that IDs are valid MongoDB ObjectIds
        if (!mongoose.Types.ObjectId.isValid(questionId)) {
            console.error("[REPORT] Invalid questionId format:", questionId);
            return errorResponse(res, 400, "Invalid questionId format");
        }
        
        if (!mongoose.Types.ObjectId.isValid(testId)) {
            console.error("[REPORT] Invalid testId format:", testId);
            return errorResponse(res, 400, "Invalid testId format");
        }
        
        // Check if question exists
        const question = await Question.findById(questionId).select("_id questionText").lean();
        if (!question) {
            console.error("[REPORT] Question not found:", questionId);
            return errorResponse(res, 404, "Question not found. Please check the question ID.");
        }
        
        // Check if test exists
        const test = await Test.findById(testId).select("_id title").lean();
        if (!test) {
            console.error("[REPORT] Test not found:", testId);
            return errorResponse(res, 404, "Test not found. Please check the test ID.");
        }
        
        // Check if user has already reported this question in this test
        const existingReport = await QuestionReport.findOne({
            question: questionId,
            test: testId,
            user: req.user._id,
            status: { $ne: "rejected" }
        });
        
        if (existingReport) {
            console.warn("[REPORT] Duplicate report attempt:", { questionId, testId, userId: req.user._id });
            return errorResponse(res, 409, "You have already reported this question. Thank you!");
        }
        
        // Create the report
        const report = await QuestionReport.create({
            question: questionId,
            test: testId,
            user: req.user._id,
            issueType,
            description: description || "",
        });
        
        console.log("[REPORT] Report created successfully:", report._id);
        
        // Fetch the populated report
        const populatedReport = await QuestionReport.findById(report._id)
            .populate({ path: "question", select: "questionText" })
            .populate({ path: "test", select: "title" })
            .populate({ path: "user", select: "name email" });
        
        return successResponse(res, "Question report submitted", populatedReport, undefined, 201);
    } catch (error) {
        console.error("[REPORT] Error:", error);
        next(error);
    }
};

/**
 * GET /api/support/my-reports
 * Get all question reports by the current user
 */
export const getMyReports = async (req, res, next) => {
    try {
        const reports = await QuestionReport.find({ user: req.user._id })
            .populate({ path: "question", select: "questionText" })
            .populate({ path: "test", select: "title" })
            .populate({ path: "user", select: "name email" })
            .sort({ createdAt: -1 })
            .limit(20)
            .lean();
        
        console.log("[REPORT] Fetched", reports.length, "reports for user:", req.user._id);
        return successResponse(res, "Reports fetched", reports);
    } catch (error) {
        console.error("[REPORT] Error fetching reports:", error);
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// ADMIN — TICKETS
// ─────────────────────────────────────────────────────────────────
/**
 * GET /api/admin/support/tickets
 */
export const adminGetTickets = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = {};
        if (req.query.status) filter.status = req.query.status;
        if (req.query.category) filter.category = req.query.category;
        if (req.query.priority) filter.priority = req.query.priority;
        if (req.query.search) {
            filter.$or = [
                { subject: { $regex: req.query.search, $options: "i" } },
                { ticketId: { $regex: req.query.search, $options: "i" } },
            ];
        }
        if (req.query.from || req.query.to) {
            filter.createdAt = {};
            if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
            if (req.query.to) filter.createdAt.$lte = new Date(req.query.to);
        }

        const [tickets, total] = await Promise.all([
            SupportTicket.find(filter)
                .populate("user", "name email")
                .populate("assignedTo", "name email")
                .sort({ lastMessageAt: -1 })
                .skip(skip).limit(limit).lean(),
            SupportTicket.countDocuments(filter),
        ]);
        return successResponse(res, "Tickets fetched", tickets, {
            total, page, limit, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/admin/support/ticket/:id
 */
export const adminGetTicket = async (req, res, next) => {
    try {
        const ticket = await SupportTicket.findById(req.params.id)
            .populate("user", "name email avatar createdAt")
            .populate("assignedTo", "name email").lean();
        if (!ticket) return errorResponse(res, 404, "Ticket not found");

        const messages = await TicketMessage.find({ ticket: req.params.id })
            .populate("sender", "name email avatar")
            .sort({ createdAt: 1 }).lean();
        return successResponse(res, "Ticket fetched", { ticket, messages });
    } catch (error) {
        next(error);
    }
};

/**
 * POST /api/admin/support/ticket/:id/reply
 */
export const adminReplyTicket = async (req, res, next) => {
    try {
        const { message, attachments } = req.body;
        
        // Validate input
        const messageText = message ? String(message).trim() : '';
        const attachmentsList = Array.isArray(attachments) ? attachments : [];
        
        if (!messageText && attachmentsList.length === 0) {
            return errorResponse(res, 400, "Message or attachment is required");
        }
        
        // Validate attachments structure if present
        if (attachmentsList.length > 0) {
            for (let att of attachmentsList) {
                if (!att.url || !att.name) {
                    return errorResponse(res, 400, "Each attachment must have url and name");
                }
            }
        }

        const ticket = await SupportTicket.findById(req.params.id);
        if (!ticket) return errorResponse(res, 404, "Ticket not found");

        try {
            const msg = await TicketMessage.create({
                ticket: ticket._id,
                senderType: "admin",
                sender: req.user._id,
                message: messageText,
                attachments: attachmentsList,
            });
            
            await SupportTicket.findByIdAndUpdate(ticket._id, {
                status: "in_progress",
                lastMessageAt: Date.now()
            });

            const populated = await msg.populate("sender", "name email avatar");
            
            const io = req.app.get("io");
            if (io) {
                io.to(`ticket_${ticket._id}`).emit("new_message", populated);
                io.to("admin_room").emit("ticket_message", { ticketId: ticket._id, msg: populated });
            }

            return successResponse(res, "Reply sent", populated, undefined, 201);
        } catch (dbError) {
            console.error("Database error creating admin reply:", dbError);
            return errorResponse(res, 500, `Failed to save reply: ${dbError.message}`);
        }
    } catch (error) {
        console.error("Admin reply endpoint error:", error);
        next(error);
    }
};

/**
 * PATCH /api/admin/support/ticket/:id/status
 */
export const adminUpdateStatus = async (req, res, next) => {
    try {
        const { status } = req.body;
        const allowed = ["open", "in_progress", "resolved", "closed"];
        if (!allowed.includes(status)) return errorResponse(res, 400, "Invalid status");

        const ticket = await SupportTicket.findByIdAndUpdate(req.params.id, { status }, { new: true });
        if (!ticket) return errorResponse(res, 404, "Ticket not found");

        const io = req.app.get("io");
        if (io) io.to(`ticket_${ticket._id}`).emit("status_changed", { status });

        return successResponse(res, "Status updated", ticket);
    } catch (error) {
        next(error);
    }
};

/**
 * PATCH /api/admin/support/ticket/:id/assign
 */
export const adminAssignTicket = async (req, res, next) => {
    try {
        const { adminId } = req.body;
        if (!mongoose.Types.ObjectId.isValid(adminId)) return errorResponse(res, 400, "Invalid adminId");

        const ticket = await SupportTicket.findByIdAndUpdate(
            req.params.id,
            { assignedTo: adminId, status: "in_progress" },
            { new: true }
        ).populate("assignedTo", "name email");
        if (!ticket) return errorResponse(res, 404, "Ticket not found");
        return successResponse(res, "Ticket assigned", ticket);
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────
// ADMIN — FAQ CRUD
// ─────────────────────────────────────────────────────────────────
export const adminCreateFAQ = async (req, res, next) => {
    try {
        const { question, answer, category } = req.body;
        if (!question || !answer) return errorResponse(res, 400, "question and answer required");
        const faq = await FAQ.create({ question, answer, category });
        return successResponse(res, "FAQ created", faq, undefined, 201);
    } catch (error) { next(error); }
};

export const adminGetFAQs = async (req, res, next) => {
    try {
        const faqs = await FAQ.find().sort({ createdAt: -1 }).lean();
        return successResponse(res, "FAQs fetched", faqs);
    } catch (error) { next(error); }
};

export const adminUpdateFAQ = async (req, res, next) => {
    try {
        const faq = await FAQ.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!faq) return errorResponse(res, 404, "FAQ not found");
        return successResponse(res, "FAQ updated", faq);
    } catch (error) { next(error); }
};

export const adminDeleteFAQ = async (req, res, next) => {
    try {
        const faq = await FAQ.findByIdAndDelete(req.params.id);
        if (!faq) return errorResponse(res, 404, "FAQ not found");
        return successResponse(res, "FAQ deleted");
    } catch (error) { next(error); }
};

// ─────────────────────────────────────────────────────────────────
// ADMIN — QUESTION REPORTS
// ─────────────────────────────────────────────────────────────────
export const adminGetReports = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = {};
        if (req.query.status) filter.status = req.query.status;

        const [reports, total] = await Promise.all([
            QuestionReport.find(filter)
                .populate("user", "name email")
                .populate("question", "questionText")
                .populate("test", "title")
                .sort({ createdAt: -1 })
                .skip(skip).limit(limit).lean(),
            QuestionReport.countDocuments(filter),
        ]);
        return successResponse(res, "Reports fetched", reports, {
            total, page, limit, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total,
        });
    } catch (error) { next(error); }
};

export const adminUpdateReport = async (req, res, next) => {
    try {
        const { status } = req.body;
        const report = await QuestionReport.findByIdAndUpdate(req.params.id, { status }, { new: true });
        if (!report) return errorResponse(res, 404, "Report not found");
        return successResponse(res, "Report updated", report);
    } catch (error) { next(error); }
};

// ─────────────────────────────────────────────────────────────────
// ADMIN — ANALYTICS
// ─────────────────────────────────────────────────────────────────
export const adminGetAnalytics = async (req, res, next) => {
    try {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

        const [
            totalTickets, openTickets, inProgressTickets, resolvedTickets,
            ticketsByCategory, ticketsByPriority, ticketsPerDay
        ] = await Promise.all([
            SupportTicket.countDocuments(),
            SupportTicket.countDocuments({ status: "open" }),
            SupportTicket.countDocuments({ status: "in_progress" }),
            SupportTicket.countDocuments({ status: "resolved" }),
            SupportTicket.aggregate([
                { $group: { _id: "$category", count: { $sum: 1 } } },
                { $sort: { count: -1 } }
            ]),
            SupportTicket.aggregate([
                { $group: { _id: "$priority", count: { $sum: 1 } } }
            ]),
            SupportTicket.aggregate([
                { $match: { createdAt: { $gte: thirtyDaysAgo } } },
                {
                    $group: {
                        _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
                        count: { $sum: 1 }
                    }
                },
                { $sort: { "_id": 1 } }
            ]),
        ]);

        return successResponse(res, "Analytics fetched", {
            totalTickets,
            openTickets,
            inProgressTickets,
            resolvedTickets,
            closedTickets: totalTickets - openTickets - inProgressTickets - resolvedTickets,
            ticketsByCategory,
            ticketsByPriority,
            ticketsPerDay,
        });
    } catch (error) { next(error); }
};
