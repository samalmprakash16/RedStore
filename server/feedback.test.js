import assert from "node:assert/strict";
import test from "node:test";
import {parseFeedbackInput} from "./feedback.js";

test("feedback input trims fields and normalizes the recipient email", () => {
    assert.deepEqual(parseFeedbackInput({
        name: "  Shopper  ",
        email: "  Shopper@Example.com ",
        topic: "delivery",
        rating: "4",
        message: "  Delivery was quick.  "
    }), {
        name: "Shopper",
        email: "shopper@example.com",
        topic: "delivery",
        rating: 4,
        message: "Delivery was quick."
    });
});

test("feedback input rejects malformed addresses, unsupported topics, and out-of-range ratings", () => {
    const valid = {name: "Shopper", email: "shopper@example.com", topic: "delivery", rating: "4", message: "Delivery was quick."};
    for (const invalid of [
        {...valid, email: "shopper@example,com"},
        {...valid, topic: "payment-card"},
        {...valid, rating: "6"},
        {...valid, message: "short"}
    ]) {
        assert.throws(() => parseFeedbackInput(invalid), error => error.status === 400);
    }
});
