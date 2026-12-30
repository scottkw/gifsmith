#!/usr/bin/env python3
# The one-minute GIPHY check for Gifsmith. It answers what GIPHY's docs do not say: how an unknown ID
# comes back in a lookup of many IDs, and whether your key can look up a Clip.
#
#   python3 -I scripts/giphy-check.py
#
# It spends at most 3 of your key's 100 requests per hour. The key is only in this program's memory:
# not in a file, an argument, an environment variable or the output.
import getpass
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import warnings

API = "https://api.giphy.com"
MADE_UP = "zzzzNotARealGif0000"


def main(argv, base=API):
    return 1


def self_test():
    """Runs main() against a server in this process and reads what it printed."""
    import contextlib
    import io
    import socket
    import threading
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    key = "selftest-key-123"
    ids = ["real%02d" % i for i in range(30)]
    seen, elsewhere, mode = [], [], [""]

    def answer(path, query):
        """(status, headers, body) of the fake GIPHY for the current mode."""
        if mode[0] == "401":
            return 401, {}, {"meta": {"status": 401, "msg": key}}
        if mode[0] == "redirect first" or (mode[0] == "redirect lookup" and path == "/v1/gifs"):
            return 302, {"Location": other + path + "?api_key=" + key}, {}
        meta = {"status": 200, "response_id": "abc"}
        if path == "/v1/gifs/trending":
            return 200, {}, {"data": [{"id": i} for i in ids], "meta": meta}
        asked = query["ids"][0].split(",")
        if path == "/v1/content":
            if mode[0] == "403 clip":
                return 403, {}, {}
            clip = {"id": asked[0], "video": {"assets": {"720p": {"url": "https://media.example/x.mp4"}}}}
            return 200, {}, {"data": [clip], "meta": meta}
        if mode[0] == "404":
            return 404, {"Retry-After": "30"}, {}
        if mode[0] == "synthetic":
            return 200, {}, {"data": [], "meta": {"status": 200, "response_id": ""}}
        if mode[0] == "null":
            data = [None if i == MADE_UP else {"id": i} for i in reversed(asked)]
        else:  # "omit": the unknown ID is left out. The answer also repeats the key, which must not be printed.
            data = [{"id": i, "title": key} for i in asked if i != MADE_UP]
        headers = {"X-RateLimit-Remaining": "97", "X-RateLimit-Reset": key}
        return 200, headers, {"data": data, "meta": meta}

    class Fake(BaseHTTPRequestHandler):
        def log_message(self, *args):  # the default log prints the query, key included
            pass

        def do_GET(self):
            url = urllib.parse.urlsplit(self.path)
            query = urllib.parse.parse_qs(url.query)
            seen.append((url.path, query))
            status, headers, body = answer(url.path, query)
            raw = json.dumps(body).encode()
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

    class Elsewhere(Fake):
        def do_GET(self):  # nothing may ever arrive here
            elsewhere.append(self.path)
            self.send_response(204)
            self.end_headers()

    servers = [ThreadingHTTPServer(("127.0.0.1", 0), h) for h in (Fake, Elsewhere)]
    for s in servers:
        threading.Thread(target=s.serve_forever, daemon=True).start()
    base, other = ("http://127.0.0.1:%d" % s.server_address[1] for s in servers)
    with socket.socket() as sock:  # a port nobody listens on once this closes
        sock.bind(("127.0.0.1", 0))
        closed = "http://127.0.0.1:%d" % sock.getsockname()[1]

    clip = "https://giphy.com/clips/some-title-clipID123/?x=1"
    limits = "limit headers: X-RateLimit-Remaining 97, X-RateLimit-Reset (not a number)"
    # (case, mode, Clip typed, requests expected, lines that must be printed)
    cases = [
        ("unknown ID left out", "omit", clip, 3, [
            "1. Trending: HTTP 200", "2. Lookup by ID: HTTP 200", "asked for 31, returned 30", "real IDs that came back: 30 of 30",
            "made-up ID: left out", "order kept: yes", "response_id set: yes", "answer size: 0.00 MB", limits,
            "3. Clip lookup: HTTP 200", "the Clip came back: yes", "it has an MP4: yes"]),
        ("unknown ID as null", "null", "", 2, [
            "asked for 31, returned 30", "made-up ID: returned empty", "order kept: no", "3. Clip lookup: skipped"]),
        ("whole answer 404", "404", "", 2, [
            "2. Lookup by ID: HTTP 404", "made-up ID: made the whole answer fail", "limit headers: Retry-After 30"]),
        ("empty answer without response_id", "synthetic", "", 2, [
            "asked for 31, returned 0", "made-up ID: the whole answer came back empty", "response_id set: no"]),
        ("401", "401", clip, 1, ["1. Trending: HTTP 401", "requests 2 and 3 were not sent"]),
        ("403 on the Clip lookup", "403 clip", "clipID123", 3, ["3. Clip lookup: HTTP 403"]),
        ("no Clip given", "omit", "", 2, ["3. Clip lookup: skipped"]),
        ("a redirect", "redirect first", clip, 1, ["1. Trending: HTTP 302"]),
        ("a redirected lookup", "redirect lookup", "", 2, ["2. Lookup by ID: HTTP 302"]),
        ("a connection error", "closed", clip, 0, ["1. Trending: no answer (URLError)"]),
        ("echo cannot be turned off", "no echo", "", 0, ["Stopped: GetPassWarning"]),
        ("a key as an argument", "argument", "", 0, ["Never pass the key"]),
    ]

    failures = []
    real_getpass, real_stdin = getpass.getpass, sys.stdin
    for name, how, typed, requests, lines in cases:
        del seen[:], elsewhere[:]
        mode[0] = how
        # fallback_getpass is what getpass does without a terminal: it warns, then would read with echo.
        getpass.getpass = getpass.fallback_getpass if how == "no echo" else lambda prompt="": key
        sys.stdin = io.StringIO((key if how == "no echo" else typed) + "\n")
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                code = main([key] if how == "argument" else [], base=closed if how == "closed" else base)
        finally:
            getpass.getpass, sys.stdin = real_getpass, real_stdin
        text = out.getvalue()
        problems = ["missing: " + line for line in lines if line not in text]
        if len(seen) != requests:
            problems.append("%d requests, expected %d" % (len(seen), requests))
        if elsewhere:
            problems.append("a redirect was followed")
        if any("rating" in query for path, query in seen if not path.endswith("trending")):
            problems.append("rating sent on a lookup")
        for path, query in seen:
            if path == "/v1/gifs":
                asked = query["ids"][0].split(",")
                if asked[3:4] != [MADE_UP] or query["limit"] != [str(len(asked))]:
                    problems.append("the lookup is not the app's: made-up ID fourth, limit = number of IDs")
            if path == "/v1/content" and query["ids"] != ["clipID123"]:
                problems.append("wrong Clip ID")
        if key in text:
            problems.append("THE KEY IS IN THE OUTPUT")
        if (code == 0) != (requests >= 2):
            problems.append("exit code %r" % code)
        print("%-4s %s" % ("FAIL" if problems else "ok", name))
        failures += ["%s: %s" % (name, p) for p in problems]

    for s in servers:
        s.shutdown()
        s.server_close()
    for failure in failures:
        print(failure)
    print("self-test failed" if failures else "self-test passed: %d cases" % len(cases))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(self_test() if sys.argv[1:] == ["--self-test"] else main(sys.argv[1:]))
