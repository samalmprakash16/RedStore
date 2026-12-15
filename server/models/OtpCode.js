import mongoose from "mongoose";

const otpCodeSchema = new mongoose.Schema({
    userId: {type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true},
    challengeId: {type: String, required: true},
    codeChallengeId: {type: String, default: null},
    otpHash: {type: String, select: false},
    expiresAt: {type: Date, default: null},
    attempts: {type: Number, default: 0, min: 0},
    lastSentAt: {type: Date, default: null},
    sendWindowStartedAt: {type: Date, default: null},
    sendCount: {type: Number, default: 0, min: 0}
}, {timestamps: true, collection: "otpCodes"});

export default mongoose.model("OtpCode", otpCodeSchema);
