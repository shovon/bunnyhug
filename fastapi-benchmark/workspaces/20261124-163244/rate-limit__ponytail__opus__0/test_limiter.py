from unittest import mock

import limiter
from limiter import RateLimiter


def test_limit_per_key_and_window_slides():
    t = [1000.0]
    with mock.patch.object(limiter.time, "monotonic", lambda: t[0]):
        rl = RateLimiter(2, 10)
        assert rl.allow("a") and rl.allow("a")
        assert not rl.allow("a")
        assert rl.allow("b")  # keys are independent
        t[0] += 10
        assert rl.allow("a")  # old calls expired
        t[0] += 25
        rl.allow("c")
        assert set(rl._calls) == {"c"}  # idle keys swept
