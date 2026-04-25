import xlsx from "xlsx";

export const parseQuestionsExcel = (buffer) => {
    const workbook = xlsx.read(buffer, {
        type: "buffer",
        codepage: 65001   // force UTF-8
    });

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];

    const data = xlsx.utils.sheet_to_json(sheet, {
        raw: false
    });

    return data.map((row) => ({
        questionType: "MCQ",
        questionText: {
            en: row.questionText_en,
            hi: row.questionText_hi || ""
        },
        options: [
            { key: "A", text: { en: row.optionA_en, hi: row.optionA_hi || "" } },
            { key: "B", text: { en: row.optionB_en, hi: row.optionB_hi || "" } },
            { key: "C", text: { en: row.optionC_en, hi: row.optionC_hi || "" } },
            { key: "D", text: { en: row.optionD_en, hi: row.optionD_hi || "" } }
        ],
        correctAnswer: row.correctAnswer,
        subject: row.subject,
        difficulty: row.difficulty,
        marks: row.marks || 1,
        negativeMarks: row.negativeMarks || 0
    }));
};