import {CATEGORY_TERMS, normalizeText} from "./search.js";
import {BRAND_BADGES, classifyBrandScale, normalizeBrandScale} from "./brand.js";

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

function specificationValue(inputValue, rawDetails, patterns, maxLength) {
    const entered = String(inputValue || "").trim();
    if (entered) return entered.slice(0, maxLength);
    for (const pattern of patterns) {
        const match = rawDetails.match(pattern);
        if (match?.[1]) return match[1].trim().slice(0, maxLength);
    }
    return "";
}

export function analyzeVendorSubmission(input, mediaFiles = []) {
    const name = String(input.name || "").trim();
    const productType = String(input.productType || "").trim();
    const categoryOverride = String(input.storeCategory || "auto").trim().toLowerCase();
    const rawDetails = String(input.rawDetails || "").trim();
    const region = String(input.region || "").trim();
    const priceRange = String(input.priceRange || "").trim();
    const price = Number(input.price);
    const mrp = Number(input.mrp);
    const stockCount = Number(input.stockCount);
    const brandName = specificationValue(input.brandName || input.brand, rawDetails, [
        /(?:^|[\n;])\s*Brand Name\s*:\s*([^\n;]+)/i,
        /(?:^|[\n;])\s*Brand\s*:\s*([^\n;]+)/i,
        /(?:^|[\n;])\s*Manufacturer\s*:\s*([^\n;]+)/i
    ], 120);
    const brandOrigin = specificationValue(input.brandOrigin, rawDetails, [
        /(?:^|[\n;])\s*Brand Origin\s*:\s*([^\n;]+)/i,
        /(?:^|[\n;])\s*Brand Location\s*:\s*([^\n;]+)/i
    ], 120);
    const storeCategory = ["sports", "grocery", "tech", "books", "home"].includes(categoryOverride)
        ? categoryOverride : inferStoreCategory([name, productType, rawDetails, region, brandName].join(" "));
    const brandScale = classifyBrandScale({
        explicitScale: input.brandScale,
        price,
        storeCategory,
        brandName,
        signals: [input.brandBadge, rawDetails, priceRange, name, productType].join(" ")
    });
    const brandBadge = BRAND_BADGES[brandScale] || "";
    const productTypeLabel = productType.toLowerCase() === "auto" ? "" : productType;
    const analysisText = [name, productTypeLabel, rawDetails, region, priceRange, brandName, brandOrigin, brandScale, brandBadge].join(" ");
    const category = productTypeLabel || ({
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
    const detailParagraph = rawDetails || `${name} is a ${productTypeLabel || storeCategory} product offered in ${region}.`;
    const description = `${name} is listed in ${category} and sourced from ${region}. ${detailParagraph} Price range: ${priceRange}. Vendor price and M.R.P. are provided in Indian rupees. Product media includes ${imageCount} photo${imageCount === 1 ? "" : "s"}${videoCount ? " and an optional video" : ""}.`;
    const labeled = label => new RegExp(`(?:^|[\\n;])\\s*${label}\\s*:\\s*([^\\n;]+)`, "i");
    const specifications = {
        mfgDate: specificationValue(input.mfgDate, rawDetails, [
            labeled("Mfg\\.?\\s*Date"), labeled("Manufacturing Date"), labeled("Manufactured On")
        ], 40),
        expiryOrWarranty: specificationValue(input.expiryOrWarranty, rawDetails, [
            labeled("Best Before"), labeled("Expiry Date"), labeled("Expires"), labeled("Expiry")
        ], 120),
        modelReleaseYear: specificationValue(input.modelReleaseYear, rawDetails, [
            labeled("Model Release Year"), labeled("Release Year")
        ], 20),
        brand: specificationValue(input.brand || brandName, rawDetails, [labeled("Brand"), labeled("Manufacturer")], 120),
        countryOfOrigin: specificationValue(input.countryOfOrigin, rawDetails, [
            labeled("Country of Origin"), labeled("Made In"), labeled("Origin Country")
        ], 80),
        material: specificationValue(input.material, rawDetails, [
            labeled("Material"), labeled("Build"), labeled("Ingredients")
        ], 240),
        dimensionsWeight: specificationValue(input.dimensionsWeight, rawDetails, [
            labeled("Dimensions?\\s*(?:&\\s*)?(?:Weight|Net Weight|Quantity)?"),
            labeled("Net Weight"), labeled("Quantity")
        ], 160),
        warrantyPeriod: specificationValue(input.warrantyPeriod, rawDetails, [
            labeled("Warranty Period"), labeled("Warranty"), labeled("Guarantee")
        ], 120),
        careInstructions: specificationValue(input.careInstructions, rawDetails, [
            labeled("Care Instructions"), labeled("Care"), labeled("Usage Instructions")
        ], 500),
        sku: specificationValue(input.sku, rawDetails, [labeled("SKU"), labeled("Model Number")], 100),
        inBoxContents: specificationValue(input.inBoxContents, rawDetails, [
            labeled("In-Box Contents"), labeled("In the Box"), labeled("Package Contents")
        ], 500)
    };

    return {
        name, region, category, storeCategory, subLabel: productTypeLabel || category,
        gender: inferGender(analysisText), tier: inferTier(price, priceRange, analysisText),
        price, priceRange, mrp, stockCount, inStock: stockCount > 0,
        brandName, brandScale, brandScaleMode: normalizeBrandScale(input.brandScale) ? "manual" : "auto", brandOrigin, brandBadge,
        media: {
            frontUrl: "", sideUrl: "", backUrl: "", videoUrl: ""
        },
        specifications,
        keywords: keywordsFor(analysisText, storeCategory, mediaMetadata),
        description
    };
}
