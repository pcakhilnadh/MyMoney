"""Draws the budget report as a PDF: A4, light, made to be printed as well as read."""

from datetime import date
from math import ceil
from pathlib import Path

from fpdf import FPDF

from app.reports.budget import (
    MONTHS,
    Bucket,
    BudgetReport,
    Row,
    Status,
    day_name,
    status_of,
)
from app.reports.money import money, short, symbol

ASSETS = Path(__file__).parent / "assets"
APP_NAME = "MyTracker"
APP_URL = "https://mytracker.akhilnadhpc.in"

INK, MUTED, RULE, HAIR = "#14171c", "#59606c", "#cfd4dc", "#e4e6ea"
NAVY, BLUE, LINK, BUDGET_LINE, FAINT = "#17264a", "#257de0", "#1b64be", "#4b5260", "#8a919c"
CARD, CARD_EDGE = "#fafbfc", "#d9dde4"

# Against the budget: green within, yellow near, red over; grey where there is no budget.
# Bars use the strong colours; the grid uses pale ones so its amounts stay readable.
STATUS_NAMES: dict[Status, str] = {
    "ok": "Within budget",
    "near": "Near budget",
    "over": "Over budget",
    "none": "No budget",
}
FILLS: dict[Status, str] = {
    "ok": "#1f9d3a",
    "near": "#f2b01e",
    "over": "#dc3c3d",
    "none": "#98a1ae",
}
TINTS: dict[Status, str] = {
    "ok": "#c8ebcf",
    "near": "#fde7a6",
    "over": "#f8bfbb",
    "none": "#e6e9ee",
}

LEFT, RIGHT = 15.0, 195.0
WIDTH = RIGHT - LEFT
INNER_LEFT, INNER_RIGHT = LEFT + 5, RIGHT - 5
INNER_WIDTH = INNER_RIGHT - INNER_LEFT
GAP = 5.0  # between cards
CARD_FOOT = 2.5
BOTTOM = 275.0  # content stops here; the footer sits below
PT = 0.3528  # mm


def render_budget_report(
    report: BudgetReport, currency: str, prepared_for: str | None, prepared_on: date
) -> bytes:
    # Drawn twice: the footer needs the number of pages.
    draft = _Document(report, currency, prepared_for, prepared_on, pages=1)
    draft.draw()
    final = _Document(report, currency, prepared_for, prepared_on, pages=draft.page_no())
    final.draw()
    return bytes(final.output())


