import mongoose from "mongoose";

const reviewSchema = new mongoose.Schema({
    productId: {type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true},
    userId: {type: mongoose.Schema.Types.ObjectId, ref: "User", required: true},
    rating: {type: Number, required: true, min: 1, max: 5},
    title: {type: String, required: true, trim: true, maxlength: 120},
    body: {type: String, required: true, trim: true, maxlength: 2000},
    verifiedPurchase: {type: Boolean, default: false}
}, {timestamps: true, collection: "reviews"});

reviewSchema.index({productId: 1, createdAt: -1});
reviewSchema.index({productId: 1, userId: 1}, {unique: true});

export default mongoose.model("Review", reviewSchema);
