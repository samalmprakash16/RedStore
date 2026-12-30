import {Router} from "express";
import {randomUUID} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import multer from "multer";
import Product from "./models/Product.js";
import SearchLog from "./models/SearchLog.js";
import {analyzeVendorSubmission} from "./analyzer.js";
import {parseSearchQuery, rankProducts} from "./search.js";
import {BRAND_BADGES, BRAND_SCALES, classifyBrandScale, normalizeBrandScale} from "./brand.js";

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
    limits: {fileSize: 100 * 1024 * 1024, files: 4, fields: 32, fieldSize: 8000},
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
const memoryUpload = multer({
    storage: multer.memoryStorage(),
    limits: {fileSize: 5 * 1024 * 1024, files: 4, fields: 30, fieldSize: 8000},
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

export function validMediaUrl(value, fieldName = "Media URL") {
    const candidate = String(value || "").trim();
    if (!candidate) return "";
    if (/^\/images\/[\w .()-]+$/i.test(candidate) || /^\/media\/[\w.-]+$/i.test(candidate)) {
        return candidate;
    }
    let parsed;
    try {
        parsed = new URL(candidate);
    } catch {
        const error = new Error(`${fieldName} must be a secure HTTPS cloud URL or a supported local media path.`);
        error.status = 400;
        throw error;
    }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
        const error = new Error(`${fieldName} must be a secure HTTPS URL without embedded credentials.`);
        error.status = 400;
        throw error;
    }
    return parsed.href;
}

export function parseRotationUrls(value) {
    const values = Array.isArray(value) ? value : String(value || "").split(/[\n,]+/);
    const urls = values.map(item => validMediaUrl(item, "360° frame URL")).filter(Boolean);
    if (urls.length > 36) {
        const error = new Error("Provide no more than 36 rotation frame URLs.");
        error.status = 400;
        throw error;
    }
    return urls;
}

async function removeTemporaryUploads(files) {
    await Promise.all(files.filter(file => file.path).map(file =>
        fs.unlink(file.path).catch(error => {
            console.error("Could not remove a temporary product upload.", error);
        })
    ));
}

function parseVendorMedia(req, res, next) {
    if (!req.is("multipart/form-data")) return next();
    const parse = process.env.VERCEL ? memoryUpload : upload;
    if (!process.env.VERCEL) {
        fs.mkdir(mediaDirectory, {recursive: true}).then(() => {
            parse(req, res, error => {
                if (error) {
                    removeTemporaryUploads(Object.values(req.files || {}).flat())
                        .then(() => next(error))
                        .catch(next);
                    return;
                }
                return next();
            });
        }).catch(next);
        return;
    }
    parse(req, res, error => {
        if (error) return next(error);
        const files = Object.values(req.files || {}).flat();
        if (files.length) {
            return res.status(503).json({
                error: "This Vercel deployment accepts cloud media URLs, not uploaded files. Add HTTPS image/video URLs instead."
            });
        }
        return next();
    });
}

router.get("/search", async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 180);
    const category = String(req.query.category || "").trim().slice(0, 60);
    const requestedStoreCategory = String(req.query.storeCategory || "").trim();
    const storeCategory = ["sports", "grocery", "tech", "books", "home", "all"].includes(requestedStoreCategory)
        ? requestedStoreCategory : "";
    const requestedBrandScale = String(req.query.brandScale || "").trim();
    const brandScale = BRAND_SCALES.includes(requestedBrandScale) ? requestedBrandScale : "";
    const brandName = String(req.query.brandName || "").trim().slice(0, 120);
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
    if (brandScale || parsed.brandScale) filters.brandScale = brandScale || parsed.brandScale;
    if (brandName) filters.brandName = new RegExp(`^${brandName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");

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
    if (q) {
        void SearchLog.create({
            userId: req.user?.id || null,
            query: q,
            storeCategory: effectiveStoreCategory || "all",
            brandName,
            brandScale: brandScale || parsed.brandScale || "",
            resultCount: totalResults
        }).catch(error => console.error("Could not store catalog search analytics.", error.message));
    }
    return res.json({
        items,
        totalResults,
        page,
        pageSize,
        hasMore: start + items.length < totalResults,
        storeCategory: effectiveStoreCategory || "all"
    });
});

export async function listBrands(req, res) {
    const requestedStoreCategory = String(req.query.storeCategory || "").trim();
    const storeCategory = ["sports", "grocery", "tech", "books", "home"].includes(requestedStoreCategory)
        ? requestedStoreCategory : "";
    const requestedScale = String(req.query.brandScale || "").trim();
    const match = {
        brandName: {$type: "string", $ne: ""},
        brandScale: {$in: BRAND_SCALES}
    };
    if (storeCategory) match.storeCategory = storeCategory;
    if (BRAND_SCALES.includes(requestedScale)) match.brandScale = requestedScale;
    const brands = await Product.aggregate([
        {$match: match},
        {$group: {
            _id: {
                name: {$toLower: {$trim: {input: "$brandName"}}},
                scale: "$brandScale"
            },
            brandName: {$first: "$brandName"},
            brandScale: {$first: "$brandScale"},
            brandOrigin: {$first: "$brandOrigin"},
            brandBadge: {$first: "$brandBadge"},
            productCount: {$sum: 1}
        }},
        {$sort: {brandScale: 1, brandName: 1}},
        {$project: {_id: 0, brandName: 1, brandScale: 1, brandOrigin: 1, brandBadge: 1, productCount: 1}}
    ]);
    return res.json({brands});
}

router.get("/brands", listBrands);

router.get("/:id", async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({error: "Product not found."});
    const product = await Product.findById(req.params.id).lean();
    if (!product) return res.status(404).json({error: "Product not found."});
    return res.json({product});
});

router.post("/", requireSession, requireDeveloper, parseVendorMedia, async (req, res) => {
    const files = Object.values(req.files || {}).flat();
    try {
        const categoryOverride = String(req.body.storeCategory || "auto").trim().toLowerCase();
        const scaleOverride = String(req.body.brandScale || "auto").trim();
        if (categoryOverride !== "auto" &&
            !["sports", "grocery", "tech", "books", "home"].includes(categoryOverride)) {
            await removeTemporaryUploads(files);
            return res.status(400).json({error: "Choose Auto-detect or a supported product category."});
        }
        if (scaleOverride !== "auto" && scaleOverride !== "" && !normalizeBrandScale(scaleOverride)) {
            await removeTemporaryUploads(files);
            return res.status(400).json({error: "Choose Auto-detect or one of the supported brand scales."});
        }
        const submission = analyzeVendorSubmission(req.body, files);
        const media = {
            frontUrl: validMediaUrl(req.body.frontUrl, "Front image URL") || mediaUrl(req.files?.front?.[0]),
            sideUrl: validMediaUrl(req.body.sideUrl, "Side image URL") || mediaUrl(req.files?.side?.[0]),
            backUrl: validMediaUrl(req.body.backUrl, "Back image URL") || mediaUrl(req.files?.back?.[0]),
            videoUrl: validMediaUrl(req.body.videoUrl, "Video URL") || mediaUrl(req.files?.video?.[0]),
            rotationUrls: parseRotationUrls(req.body.rotationUrls)
        };
        if (!media.frontUrl) {
            await removeTemporaryUploads(files);
            return res.status(400).json({error: "Provide a front image URL or upload a front photo. Side and back views are optional."});
        }
        if (!submission.name || !submission.region || !submission.category ||
            !submission.brandName || !submission.brandScale ||
            !Number.isFinite(submission.price) || submission.price <= 0 ||
            !Number.isFinite(submission.mrp) || submission.mrp < submission.price ||
            !Number.isInteger(submission.stockCount) || submission.stockCount < 0 ||
            !submission.priceRange || !String(req.body.rawDetails || "").trim()) {
            await removeTemporaryUploads(files);
            return res.status(400).json({error: "Complete the required product, brand name and scale, region, pricing, stock, and vendor-details fields."});
        }
        const product = await Product.create({...submission, media});
        return res.status(201).json({product});
    } catch (error) {
        await removeTemporaryUploads(files);
        throw error;
    }
});

router.patch("/:id", requireSession, requireDeveloper, async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({error: "Product not found."});
    const updates = {};
    if (req.body.price !== undefined) updates.price = Number(req.body.price);
    if (req.body.mrp !== undefined) updates.mrp = Number(req.body.mrp);
    if (req.body.stockCount !== undefined) updates.stockCount = Number(req.body.stockCount);
    const requestedScale = req.body.brandScale === undefined ? undefined : String(req.body.brandScale);
    if (requestedScale !== undefined && requestedScale !== "auto" && !normalizeBrandScale(requestedScale)) {
        return res.status(400).json({error: "Choose Auto-detect or one of the supported brand scales."});
    }
    if ((!Object.keys(updates).length && requestedScale === undefined) ||
        Object.values(updates).some(value => !Number.isFinite(value))) {
        return res.status(400).json({error: "Provide a valid price, M.R.P., stock count, or brand scale update."});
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
    if (requestedScale !== undefined) {
        existing.brandScaleMode = requestedScale === "auto" ? "auto" : "manual";
    }
    if (requestedScale !== undefined || updates.price !== undefined) {
        const mode = existing.brandScaleMode || "auto";
        const scale = mode === "manual" && requestedScale !== "auto"
            ? normalizeBrandScale(requestedScale) || existing.brandScale
            : classifyBrandScale({
                price,
                storeCategory: existing.storeCategory,
                brandName: existing.brandName,
                signals: [
                    existing.name, existing.category, existing.subLabel,
                    existing.description, existing.priceRange,
                    existing.specifications?.brand, existing.specifications?.material
                ].join(" ")
            });
        existing.brandScale = scale;
        existing.brandBadge = BRAND_BADGES[scale] || "";
    }
    await existing.save();
    return res.json({product: existing});
});

router.delete("/:id", requireSession, requireDeveloper, async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({error: "Product not found."});
    const result = await Product.deleteOne({_id: req.params.id});
    if (result.deletedCount !== 1) return res.status(404).json({error: "Product not found."});
    return res.status(204).end();
});

export default router;
