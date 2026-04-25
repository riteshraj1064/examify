import { AiSession } from "../models/AiSession.js";
import { AiChat } from "../models/AiChat.js";
import { errorResponse } from "../utils/apiResponse.js";
import Groq from "groq-sdk";

const ai = new Groq({ apiKey: process.env.GROK_API_KEY });

// ─── SYSTEM PROMPTS ──────────────────────────────────────────────────────────

const ANSWER_SYSTEM = `You are an expert academic tutor for Indian competitive exams (JEE, NEET, UPSC, SSC, Banking, etc.).
Give clear, detailed, step-by-step answers. Use markdown formatting. Be thorough but concise.
When the user asks a question, explain the concept, solve it step by step, and give exam tips if relevant.`;

const HINT_SYSTEM_FN = (question) => `You are an academic hint generator for Indian competitive exams.
A student asked: "${question}"

Give ONLY 3 progressive hints — from vague to more specific. Do NOT give the full answer.
Respond ONLY with valid JSON (no markdown):
{
  "subject": "Physics",
  "topic": "Kinematics",
  "hints": [
    "Vague hint — just points toward the concept",
    "More specific — hints at the method/formula",
    "Near-answer — method without calculation"
  ]
}`;

const QUESTION_SYSTEM = `You are an interactive academic tutor who teaches by asking questions.
Your job is to help students learn by Socratic questioning.
Start by asking a thoughtful question on the topic they provide.
When the student answers, evaluate their answer briefly, then ask the next deeper question.
Keep track of the conversation and build on previous answers.
Be encouraging. Keep questions focused and academic.`;

// ─── ANSWER MODE (STREAMING SSE) ─────────────────────────────────────────────

export const answerModeStream = async (req, res, next) => {
    try {
        const { chatId, message } = req.body;

        if (!message?.trim()) {
            return errorResponse(res, 400, "Message is required.");
        }

        // Load or create chat session
        let chat;
        if (chatId) {
            chat = await AiChat.findOne({ _id: chatId, user: req.user._id, mode: "answer" });
            if (!chat) return errorResponse(res, 404, "Chat session not found.");
        } else {
            chat = await AiChat.create({
                user: req.user._id,
                mode: "answer",
                messages: [],
            });
        }

        // Append user message
        chat.messages.push({ role: "user", content: message.trim() });

        // Build messages for Groq (last 20 for context)
        const history = chat.messages.slice(-20).map(m => ({
            role: m.role,
            content: m.content,
        }));

        // Set SSE headers
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.flushHeaders();

        // Send chatId first so client can persist it
        res.write(`data: ${JSON.stringify({ type: "meta", chatId: chat._id.toString() })}\n\n`);

        // Stream from Groq
        const stream = await ai.chat.completions.create({
            model: "llama-3.1-8b-instant",
            messages: [
                { role: "system", content: ANSWER_SYSTEM },
                ...history,
            ],
            temperature: 0.5,
            stream: true,
        });

        let fullReply = "";

        for await (const chunk of stream) {
            const delta = chunk.choices[0]?.delta?.content;
            if (delta) {
                fullReply += delta;
                res.write(`data: ${JSON.stringify({ type: "token", token: delta })}\n\n`);
            }
        }

        // Save assistant reply
        chat.messages.push({ role: "assistant", content: fullReply });
        await chat.save();

        res.write(`data: ${JSON.stringify({ type: "done", chatId: chat._id.toString() })}\n\n`);
        res.end();
    } catch (error) {
        if (!res.headersSent) return next(error);
        res.write(`data: ${JSON.stringify({ type: "error", message: error.message })}\n\n`);
        res.end();
    }
};

// ─── HINT MODE ────────────────────────────────────────────────────────────────

