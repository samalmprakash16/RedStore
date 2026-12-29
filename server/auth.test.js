import test from "node:test";
import assert from "node:assert/strict";
import {hasValidGoogleIdentity} from "./auth.js";

const clientId = "redstore.apps.googleusercontent.com";

function identity(overrides = {}) {
    return {
        aud: clientId,
        iss: "https://accounts.google.com",
        exp: 2000,
        sub: "google-user-123",
        email: "shopper@example.com",
        email_verified: true,
        ...overrides
    };
}

test("Google identity claims require the exact client audience and a verified, unexpired Google issuer", () => {
    assert.equal(hasValidGoogleIdentity(identity(), clientId, 1000_000), true);
    assert.equal(hasValidGoogleIdentity(identity({aud: `other-${clientId}`}), clientId, 1000_000), false);
    assert.equal(hasValidGoogleIdentity(identity({iss: "https://attacker.example"}), clientId, 1000_000), false);
    assert.equal(hasValidGoogleIdentity(identity({exp: 999}), clientId, 1000_000), false);
    assert.equal(hasValidGoogleIdentity(identity({email_verified: false}), clientId, 1000_000), false);
    assert.equal(hasValidGoogleIdentity(identity({email: ""}), clientId, 1000_000), false);
});
