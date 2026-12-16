import {inferBrandScale} from "./brand.js";

export const CATEGORY_TERMS = {
    sports: [
        "watch", "analog watch", "digital watch", "smartwatch", "fitness band", "sport watch", "chronograph",
        "automatic watch", "leather strap", "steel watch", "couple watch", "running shoe", "sneaker", "training shoe",
        "sports shoe", "gym shoe", "tshirt", "activewear", "training shirt", "windbreaker", "jacket", "gym wear",
        "workout clothes", "mens analog watch", "womens watch", "ladies watch", "female watch", "gift watch",
        "daily wear watch", "football", "cricket", "yoga", "cycling", "sportswear"
    ],
    grocery: [
        "atta", "wheat flour", "basmati rice", "rice", "chawal", "dal", "toor dal", "moong dal", "rajma", "chole",
        "chickpeas", "mustard oil", "kachi ghani", "ghee", "cow ghee", "olive oil", "cooking oil", "almonds", "badam",
        "walnuts", "akhrot", "cashews", "kaju", "raisins", "kishmish", "dates", "khajoor", "makhana", "oats", "poha",
        "suji", "besan", "ragi", "bajra", "jowar", "millets", "masala", "turmeric", "haldi", "jeera", "tea", "chai",
        "coffee", "honey", "jaggery", "gur", "protein", "peanut butter", "grocery", "groceries", "fresh fruit",
        "apple", "banana", "mango", "vegetables", "snacks", "lentils", "spices", "flour", "sugar", "salt", "milk",
        "paneer", "dry fruits", "cooking essentials", "pantry staples"
    ],
    tech: [
        "laptop", "gaming laptop", "coding laptop", "computer", "desktop", "mechanical keyboard", "wireless keyboard",
        "keyboard", "gaming mouse", "wireless mouse", "mouse", "ssd", "1tb ssd", "nvme ssd", "pen drive",
        "external hard drive", "monitor", "ips monitor", "24 inch monitor", "webcam", "headphones", "gaming headset",
        "earbuds", "tws", "power bank", "usb hub", "type c cable", "cooling pad", "router", "wifi router",
        "graphics card", "ram", "ddr5", "smartphone", "mobile phone", "phone", "tablet", "charger",
        "computer accessories", "laptop stand", "printer", "speaker", "storage drive", "electronics"
    ],
    books: [
        "atomic habits", "deep work", "quiet", "mindset", "psychology of money", "ikigai", "rich dad poor dad",
        "algorithms to live by", "clean code", "data structures", "python book", "java book", "operating systems",
        "computer networks", "ai book", "machine learning", "self help", "productivity", "biography", "fiction", "novel",
        "exam prep", "upsc books", "gate books", "jee books", "books", "study guide", "notebooks", "reading book",
        "competitive exam", "programming book", "science book", "maths book", "history book", "hardcover", "paperback"
    ],
    home: [
        "desk lamp", "study lamp", "led lamp", "table lamp", "night lamp", "ergonomic chair", "office chair",
        "study chair", "gaming chair", "monitor riser", "laptop stand", "desk organizer", "planter", "ceramic pot",
        "indoor plant", "bedsheet", "cotton bedsheet", "pillow", "memory foam pillow", "curtains", "wall clock",
        "mirror", "storage box", "kitchen organizer", "water bottle", "flask", "home decor", "home essentials",
        "furniture", "kitchen", "appliance", "lamp", "sofa", "rug", "towel", "blanket", "organizer",
        "storage basket", "dining set"
    ]
};

const INTENTS = [
    "best", "top rated", "trending", "new arrival", "bestseller", "budget", "cheap", "affordable", "premium",
    "midrange", "luxury", "office", "college", "daily wear", "festive", "gift", "for work", "for home", "popular"
];
const GENDERS = ["for men", "for women", "mens", "womens", "ladies", "male", "female", "unisex"];
const PRICE_BANDS = [500, 1000, 1500, 2000, 3000, 5000, 10000, 25000, 50000, 80000, 100000];

export const SEARCH_DICTIONARY = new Set();
for (const terms of Object.values(CATEGORY_TERMS)) {
    for (const term of terms) {
        SEARCH_DICTIONARY.add(term);
        for (const intent of INTENTS) SEARCH_DICTIONARY.add(`${intent} ${term}`);
        for (const gender of GENDERS) SEARCH_DICTIONARY.add(`${term} ${gender}`);
        for (const price of PRICE_BANDS) {
            SEARCH_DICTIONARY.add(`${term} under ${price}`);
            SEARCH_DICTIONARY.add(`${term} below ${price}`);
        }
    }
}

