import os
import tempfile
import unittest

from sales import sum_amount


class SumAmountTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)

    def write(self, text, encoding="utf-8"):
        path = os.path.join(self._tmp.name, "sales.csv")
        with open(path, "w", encoding=encoding, newline="") as f:
            f.write(text)
        return path

    def test_sums_amount_column(self):
        path = self.write("id,amount\n1,10.5\n2,4.5\n")
        self.assertEqual(sum_amount(path), 15.0)

    def test_amount_column_need_not_be_first(self):
        path = self.write("id,region,amount\n1,north,3\n2,south,7\n")
        self.assertEqual(sum_amount(path), 10.0)

    def test_header_whitespace_and_bom_tolerated(self):
        path = self.write("﻿ id , amount \n1,2\n", encoding="utf-8")
        self.assertEqual(sum_amount(path), 2.0)

    def test_quoted_fields_with_commas_in_other_columns(self):
        path = self.write('id,name,amount\n1,"Smith, J",5\n')
        self.assertEqual(sum_amount(path), 5.0)

    def test_skips_blank_non_numeric_and_non_finite_amounts(self):
        path = self.write(
            "id,amount\n"
            "1,10\n"
            "2,\n"
            "3,abc\n"
            "4,nan\n"
            "5,inf\n"
            "6,  5  \n"
        )
        self.assertEqual(sum_amount(path), 15.0)

    def test_skips_rows_with_wrong_field_count(self):
        path = self.write(
            "id,name,amount\n"
            "1,a,10\n"
            "2,b\n"            # too few fields
            "3,c,7,extra\n"    # too many fields
            "\n"               # blank line
            "4,d,3\n"
        )
        self.assertEqual(sum_amount(path), 13.0)

    def test_empty_file_only_header_returns_zero(self):
        path = self.write("id,amount\n")
        self.assertEqual(sum_amount(path), 0.0)

    def test_missing_amount_header_raises(self):
        path = self.write("id,total\n1,2\n")
        with self.assertRaises(ValueError):
            sum_amount(path)

    def test_completely_empty_file_raises(self):
        path = self.write("")
        with self.assertRaises(ValueError):
            sum_amount(path)

    def test_negative_amounts_are_summed(self):
        path = self.write("id,amount\n1,-2.5\n2,10\n")
        self.assertEqual(sum_amount(path), 7.5)


if __name__ == "__main__":
    unittest.main()
