import mongoose from "mongoose";

const feedbackSchema = new mongoose.Schema({
    userId: {type: mongoose.Schema.Types.ObjectId, ref: "User", default: null},
    name: {type: String, required: true, trim: true, maxlength: 100},
    email: {type: String, required: true, trim: true, lowercase: true, maxlength: 254},
    topic: {
        type: String,
        required: true,
        enum: ["account", "delivery", "order", "product", "returns", "website", "other"]
    },
    rating: {type: Number, required: true, min: 1, max: 5},
    message: {type: String, required: true, trim: true, maxlength: 2000},
    notificationStatus: {type: String, enum: ["pending", "sent", "failed"], default: "pending"},
    notificationSentAt: {type: Date, default: null}
}, {timestamps: true});

feedbackSchema.index({createdAt: -1});
feedbackSchema.index({topic: 1, createdAt: -1});
feedbackSchema.index({userId: 1, createdAt: -1});

export default mongoose.model("Feedback", feedbackSchema);
