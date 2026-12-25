"""Isolated QA verifier for a signed synthetic age-band assertion.

This module is not a source of identity or age evidence. It is deliberately
not an HTTP service and must never be connected to production authorization.
"""
from __future__ import annotations
from dataclasses import dataclass
from secrets import token_urlsafe
from threading import Lock
from time import time
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

ISSUER = "urn:archive-nova:age-qa-fixture"
AUDIENCE = "urn:archive-nova:age-qa-verifier"
MAX_LIFETIME = 300
CLAIMS = {"iss", "aud", "sub", "nonce", "iat", "nbf", "exp", "over18"}


@dataclass(frozen=True)
class AgeDecision:
    eligible: bool
    status: str
    valid_until: int | None = None


class QaAgeVerifier:
    """Prototype with a pinned synthetic issuer public key and no real data."""

    def __init__(self, public_key: Ed25519PublicKey) -> None:
        if not isinstance(public_key, Ed25519PublicKey):
            raise TypeError("Expected the fixture issuer's Ed25519 public key")
        self._key = public_key
        self._pending: dict[str, tuple[str, int]] = {}
        self._decisions: dict[str, AgeDecision] = {}
        self._lock = Lock()

    def start(self, account: str) -> str:
        # Fixture identifiers only, never an email, CPF or real user ID.
        if not account.startswith("qa-account-") or len(account) > 80:
            raise ValueError("QA fixture account required")
        nonce = token_urlsafe(24)
        with self._lock:
            now = int(time())
            self._pending = {k: v for k, v in self._pending.items() if v[1] > now}
            self._pending[nonce] = (account, now + MAX_LIFETIME)
        return nonce

    def validate(self, assertion: str, account: str) -> AgeDecision:
        denied = AgeDecision(False, "unverified")
        if not account.startswith("qa-account-") or not isinstance(assertion, str) or len(assertion) > 4096:
            return denied
        try:
            fields = jwt.decode(
                assertion,
                self._key,
                algorithms=["EdDSA"],
                audience=AUDIENCE,
                issuer=ISSUER,
                options={"require": sorted(CLAIMS), "strict_aud": True},
            )
        except (jwt.InvalidTokenError, ValueError, TypeError):
            return denied
        now = int(time())
        if (
            set(fields) != CLAIMS
            or fields["sub"] != account
            or not isinstance(fields["nonce"], str)
            or type(fields["over18"]) is not bool
            or any(type(fields[k]) is not int for k in ("iat", "nbf", "exp"))
            or fields["iat"] > now
            or fields["nbf"] > now
            or not 0 < fields["exp"] - fields["iat"] <= MAX_LIFETIME
            or fields["exp"] <= now
        ):
            return denied
        with self._lock:
            pending = self._pending.get(fields["nonce"])
            if pending is None or pending[0] != account or pending[1] <= now:
                return denied
            # A signed, account-bound fixture can be used only once.
            del self._pending[fields["nonce"]]
            decision = AgeDecision(
                fields["over18"],
                "adult-verified-in-QA" if fields["over18"] else "under18",
                min(fields["exp"], pending[1]),
            )
            self._decisions[account] = decision
            return decision

    def status(self, account: str) -> AgeDecision:
        with self._lock:
            decision = self._decisions.get(account)
            if decision is None:
                return AgeDecision(False, "unverified")
            if decision.valid_until is None or decision.valid_until <= int(time()):
                self._decisions.pop(account, None)
                return AgeDecision(False, "expired")
            return decision

    def revoke(self, account: str) -> None:
        with self._lock:
            self._decisions.pop(account, None)
            self._pending = {k: v for k, v in self._pending.items() if v[0] != account}
