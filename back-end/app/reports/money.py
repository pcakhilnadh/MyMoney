"""Amounts as the report prints them: whole units, grouped the way the currency is written."""

SYMBOLS = {
    "INR": "₹",
    "USD": "$",
    "EUR": "€",
    "GBP": "£",
    "CAD": "CA$",
    "AUD": "A$",
}


def symbol(currency: str) -> str:
    return SYMBOLS.get(currency, f"{currency} ")


def money(minor: int, currency: str) -> str:
    """₹8,64,594 or $864,594."""
    digits = str(round(abs(minor) / 100))
    if currency == "INR" and len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        pairs = []
        while head:
            pairs.insert(0, head[-2:])
            head = head[:-2]
        digits = ",".join([*pairs, tail])
    else:
        digits = f"{int(digits):,}"
    return f"{'−' if minor < 0 else ''}{symbol(currency)}{digits}"


def _units(currency: str) -> list[tuple[int, str]]:
    # Thousands up to a million (10 lakh), so a column of months reads in one unit.
    if currency == "INR":
        return [(10_000_000, "Cr"), (1_000_000, "L")]
    return [(1_000_000_000, "B"), (1_000_000, "M")]


def short(minor: int, currency: str) -> str:
    """Without the symbol, for tight columns: 11.2K, 100.2K, 12.5L."""
    amount = abs(minor) / 100
    if amount == 0:
        return "0"
    for size, suffix in _units(currency):
        if amount >= size:
            scale = 100_000 if suffix == "L" else size
            return _trim(amount / scale) + suffix
    return "<0.1K" if amount < 50 else _trim(amount / 1000) + "K"


def _trim(value: float) -> str:
    return f"{value:.1f}".removesuffix(".0")
