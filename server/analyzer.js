import {CATEGORY_TERMS, normalizeText} from "./search.js";

const SECTION_RULES = [
    ["grocery", /\b(grocery|fresh|fruit|snack|pantry|food|atta|rice|dal|ghee|oil|almond|apple|vegetable)\b/i],
    ["tech", /\b(computer|laptop|smartphone|phone|tech|device|accessor|audio|keyboard|mouse|monitor|ssd|tablet)\b/i],
    ["books", /\b(book|study|notebook|reading|novel|fiction|exam|programming|paperback|hardcover)\b/i],
    ["home", /\b(home|living|appliance|kitchen|fridge|decor|furniture|lamp|chair|bedsheet|pillow|curtain)\b/i]
];

function inferStoreCategory(text) {
    return SECTION_RULES.find(([, pattern]) => pattern.test(text))?.[0] || "sports";
}

function inferGender(text) {
    if (/\b(women|woman|female|ladies|lady|girl|girls|womens)\b/i.test(text)) return "women";
    if (/\b(men|man|male|mens|boy|boys)\b/i.test(text)) return "men";
    return "unisex";
}

function inferTier(price, range, text) {
    const normalized = normalizeText(`${range} ${text}`);
    if (/\b(budget|cheap|affordable|economy)\b/.test(normalized)) return "budget";
    if (/\b(premium|luxury|luxurious)\b/.test(normalized)) return "premium";
    if (/\b(midrange|mid range)\b/.test(normalized)) return "midrange";
    return price <= 1500 ? "budget" : price <= 15000 ? "midrange" : "premium";
}

function keywordsFor(text, storeCategory, mediaMetadata) {
    const normalized = normalizeText(text);
    const terms = CATEGORY_TERMS[storeCategory] || [];
    const matched = terms.filter(term => normalized.includes(normalizeText(term)));
    const fileTokens = mediaMetadata.flatMap(item => normalizeText(item.originalname).split(" "));
    const nameTokens = normalized.split(" ").filter(word => word.length > 2);
    return [...new Set([...matched, ...nameTokens, ...fileTokens])].slice(0, 120);
}

export function analyzeVendorSubmission(input, mediaFiles = []) {
    const name = String(input.name || "").trim();
    const productType = String(input.productType || "").trim();
    const rawDetails = String(input.rawDetails || "").trim();
    const region = String(input.region || "").trim();
    const priceRange = String(input.priceRange || "").trim();
    const price = Number(input.price);
    const mrp = Number(input.mrp);
    const stockCount = Number(input.stockCount);
    const analysisText = [name, productType, rawDetails, region, priceRange].join(" ");
    const storeCategory = inferStoreCategory(`${analysisText} ${productType}`);
    const category = productType || ({
        sports: "Sports & Watches", grocery: "Groceries", tech: "Computers",
        books: "Books", home: "Home & Living"
    })[storeCategory];
    const mediaMetadata = mediaFiles.map(file => ({
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size
    }));
    const imageCount = mediaMetadata.filter(file => file.mimetype.startsWith("image/")).length;
    const videoCount = mediaMetadata.filter(file => file.mimetype.startsWith("video/")).length;
    const detailParagraph = rawDetails || `${name} is a ${productType || storeCategory} product offered in ${region}.`;
    const description = `${name} is listed in ${category} and sourced from ${region}. ${detailParagraph} Price range: ${priceRange}. Vendor price and M.R.P. are provided in Indian rupees. Product media includes ${imageCount} photo${imageCount === 1 ? "" : "s"}${videoCount ? " and an optional video" : ""}.`;

    return {
        name, region, category, storeCategory, subLabel: productType || category,
        gender: inferGender(analysisText), tier: inferTier(price, priceRange, analysisText),
        price, priceRange, mrp, stockCount, inStock: stockCount > 0,
        media: {
            frontUrl: "", sideUrl: "", backUrl: "", videoUrl: ""
        },
        keywords: keywordsFor(analysisText, storeCategory, mediaMetadata),
        description
    };
}
