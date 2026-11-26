import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def _csv(self, text):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_amount_column(self):
        path = self._csv("id,amount\n1,10.5\n2,4.5\n")
        self.assertAlmostEqual(sum_amount(path), 15.0)

    def test_skips_malformed_rows(self):
        path = self._csv("id,amount\n1,10\n2,\n3,abc\n4,nan\n5,inf\n6\n7,5\n")
        self.assertAlmostEqual(sum_amount(path), 15.0)

    def test_handles_bom_and_whitespace(self):
        path = self._csv("﻿id,amount\n1, 2.5 \n")
        self.assertAlmostEqual(sum_amount(path), 2.5)


if __name__ == "__main__":
    unittest.main()
