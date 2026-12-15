from calendar import monthrange
from datetime import date
from decimal import Decimal, InvalidOperation
import re


def cents(value):
    try:
        raw = str(value).strip()
        if len(raw) > 32 or not re.fullmatch(
            r"(?:[0-9]+(?:[.][0-9]{0,2})?|[.][0-9]{1,2})", raw
        ):
            raise ValueError
        number = Decimal(raw)
        if (
            not number.is_finite()
            or not 0 < number <= 999999999
            or number != number.quantize(Decimal(".01"))
        ):
            raise ValueError
    except (ValueError, InvalidOperation):
        raise ValueError(
            "Enter a positive amount with up to two decimal places."
        ) from None
    return int(number * 100)


def next_month(day, anchor):
    year, month = day.year + (day.month == 12), day.month % 12 + 1
    return date(year, month, min(anchor, monthrange(year, month)[1]))


def receipt_total(text):
    candidates = []
    preferred = []
    for line in text.splitlines():
        if re.search(
            r"\b(grand total|amount paid|total due|total|net payable|amount payable|net amount|balance due|amount due|bill amount)\b",
            line,
            re.I,
        ) and not re.search(
            r"sub[ -]?total|total (tax|items|qty|savings|gst|discount|points|rewards|units|pieces|quantity)",
            line,
            re.I,
        ):
            values = re.findall(r"(?<!\w)\d[\d,]*(?:\.\d{1,2})?(?![\w.])", line)
            if values:
                candidates.append(values[-1].replace(",", ""))
                if re.search(
                    r"\b(grand total|amount paid|total due|net payable|amount payable)\b",
                    line,
                    re.I,
                ):
                    preferred.append(candidates[-1])
    if preferred:
        return preferred[-1]
    return candidates[-1] if candidates else ""


def decimal_amount(paise, grouped=False):
    whole, fraction = divmod(abs(paise), 100)
    digits = format(whole, ",d" if grouped else "d")
    return f"{'-' if paise < 0 else ''}{digits}.{fraction:02d}"


def summary(entries):
    income = expense = 0
    categories = {}
    for item in entries:
        if item.kind == "income":
            income += item.amount
        else:
            expense += item.amount
            categories[item.category] = categories.get(item.category, 0) + item.amount
    return dict(
        income=income, expense=expense, balance=income - expense, categories=categories
    )


def parse_day(value):
    if not isinstance(value, str) or not re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value
    ):
        raise ValueError("Use a calendar date in YYYY-MM-DD format.")
    return date.fromisoformat(value)


def csv_cell(value):
    """Neutralize spreadsheet formulas and leading control characters."""
    return (
        "'" + value
        if value.startswith(("\t", "\r", "\n"))
        or value.lstrip().startswith(("=", "+", "-", "@"))
        else value
    )
