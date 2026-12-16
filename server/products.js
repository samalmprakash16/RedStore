import {Router} from "express";
import {randomUUID} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import multer from "multer";
import Product from "./models/Product.js";
import {analyzeVendorSubmission} from "./analyzer.js";
import {parseSearchQuery, rankProducts} from "./search.js";

const router = Router();
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mediaDirectory = path.resolve(projectRoot, "storage", "media");

const acceptedMimes = new Set([
    "image/jpeg", "image/png", "image/webp", "image/avif",
    "video/mp4", "video/webm", "video/quicktime"
]);
const mediaExtensions = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/avif": ".avif",
    "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov"
};
const upload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, callback) => callback(null, mediaDirectory),
        filename: (_req, file, callback) => {
            callback(null, `${randomUUID()}${mediaExtensions[file.mimetype]}`);
        }
    }),
    limits: {fileSize: 100 * 1024 * 1024, files: 4, fields: 20, fieldSize: 8000},
    fileFilter: (_req, file, callback) => {
        if (!acceptedMimes.has(file.mimetype)) {
            const error = new Error("Upload JPEG, PNG, WebP or AVIF photos and MP4, WebM or MOV videos only.");
            error.status = 400;
            return callback(error);
        }
        return callback(null, true);
    }
}).fields([
    {name: "front", maxCount: 1}, {name: "side", maxCount: 1},
    {name: "back", maxCount: 1}, {name: "video", maxCount: 1}
]);

export function requireSession(req, res, next) {
    if (!req.user) return res.status(401).json({error: "Sign in to continue."});
    return next();
}

export function requireDeveloper(req, res, next) {
    if (!req.user || !["developer", "admin"].includes(req.user.role)) {
        return res.status(403).json({error: "Developer access is required."});
    }
    return next();
}

function mediaUrl(file) {
    return file ? `/media/${encodeURIComponent(file.filename)}` : "";
}

router.get("/search", async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 180);
    const category = String(req.query.category || "").trim().slice(0, 60);
    const requestedStoreCategory = String(req.query.storeCategory || "").trim();
    const storeCategory = ["sports", "grocery", "tech", "books", "home", "all"].includes(requestedStoreCategory)
        ? requestedStoreCategory : "";
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const pageSize = Math.min(50, Math.max(1, Math.floor(Number(req.query.pageSize) || 8)));
    const parsed = parseSearchQuery(q);
    const categorySlug = category.toLowerCase();
    const categoryToStoreCategory = {
        sports: "sports", grocery: "grocery", computers: "tech", tech: "tech", books: "books", home: "home"
    };
    const effectiveStoreCategory = parsed.inferredStoreCategory || storeCategory || categoryToStoreCategory[categorySlug];
    const filters = {};
    if (effectiveStoreCategory && effectiveStoreCategory !== "all") filters.storeCategory = effectiveStoreCategory;
    if (category && categorySlug !== "all" && !categoryToStoreCategory[categorySlug]) {
        filters.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    }
    if (parsed.maxPrice !== null) filters.price = {$lte: parsed.maxPrice};
    if (parsed.gender) filters.gender = {$in: [parsed.gender, "unisex"]};
    if (parsed.tier) filters.tier = parsed.tier;

    const candidates = await Product.find(filters).lean();
    const ranked = rankProducts(candidates, parsed);
    const sort = String(req.query.sort || "featured");
    if (sort === "price-low") ranked.sort((a, b) => a.price - b.price);
    if (sort === "price-high") ranked.sort((a, b) => b.price - a.price);
    if (sort === "rating") ranked.sort((a, b) => b.rating - a.rating || Number(b.inStock) - Number(a.inStock));
    if (sort === "discount") ranked.sort((a, b) =>
        ((b.mrp - b.price) / b.mrp) - ((a.mrp - a.price) / a.mrp)
    );
    const totalResults = ranked.length;
    const start = (page - 1) * pageSize;
    const items = ranked.slice(start, start + pageSize);
    return res.json({
        items,
        totalResults,
        page,
        pageSize,
        hasMore: start + items.length < totalResults,
        storeCategory: effectiveStoreCategory || "all"
    });
});

