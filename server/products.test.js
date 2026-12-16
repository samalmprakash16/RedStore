import test from "node:test";
import assert from "node:assert/strict";
import {parseRotationUrls, requireDeveloper, requireSession, validMediaUrl} from "./products.js";

test("product media accepts HTTPS cloud URLs and supported local media paths", () => {
    assert.equal(validMediaUrl("https://cdn.example.com/products/front.webp"), "https://cdn.example.com/products/front.webp");
    assert.equal(validMediaUrl("/images/watch-classic.svg"), "/images/watch-classic.svg");
    assert.deepEqual(parseRotationUrls("https://cdn.example.com/frame-1.webp\nhttps://cdn.example.com/frame-2.webp"), [
        "https://cdn.example.com/frame-1.webp",
        "https://cdn.example.com/frame-2.webp"
    ]);
});

test("product media rejects insecure URLs, embedded credentials, and excessive 360 frames", () => {
    assert.throws(() => validMediaUrl("http://cdn.example.com/front.webp"), /secure HTTPS/);
    assert.throws(() => validMediaUrl("https://user:pass@cdn.example.com/front.webp"), /without embedded credentials/);
    assert.throws(() => parseRotationUrls(Array.from({length: 37}, (_, index) =>
        `https://cdn.example.com/frame-${index}.webp`
    )), /no more than 36/);
});

test("product mutation guards reject guests and customers but allow admin roles", () => {
    function response() {
        return {
            statusCode: 200,
            body: null,
            status(code) { this.statusCode = code; return this; },
            json(body) { this.body = body; return this; }
        };
    }

    const guestResponse = response();
    requireSession({}, guestResponse, () => assert.fail("Guest must not pass session guard."));
    assert.equal(guestResponse.statusCode, 401);

    for (const role of ["customer", "developer", "admin"]) {
        const res = response();
        let nextCalled = false;
        requireDeveloper({user: {role}}, res, () => { nextCalled = true; });
        assert.equal(nextCalled, role !== "customer");
        assert.equal(res.statusCode, role === "customer" ? 403 : 200);
    }
});
