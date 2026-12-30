import mongoose from "mongoose";

const searchLogSchema = new mongoose.Schema({
    userId: {type: mongoose.Schema.Types.ObjectId, ref: "User", default: null},
    query: {type: String, required: true, trim: true, maxlength: 180},
    storeCategory: {type: String, default: "all", maxlength: 20},
    brandName: {type: String, default: "", maxlength: 120},
    brandScale: {type: String, default: "", maxlength: 20},
    resultCount: {type: Number, required: true, min: 0}
}, {timestamps: true, collection: "searchLogs"});

searchLogSchema.index({createdAt: 1}, {expireAfterSeconds: 60 * 60 * 24 * 90});
searchLogSchema.index({userId: 1, createdAt: -1});

export default mongoose.model("SearchLog", searchLogSchema);
