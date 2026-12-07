"""A small reader for JavaScript source: which stretches are comments, which are strings, which are code.

It is not a parser. It knows enough to answer two questions about a student's output.js:
is there an `import` in the code, and is there a name in a comment. The one hard case in JavaScript is a
slash, which can start a regular expression or mean "divided by"; this guesses from what came before it,
the way editors do. A wrong guess can only make the collector stricter or looser about one file, and the
file is then run in a real browser before it is published.
"""
import re

# after these words a slash starts a regular expression, not a division
_REGEX_WORDS = {"return", "typeof", "case", "do", "else", "in", "of", "void", "delete", "throw", "new", "yield", "await", "instanceof"}
_WORD = re.compile(r"[A-Za-z_$][A-Za-z0-9_$]*")
_EOL = re.compile("[\n\r\u2028\u2029]")       # every character JavaScript counts as the end of a line


def regions(src):
    """Return a list of (kind, start, end). kind is 'code', 'comment', 'string' or 'regex'. The list covers src exactly."""
    out = []
    n = len(src)
    i = 0
    code_start = 0
    last = ""          # the last thing seen in code that was not white space: a word or one character
    braces = []        # one entry per open "{": True if it was opened by "${" inside a template string

    def flush(upto):
        nonlocal code_start
        if upto > code_start:
            out.append(("code", code_start, upto))
        code_start = upto

    def template(j):
        """j is just past a backtick, or just past the "}" that closes a ${...}. Returns (end, reopened):
        end is where this stretch of string stops; reopened is True if it stopped at "${"."""
        while j < n:
            c = src[j]
            if c == "\\":
                j += 2
            elif c == "`":
                return j + 1, False
            elif c == "$" and j + 1 < n and src[j + 1] == "{":
                return j + 2, True
            else:
                j += 1
        return n, False

    while i < n:
        c = src[i]
        two = src[i:i + 2]
        if two == "//":
            flush(i)
            m = _EOL.search(src, i)
            j = m.start() if m else n
            out.append(("comment", i, j)); i = code_start = j
        elif two == "/*":
            flush(i)
            j = src.find("*/", i + 2)
            j = n if j < 0 else j + 2
            out.append(("comment", i, j)); i = code_start = j
        elif c in "'\"":
            flush(i)
            j = i + 1
            while j < n and src[j] != c and src[j] not in "\n\r":
                j += 2 if src[j] == "\\" else 1
            j = min(n, j + 1)
            out.append(("string", i, j)); i = code_start = j; last = "str"
        elif c == "`":
            flush(i)
            j, reopened = template(i + 1)
            out.append(("string", i, j)); i = code_start = j
            if reopened:
                braces.append(True); last = "{"
            else:
                last = "str"
        elif c == "{":
            braces.append(False); last = c; i += 1
        elif c == "}":
            if braces and braces.pop():
                flush(i)
                j, reopened = template(i + 1)
                out.append(("string", i, j)); i = code_start = j
                if reopened:
                    braces.append(True); last = "{"
                else:
                    last = "str"
            else:
                last = c; i += 1
        elif c == "/":
            is_regex = last == "" or last in _REGEX_WORDS or (len(last) == 1 and last in "(,=:[!&|?{};+-*%<>~^")
            if is_regex:
                flush(i)
                j = i + 1; in_class = False
                while j < n and src[j] != "\n":
                    if src[j] == "\\":
                        j += 2; continue
                    if src[j] == "[":
                        in_class = True
                    elif src[j] == "]":
                        in_class = False
                    elif src[j] == "/" and not in_class:
                        j += 1; break
                    j += 1
                while j < n and src[j].isalpha():
                    j += 1
                out.append(("regex", i, j)); i = code_start = j; last = "str"
            else:
                last = c; i += 1
        elif c.isspace():
            i += 1
        else:
            m = _WORD.match(src, i)
            if m:
                last = m.group(0); i = m.end()
            else:
                last = c; i += 1
    flush(n)
    return out


def find_import(src):
    """Line number (1-based) of the first `import` in code, or None. obj.import and words like importance do not count."""
    for kind, a, b in regions(src):
        if kind != "code":
            continue
        for m in re.finditer(r"(?<![\w$.])import(?![\w$])", src[a:b]):
            return src.count("\n", 0, a + m.start()) + 1
    return None