router.get("/:id", async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({error: "Product not found."});
    const product = await Product.findById(req.params.id).lean();
    if (!product) return res.status(404).json({error: "Product not found."});
    return res.json({product});
});

router.post("/", requireSession, requireDeveloper, async (req, res, next) => {
    if (process.env.VERCEL) {
        return res.status(503).json({
            error: "Vendor media uploads need persistent object storage, which is not configured for this Vercel deployment."
        });
    }
    try {
        await fs.mkdir(mediaDirectory, {recursive: true});
        return next();
    } catch (error) {
        return next(error);
    }
}, (req, res, next) => {
    upload(req, res, async error => {
        if (error) {
            const files = Object.values(req.files || {}).flat();
            await Promise.all(files.map(file => fs.unlink(file.path).catch(cleanupError => {
                console.error("Could not remove a rejected media upload.", cleanupError);
            })));
            return next(error);
        }
        return next();
    });
}, async (req, res) => {
    const files = Object.values(req.files || {}).flat();
    try {
        if (!req.files?.front?.[0] || !req.files?.side?.[0] || !req.files?.back?.[0]) {
            await Promise.all(files.map(file => fs.unlink(file.path)));
            return res.status(400).json({error: "Upload front, side, and back product photos. Video is optional."});
        }
        const submission = analyzeVendorSubmission(req.body, files);
        if (!submission.name || !submission.region || !submission.category ||
            !Number.isFinite(submission.price) || submission.price <= 0 ||
            !Number.isFinite(submission.mrp) || submission.mrp < submission.price ||
            !Number.isInteger(submission.stockCount) || submission.stockCount < 0 ||
            !submission.priceRange || !String(req.body.rawDetails || "").trim()) {
            await Promise.all(files.map(file => fs.unlink(file.path).catch(cleanupError => {
                console.error("Could not remove an invalid product upload.", cleanupError);
            })));
            return res.status(400).json({error: "Complete the required product, region, pricing, stock, and vendor-details fields."});
        }
        const media = {
            frontUrl: mediaUrl(req.files?.front?.[0]),
            sideUrl: mediaUrl(req.files?.side?.[0]),
            backUrl: mediaUrl(req.files?.back?.[0]),
            videoUrl: mediaUrl(req.files?.video?.[0])
        };
        const product = await Product.create({...submission, media});
        return res.status(201).json({product});
    } catch (error) {
        await Promise.all(files.map(file => fs.unlink(file.path).catch(cleanupError => {
            console.error("Could not remove an unreferenced media upload.", cleanupError);
        })));
        throw error;
    }
});

router.patch("/:id", requireSession, requireDeveloper, async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({error: "Product not found."});
    const updates = {};
    if (req.body.price !== undefined) updates.price = Number(req.body.price);
    if (req.body.mrp !== undefined) updates.mrp = Number(req.body.mrp);
    if (req.body.stockCount !== undefined) updates.stockCount = Number(req.body.stockCount);
    if (!Object.keys(updates).length || Object.values(updates).some(value => !Number.isFinite(value))) {
        return res.status(400).json({error: "Provide at least one valid price, M.R.P., or stock update."});
    }
    const existing = await Product.findById(req.params.id);
    if (!existing) return res.status(404).json({error: "Product not found."});
    const price = updates.price ?? existing.price;
    const mrp = updates.mrp ?? existing.mrp;
    const stockCount = updates.stockCount ?? existing.stockCount;
    if (price <= 0 || mrp < price || stockCount < 0 || !Number.isInteger(stockCount)) {
        return res.status(400).json({error: "Price must be positive, M.R.P. must be at least the price, and stock must be a whole number of zero or more."});
    }
    existing.price = price;
    existing.mrp = mrp;
    existing.stockCount = stockCount;
    existing.inStock = stockCount > 0;
    await existing.save();
    return res.json({product: existing});
});

export default router;
