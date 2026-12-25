"""All keys, identities and tokens are disposable, synthetic test fixtures."""
import unittest
from time import time
from unittest.mock import patch
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import jwt
from verify_age import QaAgeVerifier, ISSUER, AUDIENCE

A = "qa-account-alice"
B = "qa-account-bob"


class AgeAssuranceTest(unittest.TestCase):
    def setUp(self):
        self.key = Ed25519PrivateKey.generate()
        self.v = QaAgeVerifier(self.key.public_key())
        self.nonce = self.v.start(A)

    def signed(self, **updates):
        now = int(time())
        fields = {
            "iss": ISSUER, "aud": AUDIENCE, "sub": A, "nonce": self.nonce,
            "iat": now, "nbf": now, "exp": now + 180, "over18": True,
        }
        fields.update(updates)
        return jwt.encode(fields, self.key, algorithm="EdDSA")

    def test_unknown(self):
        self.assertFalse(self.v.status(A).eligible)

    def test_verified_adult_fixture(self):
        self.assertTrue(self.v.validate(self.signed(), A).eligible)
        self.assertTrue(self.v.status(A).eligible)

    def test_underage_fixture(self):
        self.assertFalse(self.v.validate(self.signed(over18=False), A).eligible)
        self.assertEqual(self.v.status(A).status, "under18")

    def test_self_report_not_proof(self):
        self.assertFalse(self.v.validate('{"over18":true}', A).eligible)

    def test_wrong_account(self):
        self.assertFalse(self.v.validate(self.signed(), B).eligible)

    def test_wrong_audience(self):
        self.assertFalse(self.v.validate(self.signed(aud="different-audience"), A).eligible)

    def test_wrong_issuer(self):
        self.assertFalse(self.v.validate(self.signed(iss="different-issuer"), A).eligible)

    def test_expired(self):
        now = int(time())
        self.assertFalse(self.v.validate(self.signed(iat=now-200, nbf=now-200, exp=now-1), A).eligible)

    def test_future_start(self):
        self.assertFalse(self.v.validate(self.signed(nbf=int(time())+60), A).eligible)

    def test_long_lifetime(self):
        self.assertFalse(self.v.validate(self.signed(exp=int(time())+3600), A).eligible)

    def test_boolean_only(self):
        self.assertFalse(self.v.validate(self.signed(over18="true"), A).eligible)

    def test_no_excess_data(self):
        self.assertFalse(self.v.validate(self.signed(birthdate="synthetic"), A).eligible)

    def test_single_use(self):
        tok = self.signed()
        self.assertTrue(self.v.validate(tok, A).eligible)
        self.assertFalse(self.v.validate(tok, A).eligible)

    def test_revocation(self):
        self.v.validate(self.signed(), A)
        self.v.revoke(A)
        self.assertFalse(self.v.status(A).eligible)

    def test_expired_result(self):
        self.v.validate(self.signed(exp=int(time())+30), A)
        with patch("verify_age.time", return_value=time()+31):
            self.assertFalse(self.v.status(A).eligible)

    def test_unrecognized_nonce(self):
        self.assertFalse(self.v.validate(self.signed(nonce="another-challenge"), A).eligible)

    def test_revoked_challenge(self):
        tok = self.signed()
        self.v.revoke(A)
        self.assertFalse(self.v.validate(tok, A).eligible)

    def test_disposable_untrusted_signing_key(self):
        separate_fixture = QaAgeVerifier(Ed25519PrivateKey.generate().public_key())
        self.assertFalse(separate_fixture.validate(self.signed(), A).eligible)

    def test_real_account_rejected(self):
        with self.assertRaises(ValueError):
            self.v.start("non-qa-account")

if __name__ == "__main__":
    unittest.main()
