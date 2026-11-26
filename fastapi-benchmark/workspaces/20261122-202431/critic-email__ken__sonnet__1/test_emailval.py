from emailval import is_valid_email

GOOD = [
    "a@b.co",
    "user@example.com",
    "first.last+tag@sub.example.org",
    "o'brien@example.ie",
    "x_y-z@my-host.example.com",
    "a" * 64 + "@example.com",
]
BAD = [
    "", "plain", "@example.com", "user@", "user@example", "a@@b.co",
    "a b@example.com", "a@exa mple.com", " a@b.co", "a@b.co ",
    "a@b.co\n", "a\n@b.co", "a@b.co\x00",
    ".a@b.co", "a.@b.co", "a..b@b.co",
    "a@-b.co", "a@b-.co", "a@b..co", "a@.b.co", "a@b.co.",
    "a@1.2.3.4", "a@[1.2.3.4]", '"a b"@example.com',
    "ü@example.com", "a@exämple.com",
    "a" * 65 + "@example.com",
    "a@" + "b" * 64 + ".co",
    "a@" + ".".join(["b" * 60] * 5) + ".co",
    None, 5, b"a@b.co",
]

for s in GOOD:
    assert is_valid_email(s), s
for s in BAD:
    assert not is_valid_email(s), s
print("ok")
