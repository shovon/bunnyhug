import os
import tempfile
import unittest
from decimal import Decimal

from sales import sum_amount


class SumAmountTest(unittest.TestCase):
    def _csv(self, text):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_amount_column(self):
        path = self._csv("id,amount\n1,10.50\n2,0.10\n")
        self.assertEqual(sum_amount(path), Decimal("10.60"))

    def test_skips_malformed_rows(self):
        path = self._csv(
            "id,amount\n"
            "1,5\n"
            "2,\n"          # blank
            "3,abc\n"       # non-numeric
            "4,nan\n"       # non-finite
            "5\n"           # short row
            "6,7\n"
        )
        self.assertEqual(sum_amount(path), Decimal("12"))

    def test_missing_column_raises(self):
        path = self._csv("id,total\n1,5\n")
        with self.assertRaises(KeyError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
