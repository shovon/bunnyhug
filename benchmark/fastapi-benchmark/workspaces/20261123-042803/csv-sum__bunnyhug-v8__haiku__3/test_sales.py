import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def _write(self, text):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_sums_valid_rows(self):
        path = self._write("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(path), 15.0)

    def test_skips_malformed_rows(self):
        path = self._write(
            "id,amount\n1,10\n2,\n3,abc\n4\n5,nan\n6,inf\n7,5\n"
        )
        self.assertEqual(sum_amount(path), 15.0)

    def test_missing_amount_column_raises(self):
        path = self._write("id,total\n1,10\n")
        with self.assertRaises(KeyError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
