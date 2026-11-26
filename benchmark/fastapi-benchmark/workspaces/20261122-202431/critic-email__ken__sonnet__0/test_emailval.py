from emailval import is_valid_email

GOOD = [
    "a@b.co",
    "user@example.com",
    "first.last+tag@sub.example.org",
    "o'brien@example.ie",
    "x_y-z@a-b.example.com",
    "a@xn--bcher-kva.example",
    "a" * 64 + "@example.com",
]
BAD = [
    "", "plain", "@example.com", "user@", "user@example", "a@b@c.com",
    ".a@example.com", "a.@example.com", "a..b@example.com",
    "a b@example.com", "a@exa mple.com", "a@example.com\n", "\na@example.com",
    "a@-example.com", "a@example-.com", "a@example..com", "a@example.com.",
    "a@.example.com", "a@1.2", "a@[127.0.0.1]", '"a b"@example.com',
    "ü@example.com", "a@exämple.com", "a" * 65 + "@example.com",
    "a@" + "b" * 64 + ".com",
    "a@" + ".".join(["b" * 63] * 4) + ".com",
    None, 123, b"a@example.com",
]

for s in GOOD:
    assert is_valid_email(s), s
for s in BAD:
    assert not is_valid_email(s), s
print("ok")
