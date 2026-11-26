import os
import tempfile

from sales import sum_amount


def run(text):
    with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8") as f:
        f.write(text)
    try:
        return sum_amount(f.name)
    finally:
        os.unlink(f.name)


assert run("id,amount\n1,10\n2,5.5\n") == 15.5
assert run("id,amount\n") == 0
# malformed: blank, junk, short row, nan/inf, extra fields
assert run("id,amount\n1,10\n2,\n3,abc\n4\n5,nan\n6,inf\n7,2,extra\n\n") == 12
# formatting
assert run('id,amount\n1,"1,000"\n2,$5\n3, 2 \n') == 1007
# column order and BOM
assert run("﻿amount,id\n3,1\n4,2\n") == 7
print("ok")
