import {Router} from "express";
import mongoose from "mongoose";
import Cart from "./models/Cart.js";
import Order from "./models/Order.js";
import Product from "./models/Product.js";
import Review from "./models/Review.js";
import Wishlist from "./models/Wishlist.js";
import {requireSession} from "./products.js";

const router = Router();
const objectIdPattern = /^[a-f\d]{24}$/i;

function requestError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function transactionUnavailable(error) {
    return error.code === 20 || /transaction numbers are only allowed|does not support transactions/i.test(error.message || "");
}

export function normalizeCartItems(value) {
    if (!Array.isArray(value) || value.length > 100) {
        throw requestError(400, "Provide no more than 100 cart items.");
    }
    const quantities = new Map();
    for (const item of value) {
        const productId = String(item?.productId || "");
        const quantity = Number(item?.quantity);
        if (!objectIdPattern.test(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
            throw requestError(400, "Each cart item must include a valid product ID and quantity from 1 to 99.");
        }
        const key = productId.toLowerCase();
        const combinedQuantity = (quantities.get(key) || 0) + quantity;
        if (combinedQuantity > 99) throw requestError(400, "A cart item quantity cannot exceed 99.");
        quantities.set(key, combinedQuantity);
    }
    return Array.from(quantities, ([productId, quantity]) => ({productId: new mongoose.Types.ObjectId(productId), quantity}));
}

export function parseDeliveryAddress(value) {
    const input = value && typeof value === "object" ? value : {};
    const fullName = String(input.fullName || "").trim();
    const phone = String(input.phone || "").replace(/[^\d+]/g, "");
    const addressLine1 = String(input.addressLine1 || "").trim();
    const addressLine2 = String(input.addressLine2 || "").trim();
    const city = String(input.city || "").trim();
    const state = String(input.state || "").trim();
    const postalCode = String(input.postalCode || "").trim();
    if (fullName.length < 2 || fullName.length > 100 || !/^\+?\d{10,13}$/.test(phone) ||
        !addressLine1 || addressLine1.length > 180 || addressLine2.length > 180 ||
        !city || city.length > 80 || !state || state.length > 80 || !/^\d{6}$/.test(postalCode)) {
        throw requestError(400, "Enter a valid name, Indian phone number, delivery address, city, state, and 6-digit PIN code.");
    }
    return {fullName, phone, addressLine1, addressLine2, city, state, postalCode};
}

export function parseReviewInput(value) {
    const input = value && typeof value === "object" ? value : {};
    const rating = Number(input.rating);
    const title = String(input.title || "").trim();
    const body = String(input.body || "").trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 ||
        title.length < 2 || title.length > 120 || body.length < 10 || body.length > 2000) {
        throw requestError(400, "Enter a 1–5 star rating, a short title, and a review between 10 and 2,000 characters.");
    }
    return {rating, title, body};
}

async function populatedCartItems(items) {
    if (!items?.length) return [];
    const products = await Product.find({_id: {$in: items.map(item => item.productId)}}).lean();
    const byId = new Map(products.map(product => [String(product._id), product]));
    return items.flatMap(item => {
        const product = byId.get(String(item.productId));
        return product ? [{product, quantity: item.quantity}] : [];
    });
}

router.get("/cart", requireSession, async (req, res) => {
    const cart = await Cart.findOne({userId: req.user.id}).lean();
    return res.json({items: await populatedCartItems(cart?.items || [])});
});

router.put("/cart", requireSession, async (req, res) => {
    const items = normalizeCartItems(req.body.items);
    if (items.length) {
        const products = await Product.find({_id: {$in: items.map(item => item.productId)}}).select("_id stockCount inStock").lean();
        const byId = new Map(products.map(product => [String(product._id), product]));
        for (const item of items) {
            const product = byId.get(String(item.productId));
            if (!product || !product.inStock || item.quantity > product.stockCount) {
                return res.status(409).json({error: "A cart item is unavailable or exceeds current stock. Refresh the catalog and try again."});
            }
        }
    }
    const cart = await Cart.findOneAndUpdate(
        {userId: req.user.id},
        {$set: {items}},
        {upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true}
    ).lean();
    return res.json({items: await populatedCartItems(cart.items)});
});

router.get("/wishlist", requireSession, async (req, res) => {
    const wishlist = await Wishlist.findOne({userId: req.user.id}).lean();
    const products = wishlist?.productIds?.length
        ? await Product.find({_id: {$in: wishlist.productIds}}).lean()
        : [];
    const order = new Map(wishlist?.productIds?.map((id, index) => [String(id), index]) || []);
    products.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)));
    return res.json({items: products});
});

router.post("/wishlist/:productId", requireSession, async (req, res) => {
    if (!objectIdPattern.test(req.params.productId)) return res.status(404).json({error: "Product not found."});
    const productExists = await Product.exists({_id: req.params.productId});
    if (!productExists) return res.status(404).json({error: "Product not found."});
    await Wishlist.findOneAndUpdate(
        {userId: req.user.id},
        {$addToSet: {productIds: req.params.productId}},
        {upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true}
    );
    return res.status(204).end();
});

