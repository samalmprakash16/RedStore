import {Router} from "express";
import {createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual} from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {OAuth2Client} from "google-auth-library";
import {rateLimit} from "express-rate-limit";
import Cart from "./models/Cart.js";
import AccountDeletion from "./models/AccountDeletion.js";
import Feedback from "./models/Feedback.js";
import Order from "./models/Order.js";
import OtpCode from "./models/OtpCode.js";
import Review from "./models/Review.js";
import SearchLog from "./models/SearchLog.js";
import User from "./models/User.js";
import Wishlist from "./models/Wishlist.js";
import {hasSmtpConfiguration, sendOtpEmail} from "./mailer.js";

const router = Router();
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {error: "Too many sign-in attempts. Please wait and try again."}
});
const registrationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {error: "Too many account creation attempts. Please wait and try again."}
});
const otpSendLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {error: "Too many verification code requests. Please wait and try again."}
});
const otpVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {error: "Too many verification attempts. Please wait and try again."}
});
const cookieName = "redstore_session";
const otpCookieName = "redstore_otp_challenge";
const otpLifetimeMs = 10 * 60 * 1000;
const otpResendDelayMs = 60 * 1000;
const otpSendWindowMs = 15 * 60 * 1000;
const otpMaxSendsPerWindow = 5;
const otpMaxAttempts = 5;

function cookieOptions(maxAge) {
    return {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.COOKIE_SECURE === "true",
        path: "/",
        maxAge
    };
}

function setSessionCookie(res, user, sessionTokenId, remember = false) {
    const maxAge = remember ? 7 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
    const token = jwt.sign(
        {sub: String(user._id), role: user.role, jti: sessionTokenId},
        process.env.JWT_SECRET,
        {expiresIn: remember ? "7d" : "12h"}
    );
    res.cookie(cookieName, token, cookieOptions(maxAge));
}

function setOtpChallengeCookie(res, user, challengeId) {
    const token = jwt.sign(
        {sub: String(user._id), jti: challengeId, purpose: "email_otp"},
        process.env.JWT_SECRET,
        {expiresIn: "10m"}
    );
    res.cookie(otpCookieName, token, cookieOptions(otpLifetimeMs));
}

function clearAuthCookies(res) {
    res.clearCookie(cookieName, cookieOptions(undefined));
    res.clearCookie(otpCookieName, cookieOptions(undefined));
}

function publicUser(user) {
    return {
        id: String(user._id),
        fullName: user.fullName,
        email: user.email,
        picture: user.picture || "",
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        authProvider: user.authProvider,
        themePreference: user.themePreference
    };
}

function otpDigest(userId, otp) {
    return createHash("sha256")
        .update(`${String(userId)}:${otp}:${process.env.JWT_SECRET}`)
        .digest("hex");
}

export function getOtpSendLimit(otpState, challengeId, now = new Date()) {
    const windowIsActive = otpState.sendWindowStartedAt &&
        now.getTime() - otpState.sendWindowStartedAt.getTime() < otpSendWindowMs;
    const sentForCurrentChallenge = otpState.codeChallengeId === challengeId;
    if (sentForCurrentChallenge && otpState.lastSentAt &&
        now.getTime() - otpState.lastSentAt.getTime() < otpResendDelayMs) {
        return "cooldown";
    }
    if (windowIsActive && otpState.sendCount >= otpMaxSendsPerWindow) {
        return "limit";
    }
    return null;
}

function equalDigest(left, right) {
    const leftBuffer = Buffer.from(left || "");
    const rightBuffer = Buffer.from(right || "");
    return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function hasValidGoogleIdentity(payload, clientId, now = Date.now()) {
    const validIssuer = payload?.iss === "https://accounts.google.com" || payload?.iss === "accounts.google.com";
    return Boolean(
        clientId &&
        payload?.aud === clientId &&
        validIssuer &&
        typeof payload.exp === "number" &&
        payload.exp * 1000 > now &&
        typeof payload.sub === "string" &&
        payload.sub &&
        validEmail(payload.email) &&
        payload.email_verified === true
    );
}

async function createSession(res, user, remember = false) {
    const now = new Date();
    const sessionTokenId = randomUUID();
    let replacedSession = false;
    for (const session of user.sessionHistory) {
        if (session.active) {
            session.active = false;
            session.logoutAt = now;
            replacedSession = true;
        }
    }
    if (replacedSession) user.lastLogoutAt = now;
    user.isLoggedIn = true;
    user.lastLoginAt = now;
    user.sessionTokenId = sessionTokenId;
    user.sessionHistory.push({sessionTokenId, loginAt: now, active: true});
    user.sessionHistory = user.sessionHistory.slice(-20);
    await user.save();
    setSessionCookie(res, user, sessionTokenId, remember);
}

async function invalidateCurrentSession(req) {
    const token = req.cookies[cookieName];
    if (!token) return;
    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") return;
        throw error;
    }
    if (!payload.jti) return;
    const now = new Date();
    await User.updateOne(
        {_id: payload.sub, sessionTokenId: payload.jti},
        {
            $set: {
                isLoggedIn: false,
                lastLogoutAt: now,
                sessionTokenId: null,
                "sessionHistory.$[session].active": false,
                "sessionHistory.$[session].logoutAt": now
            }
        },
        {arrayFilters: [{"session.sessionTokenId": payload.jti}]}
    );
}

