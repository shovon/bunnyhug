import os
import tempfile
import unittest

from sales import sum_amount


def run(text):
    with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8") as f:
        f.write(text)
    try:
        return sum_amount(f.name)
    finally:
        os.unlink(f.name)


class SumAmount(unittest.TestCase):
    def test_clean(self):
        self.assertAlmostEqual(run("id,amount\n1,1.5\n2,2.5\n"), 4.0)

    def test_malformed_rows_skipped(self):
        text = "id,amount\n1,10\n2\n3,abc\n4,\n5,nan\n6,inf\n\n7, 5 \n8,1,extra\n"
        self.assertAlmostEqual(run(text), 16.0)

    def test_column_not_last_and_bom(self):
        self.assertAlmostEqual(run("﻿amount,id\n3,a\n4,b\n"), 7.0)

    def test_empty_file(self):
        self.assertEqual(run(""), 0.0)

    def test_missing_column(self):
        with self.assertRaises(ValueError):
            run("id,price\n1,2\n")


if __name__ == "__main__":
    unittest.main()
