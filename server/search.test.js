import test from "node:test";
import assert from "node:assert/strict";
import {parseSearchQuery, rankProducts, searchProducts, SEARCH_DICTIONARY} from "./search.js";
import {analyzeVendorSubmission} from "./analyzer.js";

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

test("Deep Product Analyzer classifies vendor data and derives searchable descriptions", () => {
    const product = analyzeVendorSubmission({
        name: "Women's premium running shoes",
        productType: "Running shoes",
        region: "Mumbai, India",
        priceRange: "Premium, ₹5,000-₹10,000",
        price: "5499",
        mrp: "6999",
        stockCount: "12",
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
});
