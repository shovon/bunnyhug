import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def _csv(self, text, bom=False):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding="utf-8-sig" if bom else "utf-8", newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_amounts(self):
        p = self._csv("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(p), 15.0)

    def test_skips_malformed_rows(self):
        p = self._csv(
            "id,amount,region\n"
            "1,10,north\n"
            "2,,south\n"          # blank amount
            "3,abc,east\n"        # non-numeric
            "4,nan,west\n"        # non-finite
            "5\n"                 # short row
            "6,5,north,extra\n"   # extra field
            "\n"                  # blank line
            "7,2.5,south\n"
        )
        self.assertEqual(sum_amount(p), 17.5)

    def test_handles_bom_and_quoted_fields(self):
        p = self._csv('"amount","name"\n"3","a, b"\n', bom=True)
        self.assertEqual(sum_amount(p), 3.0)

    def test_empty_body_is_zero(self):
        p = self._csv("id,amount\n")
        self.assertEqual(sum_amount(p), 0.0)

    def test_missing_amount_column_raises(self):
        p = self._csv("id,total\n1,2\n")
        with self.assertRaises(ValueError):
            sum_amount(p)


if __name__ == "__main__":
    unittest.main()
