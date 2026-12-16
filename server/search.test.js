import test from "node:test";
import assert from "node:assert/strict";
import {parseSearchQuery, rankProducts, searchProducts, SEARCH_DICTIONARY} from "./search.js";
import {analyzeVendorSubmission} from "./analyzer.js";
import {classifyBrandScale} from "./brand.js";

test("the generated search dictionary covers more than 500 shopping phrases", () => {
    assert.ok(SEARCH_DICTIONARY.size > 500);
    assert.ok(SEARCH_DICTIONARY.has("watch under 1000"));
    assert.ok(SEARCH_DICTIONARY.has("basmati rice for women"));
});

test("natural-language constraints parse Indian price bands, gender, tier, and category", () => {
    assert.deepEqual(parseSearchQuery("premium watch for women under 50k"), {
        maxPrice: 50000,
        gender: "women",
        tier: "premium",
        brandScale: "",
        inferredStoreCategory: "sports",
        terms: ["watch"]
    });
    assert.equal(parseSearchQuery("luxury laptop below 1 lakh").maxPrice, 100000);
    assert.equal(parseSearchQuery("fresh apples under ₹1,000").maxPrice, 1000);
    assert.equal(parseSearchQuery("fresh apples under ₹1,000").inferredStoreCategory, "grocery");
});

test("search applies hard constraints and ranks stock and relevance without repeating products", () => {
    const catalog = [
        {_id: "a", name: "Men's Classic Steel Watch", category: "Watches", storeCategory: "sports", gender: "men", tier: "budget", price: 899, stockCount: 0, inStock: false, rating: 5, reviews: 20, keywords: ["steel watch"]},
        {_id: "b", name: "Budget Sports Watch", category: "Watches", storeCategory: "sports", gender: "men", tier: "budget", price: 599, stockCount: 4, inStock: true, rating: 4.5, reviews: 10, keywords: ["watch"]},
        {_id: "c", name: "Premium Smartwatch", category: "Watches", storeCategory: "sports", gender: "unisex", tier: "premium", price: 55000, stockCount: 9, inStock: true, rating: 4.9, reviews: 90, keywords: ["watch"]},
        {_id: "d", name: "Fresh Indian Apples", category: "Groceries", storeCategory: "grocery", gender: "unisex", tier: "budget", price: 249, stockCount: 8, inStock: true, rating: 4.7, reviews: 12, keywords: ["apple"]}
    ];
    const result = searchProducts(catalog, {q: "watch for men under 1000", storeCategory: "sports"});
    assert.deepEqual(result.map(product => product._id), ["b", "a"]);
    assert.deepEqual(searchProducts(catalog, {q: "apple"}).map(product => product._id), ["d"]);
    assert.deepEqual(rankProducts(catalog, parseSearchQuery("unmatched phrase")), []);
});

test("search matches brand labels and filters by brand name and scale", () => {
    const catalog = [
        {_id: "local", name: "Regional Mango Box", category: "Groceries", storeCategory: "grocery", gender: "unisex", tier: "budget", price: 599, inStock: true, rating: 4.7, reviews: 20, brandName: "Konkan Harvest", brandScale: "small-scale", keywords: ["mango"]},
        {_id: "d2c", name: "Mango Snack Box", category: "Groceries", storeCategory: "grocery", gender: "unisex", tier: "budget", price: 699, inStock: true, rating: 4.8, reviews: 25, brandName: "Konkan Harvest", brandScale: "d2c", keywords: ["mango"]}
    ];

    assert.equal(parseSearchQuery("small-scale artisan").brandScale, "small-scale");
    assert.equal(parseSearchQuery("verified D2C brand").brandScale, "d2c");
    assert.deepEqual(searchProducts(catalog, {q: "Konkan Harvest", brandName: "Konkan Harvest", brandScale: "small-scale"}).map(product => product._id), ["local"]);
    assert.deepEqual(searchProducts(catalog, {q: "Konkan", brandScale: "d2c"}).map(product => product._id), ["d2c"]);
});

test("Deep Product Analyzer classifies vendor data and derives searchable descriptions", () => {
    const product = analyzeVendorSubmission({
        name: "Women's premium running shoes",
        productType: "Running shoes",
        region: "Mumbai, India",
        priceRange: "Premium, ₹5,000-₹10,000",
        price: "5499",
        mrp: "6999",
        stockCount: "12",
        brand: "",
        countryOfOrigin: "",
        mfgDate: "",
        rawDetails: "Lightweight training shoes for daily road running."
    }, [
        {originalname: "front.webp", mimetype: "image/webp", size: 1024},
        {originalname: "side.webp", mimetype: "image/webp", size: 1024},
        {originalname: "back.webp", mimetype: "image/webp", size: 1024}
    ]);
    assert.equal(product.storeCategory, "sports");
    assert.equal(product.gender, "women");
    assert.equal(product.tier, "premium");
    assert.equal(product.inStock, true);
    assert.ok(product.keywords.includes("running shoe"));
    assert.match(product.description, /daily road running/);
    assert.match(product.description, /3 photos/);
    assert.equal(product.specifications.countryOfOrigin, "");
});