router.delete("/wishlist/:productId", requireSession, async (req, res) => {
    if (!objectIdPattern.test(req.params.productId)) return res.status(404).json({error: "Product not found."});
    await Wishlist.updateOne({userId: req.user.id}, {$pull: {productIds: req.params.productId}});
    return res.status(204).end();
});

router.get("/orders", requireSession, async (req, res) => {
    const orders = await Order.find({userId: req.user.id}).sort({createdAt: -1}).limit(50).lean();
    return res.json({orders});
});

router.post("/orders", requireSession, async (req, res) => {
    let shippingAddress;
    try {
        shippingAddress = parseDeliveryAddress(req.body.shippingAddress);
    } catch (error) {
        return res.status(error.status || 400).json({error: error.message});
    }
    const session = await mongoose.startSession();
    let order;
    try {
        await session.withTransaction(async () => {
            const cart = await Cart.findOne({userId: req.user.id}).session(session);
            if (!cart?.items.length) throw requestError(400, "Your cart is empty.");
            const orderItems = [];
            let total = 0;
            for (const item of cart.items) {
                const product = await Product.findOneAndUpdate(
                    {_id: item.productId, inStock: true, stockCount: {$gte: item.quantity}},
                    {$inc: {stockCount: -item.quantity}},
                    {new: true, session}
                );
                if (!product) throw requestError(409, "An item in your cart is no longer available in that quantity.");
                product.inStock = product.stockCount > 0;
                await product.save({session});
                const lineTotal = product.price * item.quantity;
                total += lineTotal;
                orderItems.push({
                    productId: product._id,
                    name: product.name,
                    unitPrice: product.price,
                    quantity: item.quantity,
                    lineTotal
                });
            }
            [order] = await Order.create([{
                userId: req.user.id,
                items: orderItems,
                shippingAddress,
                paymentMethod: "cash_on_delivery",
                status: "placed",
                total
            }], {session});
            cart.items = [];
            await cart.save({session});
        });
    } catch (error) {
        if (error.status) return res.status(error.status).json({error: error.message});
        if (transactionUnavailable(error)) {
            return res.status(503).json({error: "Order placement needs MongoDB transactions. Use Atlas or configure a local replica set."});
        }
        throw error;
    } finally {
        await session.endSession();
    }
    return res.status(201).json({order});
});

router.get("/products/:productId/reviews", async (req, res) => {
    if (!objectIdPattern.test(req.params.productId)) return res.status(404).json({error: "Product not found."});
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const pageSize = Math.min(30, Math.max(1, Math.floor(Number(req.query.pageSize) || 10)));
    const filter = {productId: req.params.productId};
    const [items, totalResults] = await Promise.all([
        Review.find(filter).sort({createdAt: -1}).skip((page - 1) * pageSize).limit(pageSize)
            .populate("userId", "fullName").lean(),
        Review.countDocuments(filter)
    ]);
    return res.json({
        items: items.map(item => ({
            _id: item._id,
            rating: item.rating,
            title: item.title,
            body: item.body,
            verifiedPurchase: item.verifiedPurchase,
            createdAt: item.createdAt,
            author: item.userId?.fullName || "RedStore customer"
        })),
        totalResults,
        page,
        pageSize,
        hasMore: page * pageSize < totalResults
    });
});

router.post("/products/:productId/reviews", requireSession, async (req, res) => {
    if (!objectIdPattern.test(req.params.productId)) return res.status(404).json({error: "Product not found."});
    if (!await Product.exists({_id: req.params.productId})) return res.status(404).json({error: "Product not found."});
    let input;
    try {
        input = parseReviewInput(req.body);
    } catch (error) {
        return res.status(error.status || 400).json({error: error.message});
    }
    const purchased = await Order.exists({
        userId: req.user.id,
        status: "delivered",
        "items.productId": req.params.productId
    });
    const review = await Review.findOneAndUpdate(
        {productId: req.params.productId, userId: req.user.id},
        {$set: {...input, verifiedPurchase: Boolean(purchased)}},
        {upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true}
    );
    const [summary] = await Review.aggregate([
        {$match: {productId: review.productId}},
        {$group: {_id: "$productId", averageRating: {$avg: "$rating"}, reviewCount: {$sum: 1}}}
    ]);
    await Product.updateOne(
        {_id: review.productId},
        {$set: {rating: Number(summary?.averageRating?.toFixed(2) || 0), reviews: summary?.reviewCount || 0}}
    );
    return res.status(201).json({review: {
        _id: review._id,
        rating: review.rating,
        title: review.title,
        body: review.body,
        verifiedPurchase: review.verifiedPurchase
    }});
});

export default router;
