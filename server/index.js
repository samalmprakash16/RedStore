import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import {rateLimit} from "express-rate-limit";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import path from "node:path";
import {fileURLToPath} from "node:url";
import authRouter from "./auth.js";
import feedbackRouter from "./feedback.js";
import productsRouter, {listBrands, requireSession} from "./products.js";
import User from "./models/User.js";
import {connectDatabase, disconnectDatabase} from "./db.js";

const app = express();
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mediaRoot = path.resolve(projectRoot, "storage", "media");
const staticRoot = process.env.VERCEL ? path.join(projectRoot, "public") : projectRoot;
const port = Number(process.env.PORT) || 3000;
const sessionCookie = "redstore_session";
const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/redstore_india";
let databasePromise;

function hasValidJwtSecret() {
    return typeof process.env.JWT_SECRET === "string" && process.env.JWT_SECRET.length >= 32;
}

function ensureDatabase() {
    if (mongoose.connection.readyState === 1) return Promise.resolve();
    if (!databasePromise) {
        databasePromise = connectDatabase(mongoUri).catch(error => {
            databasePromise = null;
            throw error;
        });
    }
    return databasePromise;
}

mongoose.connection.on("disconnected", () => {
    databasePromise = null;
});

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);
app.use(helmet({
    crossOriginOpenerPolicy: {policy: "same-origin-allow-popups"},
    referrerPolicy: {policy: "strict-origin-when-cross-origin"},
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.tailwindcss.com", "https://accounts.google.com/gsi/client"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net", "https://accounts.google.com"],
            fontSrc: ["'self'", "data:", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net"],
            imgSrc: ["'self'", "https:", "data:", "blob:"],
            mediaSrc: ["'self'", "https:", "blob:"],
            connectSrc: ["'self'", "https://accounts.google.com", "https://oauth2.googleapis.com"],
            objectSrc: ["'none'"],
            frameAncestors: ["'self'"],
            frameSrc: ["'self'", "https://accounts.google.com"]
        }
    }
}));
app.use(express.json({limit: "1mb"}));
app.use(cookieParser());
app.use("/api", rateLimit({
    windowMs: 60 * 1000,
    limit: 240,
    standardHeaders: "draft-8",
    legacyHeaders: false
}));

app.get("/api/health", async (_req, res) => {
    try {
        await ensureDatabase();
        return res.json({status: "ok", database: "connected"});
    } catch (error) {
        console.error("MongoDB health check failed.", error.message);
        return res.status(503).json({status: "database-unavailable", database: "disconnected"});
    }
});

app.use("/api", async (_req, _res, next) => {
    try {
        await ensureDatabase();
        next();
    } catch (error) {
        next(error);
    }
});

app.use("/media", express.static(mediaRoot, {
    dotfiles: "deny",
    fallthrough: false,
    immutable: true,
    maxAge: "1y",
    setHeaders(res) {
        res.setHeader("X-Content-Type-Options", "nosniff");
    }
}));

app.use("/api", async (req, _res, next) => {
    const token = req.cookies[sessionCookie];
    if (!token || !hasValidJwtSecret()) return next();
    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        if (!payload.jti) return next();
        const user = await User.findOne({
            _id: payload.sub,
            isLoggedIn: true,
            sessionTokenId: payload.jti,
            isEmailVerified: true
        });
        if (user) req.user = {
            id: String(user._id),
            role: user.role,
            fullName: user.fullName,
            email: user.email,
            isEmailVerified: user.isEmailVerified,
            authProvider: user.authProvider,
            picture: user.picture,
            themePreference: user.themePreference
        };
    } catch (error) {
        if (error.name !== "JsonWebTokenError" && error.name !== "TokenExpiredError") return next(error);
    }
    return next();
});

app.use("/api/auth", (req, res, next) => {
    if (req.path === "/config" || req.path === "/me") return next();
    if (!hasValidJwtSecret()) {
        return res.status(503).json({
            error: "Authentication is not configured. Set JWT_SECRET to a random value of at least 32 characters."
        });
    }
    return next();
}, authRouter);
app.use("/api/feedback", (req, res, next) => {
    if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({error: "The feedback database is not connected. Please try again later."});
    }
    return next();
}, feedbackRouter);
app.get("/api/brands", listBrands);
app.use("/api/products", (req, res, next) => {
    if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({error: "The product database is not connected. Check MONGODB_URI and MongoDB availability."});
    }
    return next();
}, productsRouter);

app.use((req, res, next) => {
    const blockedPath = /^\/(?:server|node_modules|storage|\.git|\.vscode)(?:\/|$)/i.test(req.path) ||
        /^\/(?:package(?:-lock)?\.json|\.env(?:\..*)?)$/i.test(req.path);
    if (blockedPath) return res.status(404).end();
    return next();
});
app.use(express.static(staticRoot, {dotfiles: "deny", index: "index.html", extensions: ["html"]}));

app.use((req, res) => {
    if (req.path.startsWith("/api/")) return res.status(404).json({error: "API endpoint not found."});
    return res.status(404).send("Not found");
});

app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status === 400 ? 400 :
        error.name === "MulterError" ? (error.code === "LIMIT_FILE_SIZE" ? 413 : 400) :
        error.name === "ValidationError" || error.name === "CastError" ? 400 :
            error.code === 11000 ? 409 :
                mongoose.connection.readyState !== 1 ? 503 : 500;
    if (status >= 500) console.error("RedStore request failed.", error);
    const message = status === 503
        ? "The database is temporarily unavailable. Check the MongoDB connection and try again."
        : status === 413 ? "The uploaded file exceeds the 100 MB size limit."
            : status === 400 ? (error.message || "The request was not valid.")
                : status === 409 ? "A record with the same unique value already exists."
                    : "An unexpected server error occurred.";
    return res.status(status).json({error: message});
});

const isDirectExecution = process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
    const server = app.listen(port, () => {
        console.info(`RedStore API and web app listening on http://127.0.0.1:${port}`);
        ensureDatabase()
            .then(() => console.info("MongoDB connected; catalog API is ready."))
            .catch(error => console.error("MongoDB connection failed. Set MONGODB_URI and start MongoDB.", error.message));
    });

    async function shutdown(signal) {
        console.info(`Received ${signal}; shutting down RedStore.`);
        server.close(async () => {
            await disconnectDatabase();
            process.exit(0);
        });
    }

    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

export default app;
