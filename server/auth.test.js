import test from "node:test";
import assert from "node:assert/strict";
import {getOtpSendLimit, hasValidGoogleIdentity} from "./auth.js";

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

test("OTP send limit enforces a per-challenge cooldown and rolling send cap", () => {
    const now = new Date("2026-12-31T00:00:00.000Z");
    const state = {
        sendWindowStartedAt: new Date(now.getTime() - 5 * 60 * 1000),
        codeChallengeId: "active-challenge",
        lastSentAt: new Date(now.getTime() - 30 * 1000),
        sendCount: 1
    };
    assert.equal(getOtpSendLimit(state, "active-challenge", now), "cooldown");
    assert.equal(getOtpSendLimit({...state, lastSentAt: new Date(now.getTime() - 60 * 1000)}, "active-challenge", now), null);
    assert.equal(getOtpSendLimit({...state, codeChallengeId: "previous-challenge", sendCount: 5}, "active-challenge", now), "limit");
    assert.equal(getOtpSendLimit({
        ...state,
        sendWindowStartedAt: new Date(now.getTime() - 16 * 60 * 1000),
        codeChallengeId: "previous-challenge",
        lastSentAt: new Date(now.getTime() - 16 * 60 * 1000),
        sendCount: 5
    }, "active-challenge", now), null);
});
