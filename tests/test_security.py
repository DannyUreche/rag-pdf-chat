# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
from app.security import create_access_token, decode_access_token, get_password_hash, verify_password


def test_password_hash_roundtrip():
    h = get_password_hash("secret-password")
    assert h != "secret-password"
    assert verify_password("secret-password", h)
    assert not verify_password("wrong", h)


def test_long_password_does_not_crash():
    h = get_password_hash("x" * 200)
    assert verify_password("x" * 200, h)


def test_jwt_roundtrip_and_tamper():
    token = create_access_token("user-123")
    assert decode_access_token(token) == "user-123"
    assert decode_access_token(token + "x") is None
    assert decode_access_token(create_access_token("u", expires_minutes=-1)) is None