class _Document(FPDF):
    def __init__(
        self,
        report: BudgetReport,
        currency: str,
        prepared_for: str | None,
        prepared_on: date,
        pages: int,
    ) -> None:
        super().__init__(format="A4", unit="mm")
        self.report, self.currency = report, currency
        self.prepared_for, self.prepared_on, self.pages_total = prepared_for, prepared_on, pages
        self.add_font("Inter", "", ASSETS / "Inter-Regular.ttf")
        self.add_font("Inter", "B", ASSETS / "Inter-SemiBold.ttf")
        self.known = set(self.fonts["inter"].cmap)
        self.set_auto_page_break(False)
        self.set_margin(0)
        self.set_title(f"Budget report: {report.title}")
        self.set_creator(APP_NAME)
        self.set_lang("en")
        self.y0 = 0.0

    # ---------- drawing helpers ----------
    def cash(self, minor: int) -> str:
        return money(minor, self.currency)

    def printable(self, text: str, fallback: str) -> str:
        """User text without characters the font lacks (emoji, some scripts)."""
        kept = "".join(c if ord(c) in self.known else " " for c in text)
        return " ".join(kept.split()) or fallback

    def width_of(self, text: str, size: float, bold: bool = False) -> float:
        self.set_font("Inter", "B" if bold else "", size)
        return self.get_string_width(text)

    def put(
        self,
        x: float,
        y: float,
        text: str,
        size: float = 9,
        bold: bool = False,
        color: str = INK,
        align: str = "L",
        fit: float | None = None,
    ) -> None:
        """Text with its baseline at `y`, cut short with an ellipsis past `fit` mm."""
        width = self.width_of(text, size, bold)
        if fit is not None and width > fit:
            while text and self.get_string_width(text + "…") > fit:
                text = text[:-1]
            text = text.rstrip() + "…"
            width = self.get_string_width(text)
        self.set_text_color(color)
        self.text(x - (width if align == "R" else width / 2 if align == "C" else 0), y, text)

    def put_amount(
        self,
        x: float,
        y: float,
        text: str,
        size: float,
        fit: float,
        bold: bool = False,
        align: str = "L",
    ) -> None:
        """An amount, made smaller rather than cut short when it is wider than `fit` mm."""
        size *= min(1, fit / self.width_of(text, size, bold))
        self.put(x, y, text, size, bold, align=align)

    def rule(
        self,
        y: float,
        color: str = HAIR,
        weight: float = 0.18,
        x0: float = INNER_LEFT,
        x1: float = INNER_RIGHT,
    ) -> None:
        self.set_draw_color(color)
        self.set_line_width(weight)
        self.line(x0, y, x1, y)

    def box(self, x: float, y: float, w: float, h: float, color: str, radius: float = 0) -> None:
        self.set_fill_color(color)
        if radius:
            self.rect(x, y, w, h, style="F", round_corners=True, corner_radius=radius)
        else:
            self.rect(x, y, w, h, style="F")

    def paragraph(
        self,
        x: float,
        y: float,
        width: float,
        parts: list[tuple[str, bool]],
        size: float,
        draw: bool = True,
    ) -> float:
        """Wraps runs of regular and bold text; returns the baseline after the last line."""
        leading = size * PT * 1.45
        space = self.width_of(" ", size)
        cursor = x
        for text, bold in parts:
            for word in text.split():
                glued = word[0] in ",.:" and cursor > x
                gap = 0 if cursor == x or glued else space
                width_needed = self.width_of(word, size, bold)
                if cursor + gap + width_needed > x + width and cursor > x:
                    cursor, gap = x, 0
                    y += leading
                if draw:
                    self.put(cursor + gap, y, word, size, bold)
                cursor += gap + width_needed
        return y + leading

    def room(self, height: float) -> None:
        """Starts a new page unless `height` mm are left on this one."""
        if self.y0 + height > BOTTOM:
            self.new_page()

    def new_page(self) -> None:
        self.add_page()
        name = self.report.title[0].lower() + self.report.title[1:]
        if self.report.period != "year":
            name = self.report.title
        self.put(LEFT, 17, f"Budget report, {name}", 8.5, color=MUTED)
        self.rule(20.5, RULE, x0=LEFT, x1=RIGHT)
        self.y0 = 26.0

    def footer(self) -> None:
        self.rule(279.5, RULE, x0=LEFT, x1=RIGHT)
        self.image(ASSETS / "icon.png", LEFT, 282.5, 6, 6, link=APP_URL, alt_text=APP_NAME)
        self.put(LEFT + 8, 286.6, APP_NAME, 8.5, True)
        self.link(LEFT + 8, 283, self.width_of(APP_NAME, 8.5, True), 5, APP_URL)
        address = APP_URL.removeprefix("https://")
        width = self.width_of(address, 8.5)
        self.put(105, 286.6, address, 8.5, color=LINK, align="C")
        self.link(105 - width / 2, 283, width, 5, APP_URL)
        page = f"Page {self.page_no()} of {self.pages_total}"
        self.put(RIGHT, 286.6, page, 8.5, color=MUTED, align="R")

    # ---------- cards ----------
    def card(self, height: float, x: float = LEFT, width: float = WIDTH) -> None:
        """A bordered panel from the current position; content is drawn inside it."""
        self.set_fill_color(CARD)
        self.set_draw_color(CARD_EDGE)
        self.set_line_width(0.25)
        self.rect(x, self.y0, width, height, style="DF", round_corners=True, corner_radius=2.5)

    def card_title(self, text: str) -> None:
        self.put(INNER_LEFT, self.y0 + 7.5, text, 11, True)

    def legend(
        self,
        y: float,
        statuses: list[Status],
        colors: dict[Status, str] = FILLS,
    ) -> None:
        """What the colours mean, right-aligned on a card's title line."""
        x = INNER_RIGHT
        for status in reversed(statuses):
            x -= self.width_of(STATUS_NAMES[status], 8)
            self.put(x, y, STATUS_NAMES[status], 8, color=MUTED)
            x -= 4
            self.box(x, y - 2.4, 2.8, 2.8, colors[status], 0.5)
            x -= 4.5

    # ---------- the report ----------
    def draw(self) -> None:
        report = self.report
        self.add_page()
        self.masthead()
        self.stats()
        if report.spent:
            self.columns()
            self.insights()
        if report.rows:
            self.categories()
        else:
            self.put(LEFT, self.y0 + 4, "No spending was recorded in this period.", 10, color=MUTED)
        if report.unit == "month" and report.spent:
            self.grid()
        if report.largest:
            self.largest()

    def masthead(self) -> None:
        report = self.report
        self.put(LEFT, 18, "Budget report", 10, color=MUTED)
        self.put(LEFT, 26.5, report.title, 21, True, fit=102)
        same_year = report.start.year == report.end.year
        span = f"{day_name(report.start, not same_year)} to {day_name(report.end)}"
        if report.start == report.end:
            span = day_name(report.end)
        elif report.unit == "week":
            span = f"{report.start.day} to {day_name(report.end)}"
        who = self.printable(self.prepared_for or "", "")
        lines = [span, f"Prepared on {day_name(self.prepared_on)}"]
        if who:
            lines.insert(0, f"Prepared for {who}")
        for i, line in enumerate(reversed(lines)):
            self.put(RIGHT, 26.5 - 4.3 * i, line, 8.5, color=MUTED, align="R", fit=76)
        self.rule(31, NAVY, 0.53, LEFT, RIGHT)
        self.y0 = 36.0

    def stats(self) -> None:
        """One card per headline figure."""
        report = self.report
        items = [("Spent", self.cash(report.spent))]
        if report.budget is not None:
            gap = report.budget - report.spent
            items += [
                ("Budget", self.cash(report.budget)),
                ("Left" if gap >= 0 else "Over budget", self.cash(abs(gap))),
            ]
        items.append((report.average_label, self.cash(report.average)))
        gap_x, height = 4.0, 18.0
        width = (WIDTH - gap_x * (len(items) - 1)) / len(items)
        for i, (label, value) in enumerate(items):
            x = LEFT + (width + gap_x) * i
            self.card(height, x, width)
            self.put(x + 4, self.y0 + 6.6, label, 8.5, color=MUTED)
            self.put_amount(x + 4, self.y0 + 13.6, value, 14, width - 7, True)
        self.y0 += height + GAP

    def columns(self) -> None:
        """A column for each month or week, with the budget as a dashed line across them."""
        report = self.report
        self.card(62.5)
        self.card_title(f"Spending each {report.unit}")
        judged = report.budget is not None
        if judged:
            self.legend(self.y0 + 7.5, ["ok", "near", "over"])
        top, height = self.y0 + 16.5, 38.0
        base = top + height
        x0, x1 = INNER_LEFT + 11, INNER_RIGHT - 25
        peak = max([b.spent or 0 for b in report.buckets] + [b.budget or 0 for b in report.buckets])
        step = _nice_step(peak / 3)
        limit = step * ceil(peak / step)

        def y_of(value: float) -> float:
            return base - height * value / limit

        for tick in range(0, int(limit) + 1, int(step)):
            y = y_of(tick)
            self.set_draw_color(HAIR)
            self.set_line_width(0.2)
            self.line(x0, y, x1, y)
            label = symbol(self.currency) + (short(tick, self.currency) if tick else "0")
            self.put(x0 - 2, y + 0.9, label, 7.3, color=MUTED, align="R", fit=12)
        slot = (x1 - x0) / len(report.buckets)
        bar = min(6.2, slot * 0.6)
        highest = max(report.buckets, key=lambda b: b.spent or 0)
        for i, bucket in enumerate(report.buckets):
            middle = x0 + slot * (i + 0.5)
            self.put(middle, base + 4.2, bucket.label, 7.3, color=MUTED, align="C")
            if not bucket.spent:
                continue
            fill = FILLS[status_of(bucket.spent, bucket.budget)] if judged else BLUE
            y = y_of(bucket.spent)
            radius = min(1.0, (base - y) / 2)
            self.box(middle - bar / 2, y, bar, base - y, fill, radius)
            self.box(middle - bar / 2, y + radius, bar, base - y - radius, fill)
        if judged:
            self.budget_line(x0, x1, slot, y_of)
        value = self.cash(highest.spent or 0)
        middle = x0 + slot * (report.buckets.index(highest) + 0.5)
        half = self.width_of(value, 7.3, True) / 2
        middle = max(middle, x0 + half + 1)
        y = y_of(highest.spent or 0)
        self.box(middle - half - 0.5, y - 4, half * 2 + 1, 3.2, CARD)
        self.put(middle, y - 1.5, value, 7.3, True, align="C")
        self.y0 += 62.5 + GAP

    def budget_line(self, x0: float, x1: float, slot: float, y_of) -> None:
        budgets = [b.budget or 0 for b in self.report.buckets]
        self.set_draw_color(BUDGET_LINE)
        self.set_line_width(0.4)
        self.set_dash_pattern(1.5, 1)
        even = len(set(budgets)) == 1
        if even:
            self.line(x0, y_of(budgets[0]), x1, y_of(budgets[0]))
        else:  # part months and short weeks have a smaller budget
            for i, value in enumerate(budgets):
                self.line(x0 + slot * i, y_of(value), x0 + slot * (i + 1), y_of(value))
        self.set_dash_pattern()
        y = y_of(budgets[-1])
        unit = "Monthly" if self.report.unit == "month" else "Weekly"
        self.put(x1 + 1.5, y + 0.4, f"{unit} budget", 7.3, True)
        note = self.cash(budgets[0]) if even else "by days covered"
        self.put(x1 + 1.5, y + 3.8, note, 7.3, color=MUTED)

    def insights(self) -> None:
        notes = _findings(self)
        if not notes:
            return
        self.y0 += 14.5
        height = 14.5 + self.findings(notes, draw=False)
        self.y0 -= 14.5
        self.room(height)
        self.card(height)
        self.card_title("Insights")
        self.y0 += 14.5
        self.findings(notes)
        self.y0 += height - 14.5 + GAP

    def findings(self, notes: list[list[tuple[str, bool]]], draw: bool = True) -> float:
        """Two columns of short observations. Returns the height they take."""
        gutter = 8.0
        width = (INNER_WIDTH - gutter) / 2
        y = self.y0
        for i in range(0, len(notes), 2):
            y = 1.5 + max(
                self.paragraph(INNER_LEFT + n * (width + gutter), y, width, note, 9, draw)
                for n, note in enumerate(notes[i : i + 2])
            )
        return y - self.y0

    def rows_that_fit(self, head: float, row: float, left: int) -> int:
        """How many table rows a card can hold on this page, below its `head`."""
        return max(min(int((BOTTOM - self.y0 - head - CARD_FOOT) / row), left), 0)

    def categories(self) -> None:
        rows = list(self.report.rows)
        head, step = 18.5, 7.1
        first = True
        while rows:
            count = self.rows_that_fit(head, step, len(rows))
            if count < min(3, len(rows)):
                self.new_page()
                continue
            self.card(head + step * count + CARD_FOOT)
            self.card_title("Where it went" if first else "Where it went, continued")
            shown = {status_of(row.spent, row.budget) for row in self.report.rows}
            if shown != {"none"}:
                self.legend(self.y0 + 7.5, [s for s in STATUS_NAMES if s in shown])
            y = self.y0 + 16.5
            self.put(INNER_LEFT, y, "Category", 8.5, color=MUTED)
            for x, label in ((95, "Spent"), (130, "Budget"), (INNER_WIDTH, "Result")):
                self.put(INNER_LEFT + x, y, label, 8.5, color=MUTED, align="R")
            for i, row in enumerate(rows[:count]):
                self.category_row(row, self.y0 + head + step * i)
            self.y0 += head + step * count + CARD_FOOT + GAP
            rows, first = rows[count:], False

    def category_row(self, row: Row, y: float) -> None:
        self.rule(y)
        base = y + 4.7
        self.box(INNER_LEFT, y + 2.4, 2.4, 2.4, FILLS[status_of(row.spent, row.budget)], 0.5)
        name = self.printable(row.name, "Unnamed category")
        self.put(INNER_LEFT + 4.6, base, name, 9, fit=62)
        self.put_amount(INNER_LEFT + 95, base, self.cash(row.spent), 9, 26, True, "R")
        budget = self.cash(row.budget) if row.budget else "–"
        self.put_amount(INNER_LEFT + 130, base, budget, 9, 30, align="R")
        if row.budget is None:
            result, bold = "No budget", False
        elif row.spent > row.budget:
            result, bold = f"▲ {self.cash(row.spent - row.budget)} over", True
        elif row.spent == row.budget:
            result, bold = "Fully used", False
        else:
            result, bold = f"{self.cash(row.budget - row.spent)} left", False
        self.put_amount(INNER_RIGHT, base, result, 9, 33, bold, "R")

    def grid(self) -> None:
        """Category by month, each cell coloured against that category's budget."""
        report = self.report
        rows = [row for row in report.rows if row.spent]
        self.new_page()
        name_width, total_width = 28.0, 20.0
        cell = (INNER_WIDTH - name_width - total_width) / len(report.buckets)
        head, step = 25.0, 7.9
        totals = 17.0 if report.budget is not None else 9.5
        first = True
        while rows:
            count = self.rows_that_fit(head, step, len(rows))
            if count == len(rows) and self.rows_that_fit(head + totals, step, count) < count:
                count -= 1  # keep the totals with at least one row
            if count < 1:
                self.new_page()
                continue
            last = count == len(rows)
            self.card(head + step * count + (totals if last else 0) + CARD_FOOT)
            self.card_title("Category by month" if first else "Category by month, continued")
            shown = {
                status_of(value, budget)
                for row in report.rows
                for value, budget in zip(row.cells, row.cell_budgets, strict=True)
                if value
            }
            note = f"K is thousands of {_plural(self.currency)}"
            if self.currency == "INR" and max(b.spent or 0 for b in report.buckets) >= 100_000_000:
                note += ", L is lakhs, Cr is crores"
            note += "."
            if shown != {"none"}:
                self.legend(self.y0 + 7.5, [s for s in STATUS_NAMES if s in shown], colors=TINTS)
                note += " Bold amounts are over budget."
            self.put(INNER_LEFT, self.y0 + 13, note, 8.5, color=MUTED)
            for i, bucket in enumerate(report.buckets):
                x = INNER_LEFT + name_width + cell * (i + 0.5)
                self.put(x, self.y0 + 22.8, bucket.label, 8, color=MUTED, align="C", fit=cell)
            label = "Year" if report.period == "year" else "Total"
            self.put(INNER_RIGHT, self.y0 + 22.8, label, 8, color=MUTED, align="R")
            for i, row in enumerate(rows[:count]):
                self.grid_row(row, self.y0 + head + step * i, name_width, total_width, cell)
            if last:
                self.totals(self.y0 + head + step * count, name_width, cell)
            self.y0 += head + step * count + (totals if last else 0) + CARD_FOOT + GAP
            rows, first = rows[count:], False

    def grid_row(
        self, row: Row, y: float, name_width: float, total_width: float, cell: float
    ) -> None:
        base = y + 4.8
        name = self.printable(row.name, "Unnamed category")
        self.put(INNER_LEFT, base, name, 8.3, fit=name_width - 1.5)
        for i, value in enumerate(row.cells):
            if self.report.buckets[i].spent is None:
                continue
            x = INNER_LEFT + name_width + cell * i
            if not value:
                self.put(x + cell / 2, base, "–", 7.6, color=FAINT, align="C")
                continue
            state = status_of(value, row.cell_budgets[i])
            self.tile(x, y, cell, short(value, self.currency), state)
        total = self.cash(row.spent)
        self.put_amount(INNER_RIGHT, base, total, 8.3, total_width - 1, True, "R")

    def tile(self, x: float, y: float, cell: float, text: str, state: Status) -> None:
        self.box(x, y, cell - 0.5, 7.4, TINTS[state], 0.6)
        size = 7.6 if len(text) < 6 else 6.8
        self.put(x + (cell - 0.5) / 2, y + 4.8, text, size, state == "over", align="C", fit=cell)

    def totals(self, y: float, name_width: float, cell: float) -> None:
        report = self.report
        self.rule(y + 0.5, INK, 0.28)
        y += 1.7
        self.put(INNER_LEFT, y + 4.8, "All spending", 8.3, True)
        self.put_amount(INNER_RIGHT, y + 4.8, self.cash(report.spent), 8.3, 19, True, "R")
        if report.budget is not None:
            self.put(INNER_LEFT, y + 12.4, "Against budget", 8.3)
            gap = report.budget - report.spent
            text = f"{self.cash(abs(gap))} {'left' if gap >= 0 else 'over'}"
            self.put_amount(INNER_RIGHT, y + 12.4, text, 7.4, 19, align="R")
        for i, bucket in enumerate(report.buckets):
            if bucket.spent is None:
                continue
            x = INNER_LEFT + name_width + cell * i
            text = short(bucket.spent, self.currency)
            self.tile(x, y, cell, text, status_of(bucket.spent, bucket.budget))
            if bucket.budget is not None:
                gap_text = short(bucket.budget - bucket.spent, self.currency)
                if bucket.over:
                    gap_text = f"▲ {gap_text}"
                self.put(x + cell / 2, y + 12.4, gap_text, 6.2, align="C", fit=cell)

    def largest(self) -> None:
        expenses = self.report.largest
        step, head = 8.2, 11.5
        height = head + step * len(expenses) + CARD_FOOT
        self.room(height)
        self.card(height)
        self.card_title("Largest expenses")
        years = self.report.start.year != self.report.end.year
        for i, expense in enumerate(expenses):
            y = self.y0 + head + step * i
            self.rule(y)
            base = y + 5.2
            day = f"{expense.day.day} {MONTHS[expense.day.month][:3]}"
            if years:
                day += f" {expense.day.year}"
            self.put(INNER_LEFT, base, day, 9, color=MUTED)
            title = self.printable(expense.title, "Untitled expense")
            self.put(INNER_LEFT + 21, base, title, 9, fit=70)
            category = self.printable(expense.category, "Unnamed category")
            self.put(INNER_LEFT + 94, base, category, 9, color=MUTED, fit=47)
            self.put(INNER_RIGHT, base, self.cash(expense.amount), 9, True, align="R")
        self.y0 += height + GAP


