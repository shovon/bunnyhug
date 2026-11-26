import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmpdir.cleanup)

    def _write(self, content, encoding="utf-8"):
        path = os.path.join(self._tmpdir.name, "sales.csv")
        with open(path, "w", newline="", encoding=encoding) as handle:
            handle.write(content)
        return path

    def test_sums_amount_column(self):
        path = self._write("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(path), 15.0)

    def test_amount_column_position_does_not_matter(self):
        path = self._write("amount,id,region\n3,1,north\n7,2,south\n")
        self.assertEqual(sum_amount(path), 10.0)

    def test_skips_blank_and_non_numeric_amounts(self):
        path = self._write("id,amount\n1,5\n2,\n3,abc\n4,  \n5,2.5\n")
        self.assertEqual(sum_amount(path), 7.5)

    def test_skips_short_rows(self):
        path = self._write("id,amount,region\n1,5,north\n2\n3,4,south\n")
        self.assertEqual(sum_amount(path), 9.0)

    def test_skips_non_finite_amounts(self):
        path = self._write("id,amount\n1,nan\n2,inf\n3,-inf\n4,6\n")
        self.assertEqual(sum_amount(path), 6.0)

    def test_negative_and_padded_values(self):
        path = self._write("id,amount\n1, -2.25 \n2,4.25\n")
        self.assertEqual(sum_amount(path), 2.0)

    def test_header_whitespace_is_tolerated(self):
        path = self._write("id, amount \n1,8\n")
        self.assertEqual(sum_amount(path), 8.0)

    def test_utf8_bom_is_tolerated(self):
        path = self._write("﻿id,amount\n1,3\n", encoding="utf-8")
        self.assertEqual(sum_amount(path), 3.0)

    def test_header_only_returns_zero(self):
        path = self._write("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_missing_amount_column_raises(self):
        path = self._write("id,total\n1,5\n")
        with self.assertRaises(ValueError):
            sum_amount(path)

    def test_empty_file_raises(self):
        path = self._write("")
        with self.assertRaises(ValueError):
            sum_amount(path)


if __name__ == "__main__":
    unittest.main()
