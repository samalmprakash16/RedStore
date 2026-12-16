export const BRAND_SCALE_LABELS = {
    "small-scale": "Small-Scale",
    d2c: "D2C",
    mainstream: "Mainstream",
    luxury: "Luxury"
};

export const BRAND_BADGES = {
    "small-scale": "Local Artisan",
    d2c: "Verified D2C",
    mainstream: "Official Brand",
    luxury: "Luxury Boutique"
};

export const BRAND_SCALES = Object.keys(BRAND_SCALE_LABELS);

export function normalizeBrandScale(value) {
    const normalized = String(value || "").trim().toLowerCase().replace(/[_\s]+/g, "-");
    if (BRAND_SCALES.includes(normalized)) return normalized;
    if (normalized === "local-artisan" || normalized === "regional-producer") return "small-scale";
    if (normalized === "verified-d2c" || normalized === "direct-to-consumer") return "d2c";
    if (normalized === "official-brand" || normalized === "established-brand") return "mainstream";
    if (normalized === "luxury-boutique") return "luxury";
    return "";
}

export function inferBrandScale(explicitValue, context = "") {
    const explicit = normalizeBrandScale(explicitValue);
    if (explicit) return explicit;
    const text = String(context || "").toLowerCase();
    if (/\b(luxury|luxurious|luxury boutique)\b/.test(text)) return "luxury";
    if (/\b(d2c|direct[-\s]+to[-\s]+consumer|verified d2c)\b/.test(text)) return "d2c";
    if (/\b(mainstream|official brand|established brand)\b/.test(text)) return "mainstream";
    if (/\b(small[-\s]+scale|local artisan|regional producer|artisan[-\s]+made)\b/.test(text)) return "small-scale";
    return "";
}

export function classifyBrandScale({explicitScale, price, storeCategory, brandName = "", signals = ""}) {
    const override = normalizeBrandScale(explicitScale);
    if (override) return override;

    const text = `${brandName} ${signals}`.toLowerCase();
    if (/\b(luxury|luxurious|automatic|sapphire|limited edition|flagship|premium)\b/.test(text)) return "luxury";
    if (/\b(small[-\s]+batch|regional|hand[-\s]?made|artisan|organic[-\s]+farm|local producer)\b/.test(text)) return "small-scale";
    if (/\b(d2c|direct[-\s]+to[-\s]+consumer|modern indian|emerging brand)\b/.test(text)) return "d2c";
    if (/\b(mainstream|official brand|established brand|national brand|global brand)\b/.test(text)) return "mainstream";

    const amount = Number(price);
    if (!Number.isFinite(amount) || amount < 1) return "small-scale";
    if (storeCategory === "tech") {
        if (amount >= 70000) return "luxury";
        if (amount >= 15000) return "mainstream";
        if (amount >= 1500) return "d2c";
        return "small-scale";
    }
    if (storeCategory === "grocery" || storeCategory === "books") {
        if (amount < 800) return "small-scale";
        if (amount >= 2500 && /\b(gourmet|specialty|speciality|collectible|limited edition)\b/.test(text)) return "luxury";
        if (amount >= 5000) return "mainstream";
        if (amount >= 1500) return "d2c";
        return "d2c";
    }
    if (amount < 1500) return "small-scale";
    if (amount >= 25000) return "luxury";
    if (amount >= 5000) return "mainstream";
    return "d2c";
}