async function getOtpChallenge(req) {
    const token = req.cookies[otpCookieName];
    if (!token) return null;
    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
        return null;
    }
    if (payload.purpose !== "email_otp" || !payload.jti) return null;
    const user = await User.findById(payload.sub).select("+pendingAuthTokenId");
    if (!user || user.pendingAuthTokenId !== payload.jti ||
        !user.pendingAuthExpiresAt || user.pendingAuthExpiresAt <= new Date()) return null;
    return user;
}

async function sendOtpForChallenge(user) {
    if (!hasSmtpConfiguration()) {
        return {status: 503, error: "Email verification is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM."};
    }
    const otpState = await OtpCode.findOne({userId: user._id}).select("+otpHash");
    if (!otpState || otpState.challengeId !== user.pendingAuthTokenId) {
        return {status: 401, error: "Your sign-in attempt expired. Please sign in again."};
    }
    const now = new Date();
    const limit = getOtpSendLimit(otpState, user.pendingAuthTokenId, now);
    if (limit === "cooldown") {
        return {status: 429, error: "Wait 60 seconds before requesting another code."};
    }
    if (limit === "limit") {
        return {status: 429, error: "Too many verification codes were requested. Try again later."};
    }

    const otp = String(randomInt(0, 1000000)).padStart(6, "0");
    otpState.otpHash = otpDigest(user._id, otp);
    otpState.codeChallengeId = user.pendingAuthTokenId;
    otpState.expiresAt = new Date(now.getTime() + otpLifetimeMs);
    otpState.attempts = 0;
    otpState.lastSentAt = now;
    user.pendingAuthExpiresAt = new Date(now.getTime() + otpLifetimeMs);
    const windowIsActive = otpState.sendWindowStartedAt &&
        now.getTime() - otpState.sendWindowStartedAt.getTime() < otpSendWindowMs;
    if (!windowIsActive) {
        otpState.sendWindowStartedAt = now;
        otpState.sendCount = 1;
    } else {
        otpState.sendCount += 1;
    }
    await otpState.save();
    await user.save();
    try {
        await sendOtpEmail(user.email, otp);
    } catch (error) {
        otpState.otpHash = undefined;
        otpState.codeChallengeId = null;
        otpState.expiresAt = null;
        otpState.lastSentAt = null;
        await otpState.save();
        if (error.status === 503) return {status: 503, error: error.message};
        console.error("Could not deliver a RedStore verification email.", error);
        return {status: 502, error: "The verification email could not be sent. Check the email server settings and try again."};
    }
    return {message: "A verification code was sent to your email.", expiresInSeconds: 600};
}

router.get("/config", (_req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json({googleClientId: process.env.GOOGLE_CLIENT_ID || ""});
});

