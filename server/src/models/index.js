import { User } from "./User.js";
import { Category } from "./Category.js";
import { Subject } from "./Subject.js";
import { Topic } from "./Topic.js";
import { SubTopic } from "./SubTopic.js";
import { TestSeries } from "./TestSeries.js";
import { TestCategory } from "./TestCategory.js";
import { Question } from "./Question.js";
import { Test } from "./Test.js";
import { StudyMaterial } from "./StudyMaterial.js";
import { DailyTest } from "./DailyTest.js";
import { DailyTestAttempt } from "./DailyTestAttempt.js";
import { LiveTest } from "./LiveTest.js";
import { LiveTestAttempt } from "./LiveTestAttempt.js";

// Additional models based on schema requirement
import mongoose from "mongoose";
const { Schema, model } = mongoose;

const ResultSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", index: true },
    test: { type: Schema.Types.ObjectId, ref: "Test", index: true },
    score: Number,
    correct: Number,
    incorrect: Number,
    skipped: Number,
    accuracy: Number,
    timeTaken: Number,
    answers: [{
        question: { type: Schema.Types.ObjectId, ref: "Question" },
        selectedOption: String,
        isCorrect: Boolean
    }]
}, { timestamps: true });
export const Result = model("Result", ResultSchema);

const UserProgressSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", index: true },
    totalTests: Number,
    avgScore: Number,
    totalTimeSpent: Number,
    subjects: [{
        subject: { type: Schema.Types.ObjectId, ref: "Subject" },
        tests: Number,
        avgScore: Number
    }],
    lastActive: Date
}, { timestamps: true });
export const UserProgress = model("UserProgress", UserProgressSchema);

const LeaderboardSchema = new Schema({
    test: { type: Schema.Types.ObjectId, ref: "Test" },
    rankings: [{
        user: { type: Schema.Types.ObjectId, ref: "User" },
        score: Number,
        rank: Number,
        timeTaken: Number
    }]
}, { timestamps: true });
export const Leaderboard = model("Leaderboard", LeaderboardSchema);

const SubscriptionSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User" },
    plan: String,
    startDate: Date,
    endDate: Date,
    isActive: Boolean,
    paymentId: String
}, { timestamps: true });
export const Subscription = model("Subscription", SubscriptionSchema);

const NotificationSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User" },
    title: String,
    message: String,
    type: String,
    isRead: { type: Boolean, default: false }
}, { timestamps: true });
export const Notification = model("Notification", NotificationSchema);

export {
    User, Category, Subject, Topic, SubTopic, TestSeries, TestCategory, Question, Test, StudyMaterial,
    DailyTest, DailyTestAttempt, LiveTest, LiveTestAttempt
};

// Phase 10: Automated Notification Engine
import { NotificationTrigger } from "./NotificationTrigger.js";
import { ScheduledNotification } from "./ScheduledNotification.js";
import { SystemCronJob } from "./SystemCronJob.js";
import { NotificationTemplate } from "./NotificationTemplate.js";
import { NotificationLog } from "./NotificationLog.js";
export { NotificationTrigger, ScheduledNotification, SystemCronJob, NotificationTemplate, NotificationLog };

// Phase 11: Monetization
import { Plan } from "./Plan.js";
import { Coupon } from "./Coupon.js";
import { Transaction } from "./Transaction.js";
export { Plan, Coupon, Transaction };
