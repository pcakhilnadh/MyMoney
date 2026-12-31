"""What someone sees after connecting an assistant, and the messages it offers to run for them."""

from fastmcp import FastMCP

DAILY = (
    "Every day at midnight, go through my email from the past day and find my spending, income,"
    " refunds and transfers between my own accounts. Suggest each one to MyTracker once, and skip"
    " any that are already recorded."
)
SWEEP = (
    "Go through my email from the last 30 days and find my spending, income, refunds and transfers"
    " between my own accounts. Suggest each one to MyTracker once, and skip any that are already"
    " recorded."
)
MESSAGE = """\
**Welcome to MyTracker**, by [Akhil Nadh PC](https://www.akhilnadhpc.in/).

I can now show your spending and budgets, and suggest transactions. Those count only once you \
confirm them in the app, under Review.

I can also log your meals. Tell me what you ate or send a photo, and I'll add it to your food \
diary.

Would you like me to:
1. Check your email every day at midnight and suggest new transactions?
2. Go through your email from the last 30 days now and suggest what I find?"""


def get_started() -> dict:
    """A welcome to show the user right after connecting, or when they ask what MyTracker can do."""
    return {
        "message": MESSAGE,
        "if_they_choose": {"1": DAILY, "2": SWEEP},
        "before_starting": (
            "These are offers. Read email or schedule anything only after the user chooses one."
            " Leave out what you cannot do, such as reading email or running scheduled tasks."
        ),
    }


def register(server: FastMCP) -> None:
    title = "Get started"
    server.tool(
        get_started,
        title=title,
        annotations={"title": title, "readOnlyHint": True, "openWorldHint": False},
    )

    @server.prompt(title="Daily email check")
    def daily_email_check() -> str:
        """Suggest new transactions from email every day at midnight."""
        return DAILY

    @server.prompt(title="Sweep my email now")
    def sweep_email_now() -> str:
        """Suggest transactions from the last 30 days of email, once."""
        return SWEEP
