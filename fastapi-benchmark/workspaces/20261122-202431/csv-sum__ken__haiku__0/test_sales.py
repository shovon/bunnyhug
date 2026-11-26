import os
import tempfile
import unittest

from sales import sum_amount


def _write(text):
    fd, path = tempfile.mkstemp(suffix=".csv")
    with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
        f.write(text)
    return path


class SumAmountTest(unittest.TestCase):
    def setUp(self):
        self.paths = []

    def tearDown(self):
        for p in self.paths:
            os.remove(p)

    def make(self, text):
        p = _write(text)
        self.paths.append(p)
        return p

    def test_sums_clean_rows(self):
        p = self.make("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(p), 15.0)

    def test_skips_malformed_amounts(self):
        p = self.make("id,amount\n1,10\n2,abc\n3,\n4,nan\n5,inf\n6,5\n")
        self.assertEqual(sum_amount(p), 15.0)

    def test_skips_short_rows(self):
        p = self.make("id,amount\n1,10\n2\n3,5\n")
        self.assertEqual(sum_amount(p), 15.0)

    def test_amount_not_first_and_padded_header(self):
        p = self.make("id, amount ,name\n1,7,x\n")
        self.assertEqual(sum_amount(p), 7.0)

    def test_bom_header(self):
        p = self.make("﻿id,amount\n1,3\n")
        self.assertEqual(sum_amount(p), 3.0)

    def test_header_only_is_zero(self):
        p = self.make("id,amount\n")
        self.assertEqual(sum_amount(p), 0.0)

    def test_empty_file_is_zero(self):
        p = self.make("")
        self.assertEqual(sum_amount(p), 0.0)

    def test_missing_column_raises(self):
        p = self.make("id,total\n1,2\n")
        with self.assertRaises(ValueError):
            sum_amount(p)


if __name__ == "__main__":
    unittest.main()
