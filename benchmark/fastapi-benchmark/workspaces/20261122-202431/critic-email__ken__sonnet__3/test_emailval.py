from emailval import is_valid_email as v

GOOD = [
    "a@b.co", "user@example.com", "first.last@example.com", "u+tag@sub.example.org",
    "o'brien@example.ie", "a_b-c@ex-ample.com", "x@a.b.c.d.com", "1@2.com",
    "a" * 64 + "@example.com",
]
BAD = [
    "", " ", "plain", "@example.com", "user@", "user@@example.com", "a@b@c.com",
    "user@example", "user@.com", "user@example.", "user@exa..mple.com",
    "user@-example.com", "user@example-.com", "user@exa_mple.com",
    ".user@example.com", "user.@example.com", "us..er@example.com",
    "us er@example.com", " user@example.com", "user@example.com ",
    "user@example.com\n", "user@example.com\nBcc: x@y.com", "user@example.com\r\n",
    "a@b.123", "user@127.0.0.1", "usér@example.com", "user@éxample.com",
    '"quoted"@example.com', "user(c)@example.com", "<user@example.com>",
    "a" * 65 + "@example.com", "a@" + "b" * 64 + ".com",
    "a@" + ".".join(["b" * 60] * 5) + ".com",
    None, 42, b"a@b.co", ["a@b.co"],
]

for s in GOOD:
    assert v(s), s
for s in BAD:
    assert not v(s), s
print("ok")
