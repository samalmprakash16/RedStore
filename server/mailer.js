import nodemailer from "nodemailer";

function smtpConfiguration() {
    const {SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM} = process.env;
    const port = Number(process.env.SMTP_PORT || 587);
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM ||
        !Number.isInteger(port) || port < 1 || port > 65535) return null;
    return {
        host: SMTP_HOST,
        port,
        secure: process.env.SMTP_SECURE === "true",
        auth: {user: SMTP_USER, pass: SMTP_PASS},
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
    };
}

export function hasSmtpConfiguration() {
    return smtpConfiguration() !== null;
}

function createTransport() {
    const config = smtpConfiguration();
    if (!config) {
        const error = new Error("Email delivery is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM.");
        error.status = 503;
        throw error;
    }
    return nodemailer.createTransport(config);
}

export async function sendOtpEmail(email, otp) {
    const transporter = createTransport();
    await transporter.sendMail({
        from: process.env.SMTP_FROM,
        to: email,
        subject: "Your RedStore verification code",
        text: `Your RedStore verification code is ${otp}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
        html: `<p>Your RedStore verification code is <strong>${otp}</strong>.</p><p>It expires in 10 minutes. If you did not request this code, you can ignore this email.</p>`
    });
}

export async function sendFeedbackNotification(feedback) {
    const transporter = createTransport();
    await transporter.sendMail({
        from: process.env.SMTP_FROM,
        to: process.env.FEEDBACK_TO || "samalmprakash16@gmail.com",
        replyTo: feedback.email,
        subject: `RedStore feedback: ${feedback.topic}`,
        text: [
            `Name: ${feedback.name}`,
            `Email: ${feedback.email}`,
            `Topic: ${feedback.topic}`,
            `Rating: ${feedback.rating}/5`,
            "",
            feedback.message
        ].join("\n")
    });
}
