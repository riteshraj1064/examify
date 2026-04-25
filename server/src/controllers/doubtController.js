import { Doubt } from "../models/Doubt.js";
import { Answer } from "../models/Answer.js";
import { Comment } from "../models/Comment.js";
import { DoubtVote } from "../models/DoubtVote.js";
import { DoubtFollow } from "../models/DoubtFollow.js";
import { TestAttempt } from "../models/TestAttempt.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import getPagination from "../utils/pagination.js";
import mongoose from "mongoose";

// ─── Helper ────────────────────────────────────────────────────────────────────
const populateAnswers = async (doubtId, userId) => {
    const answers = await Answer.find({ doubt: doubtId })
        .populate("user", "name email avatar")
        .sort({ isPinned: -1, isOfficial: -1, upvotesCount: -1, createdAt: 1 })
        .lean();

    // For each answer, load comments and whether the user voted
    const answerIds = answers.map((a) => a._id);
    const [myVotes, comments] = await Promise.all([
        userId ? DoubtVote.find({ user: userId, answer: { $in: answerIds } }).lean() : [],
        Comment.find({ answer: { $in: answerIds } })
            .populate("user", "name avatar")
            .sort({ createdAt: 1 })
            .lean(),
    ]);

    const votedSet = new Set(myVotes.map((v) => String(v.answer)));
    const commentMap = {};
    comments.forEach((c) => {
        const key = String(c.answer);
        if (!commentMap[key]) commentMap[key] = [];
        commentMap[key].push(c);
    });

    return answers.map((a) => ({
        ...a,
        hasVoted: votedSet.has(String(a._id)),
        comments: commentMap[String(a._id)] || [],
    }));
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — CREATE DOUBT
// ─────────────────────────────────────────────────────────────────────────────
/**
 * POST /api/doubt
 * Business Rule: block if user has an active (IN_PROGRESS) test attempt.
 */
export const createDoubt = async (req, res, next) => {
    try {
        // ── Active test guard ──────────────────────────────────────────
        const activeAttempt = await TestAttempt.findOne({
            user: req.user._id,
            status: "in_progress",
        });
        if (activeAttempt) {
            return errorResponse(
                res,
                403,
                "You cannot ask doubts during an active test. Submit the test first."
            );
        }

        const { questionId, testId, title, description, images, tags } = req.body;
        if (!title || !description) {
            return errorResponse(res, 400, "Title and description are required");
        }

        const doubt = await Doubt.create({
            user: req.user._id,
            question: questionId || null,
            test: testId || null,
            title,
            description,
            images: images || [],
            tags: tags || [],
        });

        // Emit to admin room
        const io = req.app.get("io");
        if (io) io.to("admin_room").emit("new_doubt", { doubt });

        return successResponse(res, "Doubt created successfully", doubt, undefined, 201);
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — GET DOUBTS FOR A QUESTION
// ─────────────────────────────────────────────────────────────────────────────
/**
 * GET /api/doubt/question/:questionId
 * filter: latest | unanswered | top
 */
export const getDoubtsByQuestion = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const { filter = "latest" } = req.query;

        const match = { question: new mongoose.Types.ObjectId(req.params.questionId) };
        if (filter === "unanswered") match.answersCount = 0;

        const sort = filter === "top" ? { answersCount: -1, views: -1 } : { createdAt: -1 };

        const [doubts, total] = await Promise.all([
            Doubt.find(match)
                .populate("user", "name avatar")
                .populate("bestAnswer")
                .sort(sort)
                .skip(skip)
                .limit(limit)
                .lean(),
            Doubt.countDocuments(match),
        ]);

        return successResponse(res, "Doubts fetched", doubts, {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
        });
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — GET DOUBT DETAIL
// ─────────────────────────────────────────────────────────────────────────────
/**
 * GET /api/doubt/:id
 */
export const getDoubtById = async (req, res, next) => {
    try {
        const doubt = await Doubt.findById(req.params.id)
            .populate("user", "name avatar")
            .populate("question", "questionText options subject")
            .lean();
        if (!doubt) return errorResponse(res, 404, "Doubt not found");

        // Increment views (fire-and-forget)
        Doubt.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }).exec();

        const [answers, isFollowing] = await Promise.all([
            populateAnswers(doubt._id, req.user?._id),
            req.user ? DoubtFollow.exists({ user: req.user._id, doubt: doubt._id }) : false,
        ]);

        return successResponse(res, "Doubt fetched", { doubt, answers, isFollowing: !!isFollowing });
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — ADD ANSWER
// ─────────────────────────────────────────────────────────────────────────────
/**
 * POST /api/doubt/:id/answer
 */
export const addAnswer = async (req, res, next) => {
    try {
        const { content, images } = req.body;
        if (!content?.trim()) return errorResponse(res, 400, "Answer content cannot be empty");

        const doubt = await Doubt.findById(req.params.id);
     
        if (!doubt) return errorResponse(res, 404, "Doubt not found");

        const answer = await Answer.create({
            doubt: doubt._id,
            user: req.user._id,
            content,
            images: images || [],
        });
   

       const data = await Doubt.findByIdAndUpdate(doubt._id, { $inc: { answersCount: 1 } });
        

        const populated = await answer.populate("user", "name avatar");

        // Real-time: broadcast to users watching this doubt
        const io = req.app.get("io");
        if (io) io.to(`doubt_${doubt._id}`).emit("new_answer", populated);

        // Notify followers
        const followers = await DoubtFollow.find({ doubt: doubt._id, user: { $ne: req.user._id } }).lean();
        // (FCM push would go here using followers[].user → device tokens)

        return successResponse(res, "Answer added", populated, undefined, 201);
    } catch (error) {
        next(error);
       
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — VOTE ANSWER (toggle upvote)
// ─────────────────────────────────────────────────────────────────────────────
/**
 * POST /api/answer/:id/vote
 */
export const voteAnswer = async (req, res, next) => {
    try {
        const answerId = req.params.id;
        const existing = await DoubtVote.findOne({ user: req.user._id, answer: answerId });

        let action, delta;
        if (existing) {
            await existing.deleteOne();
            action = "removed";
            delta = -1;
        } else {
            await DoubtVote.create({ user: req.user._id, answer: answerId, voteType: "upvote" });
            action = "added";
            delta = 1;
        }

        const answer = await Answer.findByIdAndUpdate(
            answerId,
            { $inc: { upvotesCount: delta } },
            { new: true }
        );
        if (!answer) return errorResponse(res, 404, "Answer not found");

        const io = req.app.get("io");
        if (io) io.to(`doubt_${answer.doubt}`).emit("vote_update", { answerId, upvotesCount: answer.upvotesCount });

        return successResponse(res, `Upvote ${action}`, { action, upvotesCount: answer.upvotesCount });
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — COMMENT ON ANSWER
// ─────────────────────────────────────────────────────────────────────────────
/**
 * POST /api/answer/:id/comment
 */
export const addComment = async (req, res, next) => {
console.log("params", req.params.id)
console.log("body", req.body)
console.log("user", req.user)
    try {
        const { comment } = req.body;
        console.log(comment)
        if (!comment?.trim()) return errorResponse(res, 400, "Comment cannot be empty");

        const answer = await Answer.findById(req.params.id);
    
        if (!answer) return errorResponse(res, 404, "Answer not found");

        const newComment = await Comment.create({
            answer: answer._id,
            user: req.user._id,
            comment,
        });

        console.log(newComment)

        await Answer.findByIdAndUpdate(answer._id, { $inc: { commentsCount: 1 } });
        console.log('first')
        const populated = await newComment.populate("user", "name avatar");

        const io = req.app.get("io");
        if (io) io.to(`doubt_${answer.doubt}`).emit("new_comment", { answerId: answer._id, comment: populated });

        return successResponse(res, "Comment added", populated, undefined, 201);
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — MARK BEST ANSWER
// ─────────────────────────────────────────────────────────────────────────────
/**
 * PATCH /api/doubt/:id/best-answer
 */
export const markBestAnswer = async (req, res, next) => {
    try {
        const { answerId } = req.body;
        const doubt = await Doubt.findOne({ _id: req.params.id, user: req.user._id });
        if (!doubt) return errorResponse(res, 403, "Only the doubt author can mark the best answer");

        const answer = await Answer.findOne({ _id: answerId, doubt: doubt._id });
        if (!answer) return errorResponse(res, 404, "Answer not found in this doubt");

        // Unmark previous best answer
        await Answer.updateMany({ doubt: doubt._id }, { isBestAnswer: false });
        await Answer.findByIdAndUpdate(answerId, { isBestAnswer: true });

        const updatedDoubt = await Doubt.findByIdAndUpdate(
            doubt._id,
            { bestAnswer: answerId, status: "resolved" },
            { new: true }
        );

        const io = req.app.get("io");
        if (io) io.to(`doubt_${doubt._id}`).emit("best_answer", { answerId });

        return successResponse(res, "Best answer marked. Doubt resolved!", updatedDoubt);
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — FOLLOW / UNFOLLOW DOUBT
// ─────────────────────────────────────────────────────────────────────────────
/**
 * POST /api/doubt/:id/follow
 */
export const followDoubt = async (req, res, next) => {
    try {
        const existing = await DoubtFollow.findOne({ user: req.user._id, doubt: req.params.id });
        if (existing) {
            await existing.deleteOne();
            return successResponse(res, "Unfollowed doubt", { following: false });
        }
        await DoubtFollow.create({ user: req.user._id, doubt: req.params.id });
        return successResponse(res, "Followed doubt", { following: true });
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// USER — GET MY DOUBTS (Asked or Followed)
// ─────────────────────────────────────────────────────────────────────────────
/**
 * GET /api/doubt/user/my
 */
export const getMyDoubts = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);

        // Find IDs of doubts followed by user
        const following = await DoubtFollow.find({ user: req.user._id }).select("doubt").lean();
        const followedDoubtIds = following.map((f) => f.doubt);

        const match = {
            $or: [
                { user: req.user._id }, // Doubts I asked
                { _id: { $in: followedDoubtIds } }, // Doubts I follow
            ],
        };

        const [doubts, total, askedCount, followingCount, resolvedCount] = await Promise.all([
            Doubt.find(match)
                .populate("user", "name avatar")
                .populate("bestAnswer")
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            Doubt.countDocuments(match),
            Doubt.countDocuments({ user: req.user._id }),
            DoubtFollow.countDocuments({ user: req.user._id }),
            Doubt.countDocuments({ ...match, status: "resolved" })
        ]);

        return successResponse(res, "My doubts fetched", doubts, {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
            stats: {
                asked: askedCount,
                following: followingCount,
                resolved: resolvedCount
            }
        });
    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN — LIST ALL DOUBTS
// ─────────────────────────────────────────────────────────────────────────────
export const adminListDoubts = async (req, res, next) => {
    try {
        const { skip, limit, page } = getPagination(req.query);
        const filter = {};
        if (req.query.status) filter.status = req.query.status;
        if (req.query.q) filter.title = { $regex: req.query.q, $options: "i" };

        const [doubts, total] = await Promise.all([
            Doubt.find(filter)
                .populate("user", "name email")
                .populate("question", "questionText")
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            Doubt.countDocuments(filter),
        ]);

        return successResponse(res, "Doubts fetched", doubts, {
            total, page, limit, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total
        });
    } catch (error) { next(error); }
};

// ADMIN — DELETE DOUBT
export const adminDeleteDoubt = async (req, res, next) => {
    try {
        const doubt = await Doubt.findByIdAndDelete(req.params.id);
        if (!doubt) return errorResponse(res, 404, "Doubt not found");
        // Clean up related data
        const answers = await Answer.find({ doubt: req.params.id }).lean();
        const ansIds = answers.map((a) => a._id);
        await Promise.all([
            Answer.deleteMany({ doubt: req.params.id }),
            Comment.deleteMany({ answer: { $in: ansIds } }),
            DoubtVote.deleteMany({ answer: { $in: ansIds } }),
            DoubtFollow.deleteMany({ doubt: req.params.id }),
        ]);
        return successResponse(res, "Doubt and all related data deleted");
    } catch (error) { next(error); }
};

// ADMIN — DELETE ANSWER
export const adminDeleteAnswer = async (req, res, next) => {
    try {
        const answer = await Answer.findByIdAndDelete(req.params.id);
        if (!answer) return errorResponse(res, 404, "Answer not found");
        await Promise.all([
            Comment.deleteMany({ answer: req.params.id }),
            DoubtVote.deleteMany({ answer: req.params.id }),
            Doubt.findByIdAndUpdate(answer.doubt, { $inc: { answersCount: -1 } }),
        ]);
        return successResponse(res, "Answer deleted");
    } catch (error) { next(error); }
};

// ADMIN — PIN / MARK OFFICIAL ANSWER
export const adminPinAnswer = async (req, res, next) => {
    try {
        const { answerId, isPinned, isOfficial } = req.body;
        const update = {};
        if (isPinned !== undefined) update.isPinned = isPinned;
        if (isOfficial !== undefined) update.isOfficial = isOfficial;
        const answer = await Answer.findByIdAndUpdate(answerId, update, { new: true });
        if (!answer) return errorResponse(res, 404, "Answer not found");
        return successResponse(res, "Answer updated", answer);
    } catch (error) { next(error); }
};

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN — ANALYTICS
// ─────────────────────────────────────────────────────────────────────────────
export const adminDoubtAnalytics = async (req, res, next) => {
    try {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

        const [
            totalDoubts, resolvedDoubts, totalAnswers,
            doubtsByStatus, doubtsPerDay, topHelpers
        ] = await Promise.all([
            Doubt.countDocuments(),
            Doubt.countDocuments({ status: "resolved" }),
            Answer.countDocuments(),
            Doubt.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
            Doubt.aggregate([
                { $match: { createdAt: { $gte: thirtyDaysAgo } } },
                { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
                { $sort: { _id: 1 } },
            ]),
            Answer.aggregate([
                { $group: { _id: "$user", count: { $sum: 1 }, totalUpvotes: { $sum: "$upvotesCount" } } },
                { $sort: { count: -1 } },
                { $limit: 5 },
                { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } },
                { $unwind: "$user" },
                { $project: { "user.name": 1, "user.email": 1, count: 1, totalUpvotes: 1 } },
            ]),
        ]);

        return successResponse(res, "Analytics fetched", {
            totalDoubts, resolvedDoubts, openDoubts: totalDoubts - resolvedDoubts,
            totalAnswers, doubtsByStatus, doubtsPerDay, topHelpers
        });
    } catch (error) { next(error); }
};