router.post("/register", registrationLimiter, async (req, res) => {
    const fullName = String(req.body.fullName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (fullName.length < 2 || fullName.length > 100 ||
        !validEmail(email) ||
        password.length < 8 || password.length > 128) {
        return res.status(400).json({error: "Enter a valid name, email, and password with at least 8 characters."});
    }
    if (!hasSmtpConfiguration()) {
        return res.status(503).json({error: "Email verification is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM."});
    }

    const existing = await User.exists({email});
    if (existing) return res.status(409).json({error: "An account with this email already exists."});

    const passwordHash = await bcrypt.hash(password, 12);
    const challengeId = randomUUID();
    const user = await User.create({
        fullName,
        email,
        passwordHash,
        role: "customer",
        authProvider: "password",
        isEmailVerified: false,
        pendingAuthTokenId: challengeId,
        pendingAuthExpiresAt: new Date(Date.now() + otpLifetimeMs),
        pendingRememberMe: false
    });
    try {
        await OtpCode.create({userId: user._id, challengeId, attempts: 0});
    } catch (error) {
        await User.deleteOne({_id: user._id});
        throw error;
    }
    const delivery = await sendOtpForChallenge(user);
    if (delivery.error) {
        await OtpCode.deleteOne({userId: user._id});
        await User.deleteOne({_id: user._id});
        return res.status(delivery.status).json({error: delivery.error});
    }
    await invalidateCurrentSession(req);
    clearAuthCookies(res);
    setOtpChallengeCookie(res, user, challengeId);
    return res.status(201).json({
        user: publicUser(user),
        requiresOTP: true,
        verificationMode: "login",
        email: user.email,
        message: "Account created. Enter the verification code sent to your email to finish signing in.",
        expiresInSeconds: delivery.expiresInSeconds
    });
});

router.post("/login", loginLimiter, async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!validEmail(email) || !password) {
        return res.status(400).json({error: "Enter a valid email address and password."});
    }
    const user = await User.findOne({email}).select("+passwordHash");
    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
        return res.status(401).json({error: "Email or password is incorrect."});
    }
    if (!hasSmtpConfiguration()) {
        return res.status(503).json({error: "Email verification is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM."});
    }

    await invalidateCurrentSession(req);
    const challengeId = randomUUID();
    user.pendingAuthTokenId = challengeId;
    user.pendingAuthExpiresAt = new Date(Date.now() + otpLifetimeMs);
    user.pendingRememberMe = Boolean(req.body.remember);
    await user.save();
    await OtpCode.findOneAndUpdate(
        {userId: user._id},
        {
            $set: {challengeId, attempts: 0},
            $unset: {otpHash: 1, codeChallengeId: 1, expiresAt: 1}
        },
        {upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true}
    );
    setOtpChallengeCookie(res, user, challengeId);
    res.clearCookie(cookieName, cookieOptions(undefined));
    return res.json({
        requiresOTP: true,
        email: user.email,
        isEmailVerified: user.isEmailVerified
    });
});

async function handleOtpSend(req, res) {
    const user = await getOtpChallenge(req);
    if (!user) {
        res.clearCookie(otpCookieName, cookieOptions(undefined));
        return res.status(401).json({error: "Your sign-in attempt expired. Please sign in again."});
    }
    const delivery = await sendOtpForChallenge(user);
    if (delivery.error) return res.status(delivery.status).json({error: delivery.error});
    setOtpChallengeCookie(res, user, user.pendingAuthTokenId);
    return res.json(delivery);
}

router.post("/otp/send", otpSendLimiter, handleOtpSend);
router.post("/resend-otp", otpSendLimiter, handleOtpSend);

router.post("/otp/verify", otpVerifyLimiter, async (req, res) => {
    const code = String(req.body.otp || "").trim();
    if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({error: "Enter the 6-digit verification code."});
    }
    const challengeUser = await getOtpChallenge(req);
    if (!challengeUser) {
        res.clearCookie(otpCookieName, cookieOptions(undefined));
        return res.status(401).json({error: "Your sign-in attempt expired. Please sign in again."});
    }
    const user = await User.findById(challengeUser._id).select("+pendingAuthTokenId +sessionTokenId");
    const otpState = user ? await OtpCode.findOne({userId: user._id}).select("+otpHash") : null;
    if (!user || !otpState || otpState.challengeId !== user.pendingAuthTokenId ||
        otpState.codeChallengeId !== user.pendingAuthTokenId || !otpState.otpHash ||
        !otpState.expiresAt || otpState.expiresAt <= new Date()) {
        return res.status(400).json({error: "The code is missing or expired. Request a new one."});
    }
    if (otpState.attempts >= otpMaxAttempts) {
        otpState.otpHash = undefined;
        otpState.codeChallengeId = null;
        otpState.expiresAt = null;
        await otpState.save();
        return res.status(429).json({error: "Too many incorrect codes. Request a new verification code."});
    }
    if (!equalDigest(otpState.otpHash, otpDigest(user._id, code))) {
        otpState.attempts += 1;
        if (otpState.attempts >= otpMaxAttempts) {
            otpState.otpHash = undefined;
            otpState.codeChallengeId = null;
            otpState.expiresAt = null;
            await otpState.save();
            return res.status(429).json({error: "Too many incorrect codes. Request a new verification code."});
        }
        await otpState.save();
        const remaining = Math.max(0, otpMaxAttempts - otpState.attempts);
        return res.status(401).json({error: `That code is not correct. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`});
    }

    const remember = user.pendingRememberMe;
    user.isEmailVerified = true;
    user.pendingAuthTokenId = undefined;
    user.pendingAuthExpiresAt = undefined;
    user.pendingRememberMe = false;
    otpState.otpHash = undefined;
    otpState.codeChallengeId = null;
    otpState.expiresAt = null;
    otpState.attempts = 0;
    otpState.challengeId = randomUUID();
    await otpState.save();
    await createSession(res, user, remember);
    res.clearCookie(otpCookieName, cookieOptions(undefined));
    return res.json({user: publicUser(user)});
});