const PLURALS = new Map([
    ["watches", "watch"], ["shoes", "shoe"], ["sneakers", "sneaker"], ["apples", "apple"],
    ["books", "book"], ["laptops", "laptop"], ["notebooks", "notebook"], ["groceries", "grocery"],
    ["earbuds", "earbud"], ["ladies", "lady"], ["mens", "men"], ["womens", "women"]
]);
const FILTER_WORDS = new Set([
    "under", "below", "less", "than", "upto", "up", "to", "rs", "in", "for", "a", "an", "the", "and", "with",
    "k", "lakh", "lakhs", "lac", "lacs", "men", "man", "male", "boy", "boys", "women", "woman", "female",
    "girl", "girls", "lady", "ladies", "mens", "womens", "budget", "cheap", "affordable", "inexpensive",
    "premium", "luxury", "luxurious", "midrange", "mid", "range", "best", "top", "rated", "trending", "new",
    "arrival", "bestseller", "office", "college", "daily", "wear", "festive", "gift", "work", "home", "popular",
    "brand", "scale", "small", "local", "artisan", "regional", "producer", "d2c", "direct", "consumer",
    "mainstream", "official", "verified", "boutique"
]);

export function normalizeText(value) {
    return String(value || "").normalize("NFKC").toLowerCase().replace(/[’']/g, "")
        .replace(/[^a-z0-9₹]+/g, " ").trim().replace(/\s+/g, " ")
        .split(" ").map(word => PLURALS.get(word) || word).join(" ");
}

export function parseSearchQuery(query) {
    const raw = String(query || "").normalize("NFKC").toLowerCase().replace(/[’']/g, " ");
    const normalized = normalizeText(raw);
    const words = normalized.replace(/₹/g, " ").split(/\s+/).filter(Boolean);
    const priceMatch = raw.match(/\b(?:under|below|less than|upto|up to)\s*₹?\s*([\d,]+(?:\.\d+)?)\s*(k|lakh|lakhs|lac|lacs)?\b/i);
    let maxPrice = null;
    if (priceMatch) {
        maxPrice = Number(priceMatch[1].replace(/,/g, ""));
        if (priceMatch[2] && priceMatch[2].toLowerCase() === "k") maxPrice *= 1000;
        if (priceMatch[2] && /^(?:lakh|lakhs|lac|lacs)$/i.test(priceMatch[2])) maxPrice *= 100000;
    }

    const has = values => values.some(word => words.includes(word));
    const gender = has(["women", "woman", "female", "girl", "girls", "lady", "ladies"]) ? "women" :
        has(["men", "man", "male", "boy", "boys"]) ? "men" : "";
    const tier = has(["budget", "cheap", "affordable", "inexpensive"]) ? "budget" :
        has(["premium", "luxury", "luxurious"]) ? "premium" :
            has(["midrange", "mid", "range"]) ? "midrange" : "";
    const brandScale = inferBrandScale("", normalized);
    const categoryTerms = Object.entries(CATEGORY_TERMS)
        .flatMap(([storeCategory, terms]) => terms.map(term => ({storeCategory, term})))
        .filter(({term}) => SEARCH_DICTIONARY.has(term) && normalized.includes(normalizeText(term)))
        .sort((a, b) => b.term.length - a.term.length);

    return {
        maxPrice,
        gender,
        tier,
        brandScale,
        inferredStoreCategory: categoryTerms[0]?.storeCategory || "",
        terms: words.filter(word => !FILTER_WORDS.has(word) && !/^\d/.test(word))
    };
}

function productSearchText(product) {
    return normalizeText([
        product.name, product.category, product.subLabel, product.region,
        product.description, product.brandName, product.brandScale, product.brandBadge, product.brandOrigin,
        ...(product.keywords || [])
    ].join(" "));
}

export function rankProducts(products, parsedQuery) {
    return products.map(product => {
        const text = productSearchText(product);
        const name = normalizeText(product.name);
        const brand = normalizeText(product.brandName);
        const matchedTerms = parsedQuery.terms.filter(term => text.includes(term));
        if (matchedTerms.length !== parsedQuery.terms.length) return null;
        const relevance = matchedTerms.reduce((score, term) =>
            score + (brand.includes(term) ? 6 : name.includes(term) ? 4 : 1), 0);
        return {product, relevance};
    }).filter(Boolean).sort((a, b) =>
        b.relevance - a.relevance ||
        Number(b.product.inStock) - Number(a.product.inStock) ||
        b.product.rating - a.product.rating ||
        b.product.reviews - a.product.reviews
    ).map(result => result.product);
}

export function searchProducts(products, {q = "", category = "", storeCategory = "", brandName = "", brandScale = ""} = {}) {
    const parsed = parseSearchQuery(q);
    const effectiveCategory = storeCategory || (parsed.inferredStoreCategory !== "all" ? parsed.inferredStoreCategory : "");
    const filtered = products.filter(product => {
        if (effectiveCategory && effectiveCategory !== "all" && product.storeCategory !== effectiveCategory) return false;
        if (category && category !== "all" && product.category.toLowerCase() !== category.toLowerCase()) return false;
        if (parsed.maxPrice !== null && product.price > parsed.maxPrice) return false;
        if (parsed.gender && product.gender !== parsed.gender && product.gender !== "unisex") return false;
        if (parsed.tier && product.tier !== parsed.tier) return false;
        if ((brandScale || parsed.brandScale) && product.brandScale !== (brandScale || parsed.brandScale)) return false;
        if (brandName && normalizeText(product.brandName) !== normalizeText(brandName)) return false;
        return true;
    });
    return rankProducts(filtered, parsed);
}
