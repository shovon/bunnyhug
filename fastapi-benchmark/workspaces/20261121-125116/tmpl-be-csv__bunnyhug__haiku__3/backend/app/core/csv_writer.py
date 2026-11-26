import csv
import io
from collections.abc import Iterable, Mapping, Sequence


def rows_to_csv(rows: Iterable[Mapping[str, object]], fieldnames: Sequence[str]) -> str:
    """
    Serialize mappings to CSV text with a header row.

    Pure function: no I/O. Missing keys are written as empty cells; keys not
    listed in ``fieldnames`` raise ``ValueError``.
    """
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=list(fieldnames), lineterminator="\r\n")
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue()
