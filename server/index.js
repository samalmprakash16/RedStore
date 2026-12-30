import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import {rateLimit} from "express-rate-limit";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import authRouter from "./auth.js";
import feedbackRouter from "./feedback.js";
import productsRouter, {listBrands, requireSession} from "./products.js";
import shopRouter from "./shop.js";
import Product from "./models/Product.js";
import User from "./models/User.js";
import {connectDatabase, disconnectDatabase} from "./db.js";

const app = express();
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mediaRoot = path.resolve(projectRoot, "storage", "media");
const staticRoot = process.env.VERCEL ? path.join(projectRoot, "public") : projectRoot;
const port = Number(process.env.PORT) || 3000;
const sessionCookie = "redstore_session";
const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/redstore_india";
const publicSiteUrl = String(process.env.PUBLIC_SITE_URL || "https://red-store-lemon.vercel.app").replace(/\/+$/, "");
let databasePromise;

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
}

function escapeXml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
    })[character]);
}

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
app.use("/api", shopRouter);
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

app.get("/robots.txt", (_req, res) => {
    return res.type("text/plain").sendFile(path.join(projectRoot, "public", "robots.txt"));
});
app.get("/sitemap.xml", async (_req, res, next) => {
    try {
        await ensureDatabase();
    } catch (error) {
        return next(error);
    }
    const products = await Product.find({}, "_id updatedAt").sort({updatedAt: -1}).limit(50000).lean();
    const urls = [
        `<url><loc>${escapeXml(`${publicSiteUrl}/`)}</loc></url>`,
        ...products.map(product => {
            const lastmod = product.updatedAt ? `<lastmod>${new Date(product.updatedAt).toISOString()}</lastmod>` : "";
            return `<url><loc>${escapeXml(`${publicSiteUrl}/products/${product._id}`)}</loc>${lastmod}</url>`;
        })
    ];
    return res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`);
});
app.get("/products/:id", async (req, res, next) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return next();
    try {
        await ensureDatabase();
    } catch (error) {
        return next(error);
    }
    const product = await Product.findById(req.params.id).lean();
    if (!product) return res.status(404).send("Product not found");
    const canonical = `${publicSiteUrl}/products/${product._id}`;
    const imagePath = product.media?.frontUrl || "/images/redstore.png";
    const image = /^https:\/\//i.test(imagePath) ? imagePath : `${publicSiteUrl}${imagePath.startsWith("/") ? "" : "/"}${imagePath}`;
    const description = String(product.description || "Product details and current availability from RedStore India.").slice(0, 300);
    const graph = [
        {
            "@type": "Organization",
            "@id": `${publicSiteUrl}/#organization`,
            name: "RedStore India",
            url: `${publicSiteUrl}/`,
            logo: `${publicSiteUrl}/images/redstore.png`
        },
        {
            "@type": "Product",
            name: product.name,
            description,
            image,
            sku: product.specifications?.sku || undefined,
            brand: {"@type": "Brand", name: product.brandName || "RedStore India"},
            offers: {
                "@type": "Offer",
                url: canonical,
                priceCurrency: "INR",
                price: Number(product.price).toFixed(2),
                availability: product.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock"
            },
            ...(Number(product.rating) > 0 && Number(product.reviews) > 0 ? {
                aggregateRating: {
                    "@type": "AggregateRating",
                    ratingValue: Number(product.rating).toFixed(2),
                    reviewCount: Number(product.reviews)
                }
            } : {})
        }
    ];
    const indexPath = path.join(staticRoot, "index.html");
    let html;
    try {
        html = await readFile(indexPath, "utf8");
    } catch (error) {
        return next(error);
    }
    const title = `${product.name} | RedStore India`;
    html = html
        .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)
        .replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${escapeHtml(description)}">`)
        .replace(/<link rel="canonical" href="[^"]*">/i, `<link rel="canonical" href="${escapeHtml(canonical)}">`)
        .replace(/<meta property="og:type" content="[^"]*">/i, '<meta property="og:type" content="product">')
        .replace(/<meta property="og:title" content="[^"]*">/i, `<meta property="og:title" content="${escapeHtml(title)}">`)
        .replace(/<meta property="og:description" content="[^"]*">/i, `<meta property="og:description" content="${escapeHtml(description)}">`)
        .replace(/<meta property="og:url" content="[^"]*">/i, `<meta property="og:url" content="${escapeHtml(canonical)}">`)
        .replace(/<meta property="og:image" content="[^"]*">/i, `<meta property="og:image" content="${escapeHtml(image)}">`)
        .replace(/<meta name="twitter:title" content="[^"]*">/i, `<meta name="twitter:title" content="${escapeHtml(title)}">`)
        .replace(/<meta name="twitter:description" content="[^"]*">/i, `<meta name="twitter:description" content="${escapeHtml(description)}">`)
        .replace(/<meta name="twitter:image" content="[^"]*">/i, `<meta name="twitter:image" content="${escapeHtml(image)}">`)
        .replace(/<script id="structuredData" type="application\/ld\+json">[\s\S]*?<\/script>/i, `<script id="structuredData" type="application/ld+json">${JSON.stringify({"@context": "https://schema.org", "@graph": graph}).replace(/</g, "\\u003c")}</script>`);
    return res.type("html").send(html);
});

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
