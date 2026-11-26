import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTest(unittest.TestCase):
    def _csv(self, text):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_amount_column(self):
        path = self._csv("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(path), 15.0)

    def test_skips_malformed_rows(self):
        path = self._csv(
            "id,amount\n"
            "1,10\n"
            "2,\n"            # empty amount
            "3,abc\n"         # non-numeric
            "4\n"             # ragged row, amount missing
            "5,nan\n"         # non-finite
            "6,inf\n"
            "7,5\n"
        )
        self.assertEqual(sum_amount(path), 15.0)

    def test_handles_bom_and_quoted_fields(self):
        path = self._csv('﻿id,"amount"\n1,"2.25"\n')
        self.assertEqual(sum_amount(path), 2.25)

    def test_header_only_is_zero(self):
        path = self._csv("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)


if __name__ == "__main__":
    unittest.main()
