import os
import tempfile
import unittest

from sales import sum_amount


def write(text):
    fd, p = tempfile.mkstemp(suffix=".csv")
    with os.fdopen(fd, "w", newline="") as f:
        f.write(text)
    return p


class T(unittest.TestCase):
    def check(self, text, want):
        p = write(text)
        try:
            self.assertAlmostEqual(sum_amount(p), want)
        finally:
            os.remove(p)

    def test_clean(self):
        self.check("id,amount\n1,1.5\n2,2\n", 3.5)

    def test_malformed(self):
        self.check("id,amount\n1,10\n2\n3,abc\n4,\n5, 5 \n6,nan\n7,inf\n\n8,1,extra\n", 16)

    def test_column_order_and_bom(self):
        self.check("﻿amount,id\n4,x\n6,y\n", 10)

    def test_empty_body(self):
        self.check("id,amount\n", 0)

    def test_no_column(self):
        p = write("id,price\n1,2\n")
        try:
            with self.assertRaises(ValueError):
                sum_amount(p)
        finally:
            os.remove(p)


if __name__ == "__main__":
    unittest.main()