export const hintMode = async (req, res, next) => {
    try {
        const { question } = req.body;

        if (!question?.trim()) {
            return errorResponse(res, 400, "Question is required.");
        }

        const completion = await ai.chat.completions.create({
            model: "llama-3.1-8b-instant",
            messages: [{ role: "user", content: HINT_SYSTEM_FN(question.trim()) }],
            temperature: 0.3,
        });

        const rawText = completion.choices[0]?.message?.content?.trim();

        let parsed;
        try {
            const cleaned = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
            parsed = JSON.parse(cleaned);
        } catch {
            return errorResponse(res, 502, "AI returned invalid JSON", { raw: rawText?.substring(0, 500) });
        }

        // Save as AiSession for history
        const session = await AiSession.create({
            user: req.user._id,
            question: question.trim(),
            subject: parsed.subject || "General",
            topic: parsed.topic || "",
            solution: { steps: [] },
            concept: "",
            examTips: [],
            hints: parsed.hints || [],
            practiceQuestions: [],
            rawResponse: rawText,
        });

        return res.status(200).json({
            success: true,
            message: "Hints generated",
            data: {
                sessionId: session._id,
                subject: session.subject,
                topic: session.topic,
                hints: session.hints,
            },
        });
    } catch (error) {
        next(error);
    }
};

// ─── QUESTION MODE (MULTI-TURN SOCRATIC) ─────────────────────────────────────

export const questionModeChat = async (req, res, next) => {
    try {
        const { chatId, userAnswer, topic } = req.body;

        let chat;
        if (chatId) {
            chat = await AiChat.findOne({ _id: chatId, user: req.user._id, mode: "question" });
            if (!chat) return errorResponse(res, 404, "Chat session not found.");
            if (!userAnswer?.trim()) return errorResponse(res, 400, "Answer is required.");
            chat.messages.push({ role: "user", content: userAnswer.trim() });
        } else {
            // New session — topic is required to start
            if (!topic?.trim()) return errorResponse(res, 400, "Topic is required to start a question session.");
            chat = await AiChat.create({
                user: req.user._id,
                mode: "question",
                topic: topic.trim(),
                messages: [{ role: "user", content: `I want to study: ${topic.trim()}` }],
            });
        }

        const history = chat.messages.slice(-16).map(m => ({
            role: m.role,
            content: m.content,
        }));

        const completion = await ai.chat.completions.create({
            model: "llama-3.1-8b-instant",
            messages: [
                { role: "system", content: QUESTION_SYSTEM },
                ...history,
            ],
            temperature: 0.6,
        });

        const aiQuestion = completion.choices[0]?.message?.content?.trim();
        chat.messages.push({ role: "assistant", content: aiQuestion });
        await chat.save();

        return res.status(200).json({
            success: true,
            message: "AI question ready",
            data: {
                chatId: chat._id.toString(),
                aiMessage: aiQuestion,
                topic: chat.topic,
                messageCount: chat.messages.length,
            },
        });
    } catch (error) {
        next(error);
    }
};

// ─── GET CHAT HISTORY LIST ────────────────────────────────────────────────────

export const getAiChatHistory = async (req, res, next) => {
    try {
        const mode = req.query.mode;
        const filter = { user: req.user._id };
        if (mode) filter.mode = mode;

        const chats = await AiChat.find(filter)
            .sort({ updatedAt: -1 })
            .limit(20)
            .select("mode topic messages updatedAt");

        const list = chats.map(c => ({
            _id: c._id,
            mode: c.mode,
            topic: c.topic,
            preview: c.messages[0]?.content?.slice(0, 80) || "",
            messageCount: c.messages.length,
            updatedAt: c.updatedAt,
        }));

        return res.status(200).json({ success: true, message: "Chat history", data: list });
    } catch (error) {
        next(error);
    }
};

// ─── GET FULL CHAT SESSION ────────────────────────────────────────────────────

export const getAiChatSession = async (req, res, next) => {
    try {
        const chat = await AiChat.findOne({ _id: req.params.id, user: req.user._id });
        if (!chat) return errorResponse(res, 404, "Chat not found");
        return res.status(200).json({ success: true, data: chat });
    } catch (error) {
        next(error);
    }
};
