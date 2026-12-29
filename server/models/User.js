import mongoose from "mongoose";

const sessionHistorySchema = new mongoose.Schema({
    sessionTokenId: {type: String, required: true},
    loginAt: {type: Date, required: true},
    logoutAt: {type: Date, default: null},
    active: {type: Boolean, default: true}
}, {_id: false});

const userSchema = new mongoose.Schema({
    fullName: {type: String, required: true, trim: true, maxlength: 100},
    email: {type: String, required: true, trim: true, lowercase: true, unique: true, index: true},
    passwordHash: {type: String, required: true, select: false},
    role: {type: String, enum: ["customer", "developer", "admin"], default: "customer", required: true},
    authProvider: {type: String, enum: ["password", "google"], default: "password", required: true},
    themePreference: {type: String, enum: ["light", "dark"], default: "light", required: true},
    googleId: {type: String, unique: true, sparse: true},
    picture: {type: String, default: ""},
    isEmailVerified: {type: Boolean, default: false, required: true},
    pendingAuthTokenId: {type: String, select: false},
    pendingAuthExpiresAt: {type: Date},
    pendingRememberMe: {type: Boolean, default: false},
    isLoggedIn: {type: Boolean, default: false, required: true},
    lastLoginAt: {type: Date, default: null},
    lastLogoutAt: {type: Date, default: null},
    sessionTokenId: {type: String, default: null, select: false},
    sessionHistory: {type: [sessionHistorySchema], default: []}
}, {timestamps: true});

export default mongoose.model("User", userSchema);
