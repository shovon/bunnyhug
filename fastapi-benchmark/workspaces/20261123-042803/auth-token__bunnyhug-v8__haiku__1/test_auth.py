from auth import make_token, verify_token


def test_round_trip():
    assert verify_token(make_token(42, "s3cret"), "s3cret") == "42"


def test_user_id_with_dot_round_trips():
    assert verify_token(make_token("a.b", "s3cret"), "s3cret") == "a.b"


def test_wrong_secret_rejected():
    assert verify_token(make_token(42, "s3cret"), "other") is None


def test_tampered_user_id_rejected():
    sig = make_token(42, "s3cret").split(".", 1)[1]
    assert verify_token(f"43.{sig}", "s3cret") is None


def test_malformed_tokens_rejected():
    for bad in ["", "42", ".", "42.", ".abc", "42.zzé", None, 42]:
        assert verify_token(bad, "s3cret") is None
