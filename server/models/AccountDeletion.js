import mongoose from "mongoose";

const accountDeletionSchema = new mongoose.Schema({
    userId: {type: String, required: true, index: true},
    emailHash: {type: String, required: true},
    status: {type: String, enum: ["pending", "completed", "failed"], default: "pending"},
    requestedAt: {type: Date, required: true},
    completedAt: {type: Date, default: null}
}, {timestamps: true});

accountDeletionSchema.index({requestedAt: -1});

export default mongoose.model("AccountDeletion", accountDeletionSchema);
