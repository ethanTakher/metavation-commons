"""Student names stay out of the public room.

The group repos are private and the room is a public page, so the copy of output.js that is published has
the class's names taken out of its comments. A full name or a GitHub login anywhere else in the file (in a
string the piece would draw, say) stops the file, because the collector will not rewrite a student's code.

The names come from the teacher's private group map at run time. None are written in this repo.

Known limit: a nickname on its own in a comment ("Ford did this part") is not caught. A nickname in front of
a last name ("Ford Wong") is.
"""
import re
from jslex import regions

MARK = "[name]"


class Names:
    def __init__(self, members):
        """members: a list of {"name": "First Last", "github": "login"}"""
        fulls, firsts, lasts, logins = set(), set(), set(), set()
        for m in members:
            parts = (m.get("name") or "").split()
            if len(parts) >= 2:
                fulls.add(" ".join(parts))
                firsts.add(parts[0])
                lasts.add(" ".join(parts[1:]))
                for w in parts[1:]:
                    for piece in w.split("-"):
                        if len(piece) >= 3:
                            lasts.add(piece)
                    lasts.add(w)
            login = (m.get("github") or "").strip()
            if len(login) >= 5:
                logins.add(login)
        alt = lambda words: "|".join(sorted((re.escape(w) for w in words), key=len, reverse=True)) or r"(?!x)x"
        # In a comment: a last name as it is capitalised in the roster, with the capitalised word in front of it
        # (the first name, or a nickname); a first name on its own; a login.
        self.in_comment = re.compile(
            r"(?:\b[A-Z][\w'’-]*[ \t]+)?\b(?:%s)\b|\b(?:%s)\b|(?i:\b(?:%s)\b)" % (alt(lasts), alt(firsts), alt(logins)))
        # Anywhere else: a whole name, or a login, in any capitalisation.
        self.elsewhere = re.compile(r"(?i)\b(?:%s)\b" % alt({re.sub(r"\s+", " ", f) for f in fulls} | logins).replace(r"\ ", r"\s+"))

    def clean(self, src):
        """Returns (published_text, comments_changed, line_of_a_name_outside_comments_or_None)."""
        out, changed, bad_line = [], 0, None
        for kind, a, b in regions(src):
            text = src[a:b]
            if kind == "comment":
                new, k = self.in_comment.subn(MARK, text)
                changed += k
                out.append(new)
            else:
                m = self.elsewhere.search(text)
                if m and bad_line is None:
                    bad_line = src.count("\n", 0, a + m.start()) + 1
                out.append(text)
        return "".join(out), changed, bad_line
