import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import starterCatalog from "./seed-products.json" with {type: "json"};
import Product from "./models/Product.js";
import User from "./models/User.js";

export async function connectDatabase(uri) {
    await mongoose.connect(uri, {serverSelectionTimeoutMS: 8000});
    const count = await Product.countDocuments();
    if (count === 0) {
        await Product.insertMany(starterCatalog, {ordered: true});
        console.info(`Seeded MongoDB with ${starterCatalog.length} RedStore products.`);
    }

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
        } else if (existing.role !== "developer") {
            existing.role = "developer";
            await existing.save();
            console.info("Granted the configured RedStore account developer access.");
        }
    }
}

export async function disconnectDatabase() {
    await mongoose.disconnect();
}
