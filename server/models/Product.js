import mongoose from "mongoose";
import {BRAND_BADGES, BRAND_SCALES} from "../brand.js";

const mediaSchema = new mongoose.Schema({
    frontUrl: {type: String, default: ""},
    sideUrl: {type: String, default: ""},
    backUrl: {type: String, default: ""},
    videoUrl: {type: String, default: ""},
    rotationUrls: {type: [String], default: []}
}, {_id: false});

const specificationsSchema = new mongoose.Schema({
    mfgDate: {type: String, default: "", trim: true, maxlength: 40},
    expiryOrWarranty: {type: String, default: "", trim: true, maxlength: 120},
    modelReleaseYear: {type: String, default: "", trim: true, maxlength: 20},
    brand: {type: String, default: "", trim: true, maxlength: 120},
    countryOfOrigin: {type: String, default: "", trim: true, maxlength: 80},
    material: {type: String, default: "", trim: true, maxlength: 240},
    dimensionsWeight: {type: String, default: "", trim: true, maxlength: 160},
    warrantyPeriod: {type: String, default: "", trim: true, maxlength: 120},
    careInstructions: {type: String, default: "", trim: true, maxlength: 500},
    sku: {type: String, default: "", trim: true, maxlength: 100},
    inBoxContents: {type: String, default: "", trim: true, maxlength: 500}
}, {_id: false});

const productSchema = new mongoose.Schema({
    name: {type: String, required: true, trim: true, maxlength: 120},
    region: {type: String, required: true, trim: true, maxlength: 80},
    category: {type: String, required: true, trim: true, maxlength: 60},
    storeCategory: {type: String, required: true, enum: ["sports", "grocery", "tech", "books", "home"]},
    subLabel: {type: String, required: true, trim: true, maxlength: 100},
    gender: {type: String, required: true, enum: ["men", "women", "unisex"], default: "unisex"},
    tier: {type: String, required: true, enum: ["budget", "midrange", "premium"], default: "budget"},
    price: {type: Number, required: true, min: 1},
    priceRange: {type: String, required: true, trim: true, maxlength: 80},
    mrp: {type: Number, required: true, min: 1},
    stockCount: {type: Number, required: true, min: 0, default: 0},
    inStock: {type: Boolean, required: true, default: false},
    brandName: {type: String, trim: true, maxlength: 120, default: ""},
    brandScale: {type: String, enum: ["", ...BRAND_SCALES], default: ""},
    brandScaleMode: {type: String, enum: ["auto", "manual"], default: "auto"},
    brandOrigin: {type: String, trim: true, maxlength: 120, default: ""},
    brandBadge: {type: String, enum: ["", ...Object.values(BRAND_BADGES)], default: ""},
    rating: {type: Number, min: 0, max: 5, default: 0},
    reviews: {type: Number, min: 0, default: 0},
    media: {type: mediaSchema, default: () => ({})},
    specifications: {type: specificationsSchema, default: () => ({})},
    keywords: {type: [String], default: []},
    description: {type: String, required: true, trim: true, maxlength: 2500},
    featured: {type: Boolean, default: false}
}, {timestamps: true});

productSchema.index({name: "text", description: "text", subLabel: "text", keywords: "text"});
productSchema.index({storeCategory: 1, category: 1, price: 1, gender: 1, tier: 1});
productSchema.index({brandScale: 1, brandName: 1});
productSchema.index({updatedAt: -1});

export default mongoose.model("Product", productSchema);