router.post("/google", loginLimiter, async (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const credential = String(req.body.credential || "");
    if (!clientId) {
        return res.status(503).json({error: "Google sign-in is not configured. Set GOOGLE_CLIENT_ID on the server."});
    }
    if (!credential) return res.status(401).json({error: "A Google identity credential is required."});

    let payload;
    try {
        const ticket = await new OAuth2Client(clientId).verifyIdToken({idToken: credential, audience: clientId});
        payload = ticket.getPayload();
    } catch {
        return res.status(401).json({error: "Google could not verify this sign-in. Please try again."});
    }
    if (!hasValidGoogleIdentity(payload, clientId)) {
        return res.status(401).json({error: "Google returned an invalid identity, audience, or unverified email. Please try again."});
    }

    let user = await User.findOne({googleId: payload.sub});
    if (!user) {
        user = await User.findOne({email: payload.email.toLowerCase()}).select("+passwordHash");
    }
    if (user) {
        user.googleId = payload.sub;
        user.email = payload.email.toLowerCase();
        user.authProvider = "google";
        user.isEmailVerified = true;
        if (payload.name) user.fullName = String(payload.name).slice(0, 100);
        user.picture = typeof payload.picture === "string" ? payload.picture : "";
        await user.save();
    } else {
        user = await User.create({
            fullName: String(payload.name || payload.email).slice(0, 100),
            email: payload.email.toLowerCase(),
            passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12),
            role: "customer",
            authProvider: "google",
            googleId: payload.sub,
            picture: typeof payload.picture === "string" ? payload.picture : "",
            isEmailVerified: true
        });
    }

    user.pendingAuthTokenId = undefined;
    user.pendingAuthExpiresAt = undefined;
    user.pendingRememberMe = false;
    await invalidateCurrentSession(req);
    await createSession(res, user, Boolean(req.body.remember));
    res.clearCookie(otpCookieName, cookieOptions(undefined));
    return res.json({user: publicUser(user)});
});

router.post("/logout", async (req, res) => {
    await invalidateCurrentSession(req);
    clearAuthCookies(res);
    return res.status(204).end();
});

router.patch("/preferences", async (req, res) => {
    if (!req.user) return res.status(401).json({error: "Sign in to save your preferences."});
    const themePreference = String(req.body.themePreference || "");
    if (!["light", "dark"].includes(themePreference)) {
        return res.status(400).json({error: "Choose either light or dark appearance."});
    }
    const user = await User.findByIdAndUpdate(
        req.user.id,
        {$set: {themePreference}},
        {new: true, runValidators: true}
    );
    if (!user) return res.status(401).json({error: "Your account is no longer available. Sign in again."});
    return res.json({user: publicUser(user)});
});

router.delete("/account", async (req, res) => {
    if (!req.user) return res.status(401).json({error: "Sign in before deleting your account."});
    const user = await User.findById(req.user.id).select("+sessionTokenId");
    if (!user) return res.status(404).json({error: "This account no longer exists."});
    const session = await User.startSession();
    try {
        await session.withTransaction(async () => {
            const [deletion] = await AccountDeletion.create([{
                userId: String(user._id),
                emailHash: createHmac("sha256", process.env.JWT_SECRET).update(user.email).digest("hex"),
                requestedAt: new Date()
            }], {session});
            await OtpCode.deleteOne({userId: user._id}).session(session);
            await Cart.deleteOne({userId: user._id}).session(session);
            await Wishlist.deleteOne({userId: user._id}).session(session);
            await Order.deleteMany({userId: user._id}).session(session);
            await Review.deleteMany({userId: user._id}).session(session);
            await SearchLog.deleteMany({userId: user._id}).session(session);
            await Feedback.deleteMany({userId: user._id}).session(session);
            const result = await User.deleteOne({_id: user._id}, {session});
            if (result.deletedCount !== 1) {
                const error = new Error("The account could not be deleted. Please try again.");
                error.status = 409;
                throw error;
            }
            deletion.status = "completed";
            deletion.completedAt = new Date();
            await deletion.save({session});
        });
    } catch (error) {
        if (error.status === 409) return res.status(409).json({error: error.message});
        if (error.code === 20 || /transaction numbers are only allowed|does not support transactions/i.test(error.message || "")) {
            return res.status(503).json({error: "Account deletion needs MongoDB transactions. Use Atlas or configure a local replica set."});
        }
        throw error;
    } finally {
        await session.endSession();
    }
    clearAuthCookies(res);
    return res.status(204).end();
});

router.get("/me", async (req, res) => {
    if (req.user) return res.json({user: req.user});
    clearAuthCookies(res);
    return res.json({user: null});
});

export default router;
