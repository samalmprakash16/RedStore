import {Router} from "express";
import {rateLimit} from "express-rate-limit";
import Feedback from "./models/Feedback.js";
import {sendFeedbackNotification} from "./mailer.js";

const router = Router();
const topics = new Set(["account", "delivery", "order", "product", "returns", "website", "other"]);
const feedbackLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {error: "Too many feedback submissions. Please try again later."}
});

function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export function parseFeedbackInput(body) {
    const values = body && typeof body === "object" ? body : {};
    const name = String(values.name || "").trim();
    const email = String(values.email || "").trim().toLowerCase();
    const topic = String(values.topic || "");
    const rating = Number(values.rating);
    const message = String(values.message || "").trim();

    if (name.length < 2 || name.length > 100 || !validEmail(email) ||
        !topics.has(topic) || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        message.length < 10 || message.length > 2000) {
        const error = new Error("Enter a valid name, email, topic, 1–5 rating, and a message between 10 and 2,000 characters.");
        error.status = 400;
        throw error;
    }

    return {name, email, topic, rating, message};
}

router.post("/", feedbackLimiter, async (req, res) => {
    const input = parseFeedbackInput(req.body);
    const feedback = await Feedback.create({
        userId: req.user?.id || null,
        ...input
    });

    let notificationError = null;
    try {
        await sendFeedbackNotification(feedback);
    } catch (error) {
        notificationError = error;
        if (error.status !== 503) console.error("Could not send the RedStore feedback notification.", error);
    }

    feedback.notificationStatus = notificationError ? "failed" : "sent";
    if (!notificationError) feedback.notificationSentAt = new Date();
    await feedback.save();

    const emailSent = !notificationError;
    return res.status(201).json({
        feedbackId: String(feedback._id),
        emailSent,
        message: emailSent
            ? "Thanks for your feedback. It was saved and sent to our support team."
            : "Your feedback was saved, but the support email could not be sent. Please contact support again later."
    });
});

export default router;
