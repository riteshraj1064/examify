import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();



const transporter = nodemailer.createTransport({
    host: "smtp-relay.brevo.com",
    port: 587, // or 465 for SSL
    secure: false, // true if using 465
    auth: {
        user: process.env.BREVO_SMTP_LOGIN, // usually your Brevo account email
        pass: process.env.BREVO_SMTP_KEY,   // SMTP key from Brevo dashboard
    },
});

export const sendEmail = async ({ to, subject, html }) => {
    try {
        if (!process.env.BREVO_SMTP_LOGIN || !process.env.BREVO_SMTP_KEY) {
            console.warn("Email strictly not sent: Setup BREVO_SMTP_LOGIN and BREVO_SMTP_KEY in .env");
            return false;
        }

        const mailOptions = {
            from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
            to,
            subject,
            html,
        };

        const info = await transporter.sendMail(mailOptions);
        console.log(`Email sent to ${to}: ${info.messageId}`);
        return true;
    } catch (error) {
        console.error("Error sending email:", error);
        return false;
    }
};