def _nice_step(raw: float) -> int:
    """A round axis step of at least `raw`."""
    raw = max(raw, 100)
    size = 10 ** (len(str(int(raw))) - 1)
    return next(int(m * size) for m in (1, 2, 4, 5, 10, 20) if m * size >= raw)


def _plural(currency: str) -> str:
    return {"INR": "rupees", "USD": "dollars", "EUR": "euros", "GBP": "pounds"}.get(
        currency, currency
    )


def _and(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def _findings(doc: _Document) -> list[list[tuple[str, bool]]]:
    report, cash = doc.report, doc.cash
    unit = report.unit
    started: list[Bucket] = [b for b in report.buckets if b.spent is not None]
    notes = []

    def name_of(row: Row) -> str:
        return doc.printable(row.name, "Unnamed category")

    if len(started) > 1:
        top = max(started, key=lambda b: b.spent or 0)
        index = report.buckets.index(top)
        row = max(report.rows, key=lambda r: r.cells[index])
        lead = "mostly" if row.cells[index] * 2 >= (top.spent or 0) else "led by"
        notes.append(
            [
                (f"{top.name} was the highest {unit}", True),
                (f"at {cash(top.spent or 0)}, {lead} {name_of(row)} ({cash(row.cells[index])}).", False),
            ]
        )
        if report.budget is not None:
            over = [b for b in started if b.over]
            if over:
                listed = f": {_and([b.name for b in over])}" if len(over) <= 5 else ""
                notes.append(
                    [
                        (f"{len(over)} of {len(started)} {unit}s", True),
                        (f"went over budget{listed}.", False),
                    ]
                )
            else:
                notes.append([(f"Every {unit} stayed within budget.", True)])
    budgeted = [r for r in report.rows if r.budget is not None]
    if budgeted:
        worst = max(budgeted, key=lambda r: r.spent - (r.budget or 0))
        excess = worst.spent - (worst.budget or 0)
        if excess > 0:
            notes.append(
                [(f"{name_of(worst)} went furthest over", True), (f", by {cash(excess)}.", False)]
            )
        else:
            notes.append([("No category went over its budget.", True)])
    used = [r for r in report.rows if r.spent]
    if len(used) > 3:
        share = round(sum(r.spent for r in used[:3]) * 100 / sum(r.spent for r in used))
        notes.append(
            [
                (f"{share}% went to three categories", True),
                (f": {_and([name_of(r) for r in used[:3]])}.", False),
            ]
        )
    return notes
