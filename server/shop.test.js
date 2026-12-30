import test from "node:test";
import assert from "node:assert/strict";
import {normalizeCartItems, parseDeliveryAddress, parseReviewInput} from "./shop.js";

const productId = "64b000000000000000000001";

test("cart inputs validate product IDs, combine duplicate lines, and cap quantities", () => {
    const items = normalizeCartItems([
        {productId, quantity: 2},
        {productId, quantity: 3}
    ]);
    assert.equal(items.length, 1);
    assert.equal(String(items[0].productId), productId);
    assert.equal(items[0].quantity, 5);
    assert.throws(() => normalizeCartItems([{productId: "bad", quantity: 1}]), /valid product ID/);
    assert.throws(() => normalizeCartItems([{productId, quantity: 99}, {productId, quantity: 1}]), /cannot exceed 99/);
});

test("delivery addresses require an Indian phone number and six-digit PIN", () => {
    const address = parseDeliveryAddress({
        fullName: "Red Store Buyer",
        phone: "+91 98765 43210",
        addressLine1: "12 Market Road",
        city: "Pune",
        state: "Maharashtra",
        postalCode: "411001"
    });
    assert.equal(address.phone, "+919876543210");
    assert.equal(address.postalCode, "411001");
    assert.throws(() => parseDeliveryAddress({...address, postalCode: "41100"}), /6-digit PIN/);
});

test("reviews enforce a valid rating and bounded descriptive content", () => {
    assert.deepEqual(parseReviewInput({rating: "5", title: "Great quality", body: "Works exactly as described."}), {
        rating: 5,
        title: "Great quality",
        body: "Works exactly as described."
    });
    assert.throws(() => parseReviewInput({rating: 6, title: "Bad", body: "Not long enough"}), /1–5 star rating/);
});
