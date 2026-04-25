import { AiSession } from "../models/AiSession.js";
import { successResponse, errorResponse } from "../utils/apiResponse.js";
import Groq from "groq-sdk";

// ✅ Groq client
const ai = new Groq({
    apiKey: process.env.GROK_API_KEY,
});

// ─── PROMPT BUILDER (UNCHANGED) ─────────────────────────────────
const buildPrompt = (question) => {
    return `You are an expert academic tutor for Indian competitive exams (JEE, NEET, UPSC, SSC, Banking, etc.).
A student has asked the following question:

"${question}"

Respond ONLY with valid JSON (no markdown, no code blocks, no extra text) in this exact format:
{
  "subject": "Physics",
  "topic": "Kinematics",
  "solution": {
    "steps": [
      "Step 1: Identify given values...",
      "Step 2: Apply the formula...",
      "Step 3: Calculate and verify..."
    ]
  },
  "concept": "Brief explanation of the underlying concept in simple language for exam preparation.",
  "examTips": [
    "Exam tip or shortcut 1",
    "Exam tip or shortcut 2"
  ],
  "hints": [
    "Vague hint (does not give away the answer)",
    "More specific hint (guides toward approach)",
    "Near-answer hint (method without calculation)"
  ],
  "practiceQuestions": [
    "Similar practice question 1",
    "Similar practice question 2",
    "Similar practice question 3"
  ]
}

Rules:
- Detect subject automatically (Math, Physics, Chemistry, Biology, History, Economics, etc.)
- Detect the specific topic
- Provide clear numbered steps
- Keep concept explanation simple and suitable for students aged 16-22
- Provide actionable exam tips or memory shortcuts
- Hints must go from vague → specific (3 hints total)
- Practice questions must be similar in difficulty and concept
- If the question is not academic, set subject to "General" and provide a helpful answer`;
};

// ─── SOLVE DOUBT ───────────────────────────────────────────────
export const solveDoubt = async (req, res, next) => {
    try {
        const { question, imageBase64 } = req.body;

        if (!question?.trim() && !imageBase64) {
            return errorResponse(res, 400, "Please provide a question or an image.");
        }

        let messages;

        // ❗ Groq does NOT support images → fallback to text
        if (imageBase64) {
            messages = [
                {
                    role: "user",
                    content: buildPrompt(question || "Solve this academic question from the image."),
                },
            ];
        } else {
            messages = [
                {
                    role: "user",
                    content: buildPrompt(question),
                },
            ];
        }

        // ✅ Groq chat completion
        const completion = await ai.chat.completions.create({
            model: "llama-3.1-8b-instant", // or "llama-3.1-70b-versatile"
            messages,
            temperature: 0.3,
            stream: true,
        });

        const rawText = completion.choices[0]?.message?.content?.trim();

        // ─── JSON PARSE (UNCHANGED) ─────────────────────────────
        let parsed;
        try {
            const cleaned = rawText
                .replace(/^```json\s*/i, "")
                .replace(/^```\s*/i, "")
                .replace(/```$/i, "")
                .trim();

            parsed = JSON.parse(cleaned);
        } catch {
            return errorResponse(res, 502, "AI returned invalid JSON", {
                raw: rawText?.substring(0, 500),
            });
        }

        const {
            subject,
            topic,
            solution,
            concept,
            examTips,
            hints,
            practiceQuestions,
        } = parsed;

        // ─── SAVE TO DB (UNCHANGED) ─────────────────────────────
        const session = await AiSession.create({
            user: req.user._id,
            question: question || "(Image question)",
            subject: subject || "General",
            topic: topic || "",
            solution: solution || { steps: [] },
            concept: concept || "",
            examTips: examTips || [],
            hints: hints || [],
            practiceQuestions: practiceQuestions || [],
            rawResponse: rawText,
        });

        return successResponse(
            res,
            "AI solution generated",
            {
                sessionId: session._id,
                subject: session.subject,
                topic: session.topic,
                solution: session.solution,
                concept: session.concept,
                examTips: session.examTips,
                hints: session.hints,
                practiceQuestions: session.practiceQuestions,
            },
            undefined,
            200
        );
    } catch (error) {
        next(error);
    }
};

// ─── GET MY SESSIONS ──────────────────────────────────────────────────────────
/**
 * GET /api/ai-doubt/history
 * Returns the last 20 AI sessions for the current user
 */
export const getMyAiHistory = async (req, res, next) => {
    try {
        const sessions = await AiSession.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .limit(20)
            .select("subject topic question createdAt");

        return successResponse(res, "AI history fetched", sessions);
    } catch (error) {
        next(error);
    }
};

// ─── GET SESSION BY ID ────────────────────────────────────────────────────────
/**
 * GET /api/ai-doubt/:id
 */
export const getAiSession = async (req, res, next) => {
    try {
        const session = await AiSession.findOne({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!session) return errorResponse(res, 404, "Session not found");

        return successResponse(res, "Session fetched", session);
    } catch (error) {
        next(error);
    }
};