test("Deep Product Analyzer accepts submitted specifications and extracts labeled details", () => {
    const product = analyzeVendorSubmission({
        name: "Regional Mango Box",
        productType: "Fresh mangoes",
        region: "Ratnagiri, Maharashtra",
        priceRange: "Under ₹1,000",
        price: "599",
        mrp: "799",
        stockCount: "8",
        rawDetails: "Mfg. Date: 2026-12-01\nBrand: Konkan Harvest\nCountry of Origin: India\nBest Before: 7 days\nIngredients: Fresh mangoes\nNet Weight: 2 kg\nCare Instructions: Keep refrigerated\nSKU: KH-MG-02\nPackage Contents: 2 kg mangoes"
    });

    assert.equal(product.specifications.mfgDate, "2026-12-01");
    assert.equal(product.specifications.expiryOrWarranty, "7 days");
    assert.equal(product.specifications.brand, "Konkan Harvest");
    assert.equal(product.specifications.countryOfOrigin, "India");
    assert.equal(product.specifications.material, "Fresh mangoes");
    assert.equal(product.specifications.dimensionsWeight, "2 kg");
    assert.equal(product.specifications.careInstructions, "Keep refrigerated");
    assert.equal(product.specifications.sku, "KH-MG-02");
    assert.equal(product.specifications.inBoxContents, "2 kg mangoes");
});

test("Deep Product Analyzer extracts brand labels, origins, scales, and their matching badges", () => {
    const product = analyzeVendorSubmission({
        name: "Regional Mango Box",
        productType: "Fresh mangoes",
        region: "Ratnagiri, Maharashtra",
        priceRange: "Under ₹1,000",
        price: "599",
        mrp: "799",
        stockCount: "8",
        rawDetails: "Brand Name: Konkan Harvest\nBrand Scale: Small-Scale\nBrand Origin: Ratnagiri, Maharashtra\nBest Before: 7 days"
    });

    test("brand scale auto-classification uses price, category, product signals, and manual overrides", () => {
        assert.equal(classifyBrandScale({price: 799, storeCategory: "grocery"}), "small-scale");
        assert.equal(classifyBrandScale({price: 3999, storeCategory: "sports"}), "d2c");
        assert.equal(classifyBrandScale({price: 15000, storeCategory: "tech"}), "mainstream");
        assert.equal(classifyBrandScale({price: 70000, storeCategory: "tech"}), "luxury");
        assert.equal(classifyBrandScale({price: 25000, storeCategory: "home"}), "luxury");
        assert.equal(classifyBrandScale({price: 3000, storeCategory: "grocery", signals: "specialty gourmet"}), "luxury");
        assert.equal(classifyBrandScale({price: 50000, storeCategory: "home", signals: "handmade small-batch"}), "small-scale");
        assert.equal(classifyBrandScale({explicitScale: "d2c", price: 250, storeCategory: "grocery"}), "d2c");
    });

    test("Deep Product Analyzer detects category or respects an Admin Panel category override", () => {
        const detected = analyzeVendorSubmission({
            name: "Everyday Laptop", region: "India", priceRange: "Under ₹1,00,000",
            price: "80000", mrp: "90000", stockCount: "4", brandName: "Example Tech",
            rawDetails: "Portable computer for work and study."
        });
        assert.equal(detected.storeCategory, "tech");
        assert.equal(detected.brandScale, "luxury");

        const overridden = analyzeVendorSubmission({
            name: "Everyday Laptop", storeCategory: "books", region: "India",
            priceRange: "Under ₹1,000", price: "500", mrp: "700",
            stockCount: "2", brandName: "Example Study", rawDetails: "Product notes."
        });
        assert.equal(overridden.storeCategory, "books");
    });

    assert.equal(product.brandName, "Konkan Harvest");
    assert.equal(product.brandScale, "small-scale");
    assert.equal(product.brandOrigin, "Ratnagiri, Maharashtra");
    assert.equal(product.brandBadge, "Local Artisan");

    const scales = [
        ["d2c", "Verified D2C"],
        ["mainstream", "Official Brand"],
        ["luxury", "Luxury Boutique"]
    ];
    for (const [brandScale, brandBadge] of scales) {
        const classified = analyzeVendorSubmission({
            name: "Demo Product", productType: "Sample", region: "India",
            priceRange: "Premium", price: "1000", mrp: "1200", stockCount: "1",
            brandName: "Example Label", brandScale, rawDetails: "Vendor details"
        });
        assert.equal(classified.brandScale, brandScale);
        assert.equal(classified.brandBadge, brandBadge);
    }
});
