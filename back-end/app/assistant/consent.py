"""The page where a person allows or denies an assistant, in MyTracker's look and plain words.

Only the page is ours: the library still checks the request, issues the one-time tokens and
cookies, and handles the answer (see `AssistantSignInProvider._show_consent_page`).
"""

from html import escape
from urllib.parse import urlencode

from app.auth import GoogleIdentity

# As strict as the library's own: no scripts, nothing loaded from elsewhere. `form-action` is left
# out because browsers apply it to the redirects that follow, which end at the assistant.
CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"

LOGO = """<svg viewBox="0 0 512 512" width="56" height="56" role="img" aria-label="MyTracker">
<defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17264a"/>
<stop offset="1" stop-color="#0a0e1a"/></linearGradient></defs>
<rect width="512" height="512" rx="112" fill="url(#a)"/>
<path d="M160 155h192M160 256h192M160 357h192" fill="none" stroke="#fff" stroke-linecap="round"
 stroke-opacity=".48" stroke-width="24"/><circle cx="126" cy="155" r="28" fill="#4b8bff"/>
<circle cx="126" cy="256" r="28" fill="#4ae3b5"/><circle cx="126" cy="357" r="28" fill="#a7a0ff"/>
</svg>"""

STYLE = """
*{box-sizing:border-box;margin:0}
body{min-height:100vh;display:flex;justify-content:center;align-items:center;padding:24px 20px;
 background:#0a0a0f;color:#f4f4f8;font:15px/1.55 Geist,system-ui,sans-serif}
main{width:100%;max-width:420px}
header{text-align:center;margin-bottom:20px}
h1{margin-top:14px;font-size:24px;line-height:1.25;letter-spacing:-.02em;overflow-wrap:anywhere}
h2{font-size:15px;margin-bottom:2px}
.quiet{color:#a3a9bd}
.card{border:1px solid rgba(125,167,255,.14);border-radius:20px;padding:18px 20px;
 background:linear-gradient(145deg,#171d30,#111725 52%,#0d121e)}
.card>div+div{margin-top:14px;padding-top:14px;border-top:1px solid rgba(255,255,255,.07)}
.ok{color:#4ae3b5}
.account{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;
 font-size:14px}
.account p{min-width:0;overflow-wrap:anywhere}
.account a{flex-shrink:0}
.buttons{display:flex;gap:12px;margin-top:18px}
button{flex:1;padding:14px;border-radius:999px;font:600 16px Geist,system-ui,sans-serif;
 cursor:pointer}
.allow{border:0;color:#08101f;background:linear-gradient(180deg,#76a8ff,#4b8bff)}
.deny{color:#f4f4f8;background:#15151c;border:1px solid rgba(255,255,255,.16)}
button:hover{filter:brightness(1.1)}
button:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid #fff;
 outline-offset:2px}
details{margin-top:18px;font-size:13px}
summary{cursor:pointer;color:#a3a9bd}
dl{margin-top:8px}dt{color:#a3a9bd}dd{margin-bottom:8px;overflow-wrap:anywhere}
footer{margin-top:16px;text-align:center;font-size:13px}
a{color:#76a8ff}
"""


def consent_page(
    *,
    name: str,
    verified_domain: str | None,
    client_id: str,
    redirect_uri: str,
    txn_id: str,
    csrf_token: str,
    app_url: str,
    person: GoogleIdentity | None,
) -> str:
    # The assistant chooses its own name and addresses, so nothing here is trusted as HTML.
    name = escape(" ".join(name.split())[:60] or "An AI assistant")
    who = (
        f'<span class="ok">✓ Verified: {escape(verified_domain)}</span>'
        if verified_domain
        else "This is the name it gave us. We could not verify who runs it."
    )
    account = account_field = ""
    before = "You sign in with Google next. "
    google = """<dt>From Google</dt><dd>Your account ID, email address, name and picture, to find your
MyTracker profile</dd>"""
    if person:
        other = escape("?" + urlencode({"txn_id": txn_id, "other_account": "1"}))
        account = f"""<section class="card account">
<p><span class="quiet">Signed in as</span><br><b>{escape(person.name or person.email)}</b><br>
<span class="quiet">{escape(person.email)}</span></p>
<a href="{other}">Use another account</a>
</section>"""
        account_field = f'<input type="hidden" name="account" value="{escape(person.sub)}" />'
        before, google = "It stays connected if you sign out of the app. ", ""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="{escape(CSP)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Connect {name} to MyTracker</title>
<style>{STYLE}</style>
</head>
<body>
<main>
<header>
{LOGO}
<h1>{name} wants to connect to your MyTracker</h1>
<p class="quiet">{who}</p>
</header>
<section class="card">
<div><h2>It can see</h2>
<p class="quiet">Your payment account names, categories, personal transactions, budgets and
notifications, such as payments due, invitations and reminders. What it reads goes to the company
that runs it.</p></div>
<div><h2>It can suggest</h2>
<p class="quiet">Adding or changing transactions. Nothing changes until you confirm it in the app.
It can’t delete anything.</p></div>
<div><h2>It can add</h2>
<p class="quiet">Meals you tell it about. They go straight into your food diary, marked as added by
AI.</p></div>
<div><h2>It can’t see</h2>
<p class="quiet">Group expenses, the meals in your food diary, your meal plans or your Google
password.</p></div>
</section>
{account}
<form method="POST" action="consent">
<input type="hidden" name="txn_id" value="{escape(txn_id)}" />
<input type="hidden" name="csrf_token" value="{escape(csrf_token)}" />
<input type="hidden" name="submit" value="true" />
{account_field}
<div class="buttons">
<button type="submit" name="action" value="deny" class="deny">Deny</button>
<button type="submit" name="action" value="approve" class="allow">Allow</button>
</div>
</form>
<details>
<summary>Technical details</summary>
<dl>
<dt>App ID</dt><dd>{escape(client_id)}</dd>
<dt>Sent back to</dt><dd>{escape(redirect_uri)}</dd>
{google}
</dl>
</details>
<footer class="quiet">{before}Disconnect at any time in your profile.<br>
<a href="{escape(app_url)}/privacy" target="_blank" rel="noopener noreferrer">Privacy policy</a>
</footer>
</main>
</body>
</html>"""
