import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import starterCatalog from "./seed-products.json" with {type: "json"};
import Product from "./models/Product.js";
import User from "./models/User.js";
import AccountDeletion from "./models/AccountDeletion.js";
import Cart from "./models/Cart.js";
import Feedback from "./models/Feedback.js";
import Order from "./models/Order.js";
import OtpCode from "./models/OtpCode.js";
import Review from "./models/Review.js";
import SearchLog from "./models/SearchLog.js";
import Wishlist from "./models/Wishlist.js";

export async function connectDatabase(uri) {
    await mongoose.connect(uri, {serverSelectionTimeoutMS: 8000});
    await Promise.all([
        Product, User, AccountDeletion, Cart, Feedback, Order, OtpCode, Review, SearchLog, Wishlist
    ].map(model => model.createIndexes()));
    const count = await Product.countDocuments();
    if (count === 0) {
        await Product.insertMany(starterCatalog, {ordered: true});
        console.info(`Seeded MongoDB with ${starterCatalog.length} RedStore products.`);
    }
    await Product.updateMany(
        {specifications: {$exists: false}},
        {$set: {specifications: {
            mfgDate: "",
            expiryOrWarranty: "",
            modelReleaseYear: "",
            brand: "",
            countryOfOrigin: "",
            material: "",
            dimensionsWeight: "",
            warrantyPeriod: "",
            careInstructions: "",
            sku: "",
            inBoxContents: ""
        }}}
    );
    await Product.updateMany(
        {"media.rotationUrls": {$exists: false}},
        {$set: {"media.rotationUrls": []}}
    );
    await Product.collection.updateMany(
        {brandName: {$exists: false}},
        [{$set: {brandName: {$ifNull: ["$specifications.brand", ""]}}}]
    );
    await Product.updateMany(
        {brandScale: {$exists: false}},
        {$set: {brandScale: "", brandScaleMode: "auto"}}
    );
    await Product.updateMany(
        {brandScaleMode: {$exists: false}},
        {$set: {brandScaleMode: "auto"}}
    );
    await Product.updateMany(
        {brandOrigin: {$exists: false}},
        {$set: {brandOrigin: ""}}
    );
    await Product.updateMany(
        {brandBadge: {$exists: false}},
        {$set: {brandBadge: ""}}
    );

    const email = String(process.env.DEVELOPER_EMAIL || "").trim().toLowerCase();
    const password = String(process.env.DEVELOPER_PASSWORD || "");
    if (email && password) {
        const existing = await User.findOne({email});
        if (!existing) {
            const passwordHash = await bcrypt.hash(password, 12);
            await User.create({
                fullName: process.env.DEVELOPER_NAME || "RedStore Developer",
                email,
                passwordHash,
                role: "developer"
            });
            console.info("Created the configured RedStore developer account.");
        } else if (!["developer", "admin"].includes(existing.role)) {
            existing.role = "developer";
            await existing.save();
            console.info("Granted the configured RedStore account developer access.");
        }
    }
}

export async function disconnectDatabase() {
    await mongoose.disconnect();
}
