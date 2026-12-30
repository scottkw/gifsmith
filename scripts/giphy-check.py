#!/usr/bin/env python3
# The one-minute GIPHY check for Gifsmith. It answers what GIPHY's docs do not say: how an unknown ID
# comes back in a lookup of many IDs (GIFs and Clips), whether your key can look up a Clip, and whether
# the answers carry the addresses Gifsmith needs.
#
#   python3 -I scripts/giphy-check.py
#
# It spends at most 4 of your key's 100 requests per hour. The key is only in this program's memory:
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


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):  # the 3xx comes back as an error; the key goes nowhere else
        return None


def get(base, path, params):
    """One request: (status, headers, body)."""
    # ProxyHandler({}): no proxy is read from the environment, so the address is the only destination.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect)
    try:
        with opener.open(base + path + "?" + urllib.parse.urlencode(params), timeout=15) as response:
            return response.status, response.headers, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.headers, error.read()


def request(label, base, path, params):
    """get() that prints the status, or the type of what went wrong: an exception's text can hold the URL."""
    try:
        status, headers, body = get(base, path, params)
    except Exception as error:
        print("%s: no answer (%s)" % (label, type(error).__name__))
        return None, {}, b""
    print("%s: HTTP %d" % (label, status))
    return status, headers, body


def answered(body):
    """(data as a list, whether meta.response_id is set). Raises on anything that is not JSON."""
    parsed = json.loads(body)
    data = parsed.get("data")
    return data if isinstance(data, list) else [], bool((parsed.get("meta") or {}).get("response_id"))


def limit_headers(headers):
    # Numbers only: the output is pasted into a chat.
    found = ["%s %s" % (name, value if re.fullmatch(r"[0-9]{1,12}", value) else "(not a number)")
             for name, value in headers.items() if re.search("limit|remaining|reset|retry", name, re.I)]
    print("   limit headers: %s" % (", ".join(found) or "none"))


def yes(value):
    return "yes" if value else "no"


def rendition(item, name):
    """item's images.<name>.url, or None."""
    return ((item.get("images") or {}).get(name) or {}).get("url")


def trending(base, key):
    """Up to 99 real IDs from two pages: with the made-up one, as many as the app's largest lookup."""
    ids = []
    for label, offset in (("1. Trending", 0), ("2. Trending, next page", 50)):
        status, headers, body = request(label, base, "/v1/gifs/trending", {"api_key": key, "limit": 50, "offset": offset})
        if status != 200:
            if status is not None:
                limit_headers(headers)
            break
        ids += [item["id"] for item in answered(body)[0] if item and item.get("id")]
    return list(dict.fromkeys(ids))[:99]  # the pages can overlap


def lookup(base, key, real):
    asked = real[:3] + [MADE_UP] + real[3:]
    # Exactly the app's parameters: no rating, and limit = the number of IDs.
    params = {"api_key": key, "ids": ",".join(asked), "limit": len(asked)}
    status, headers, body = request("3. Lookup by ID", base, "/v1/gifs", params)
    if status is None:
        return
    if status == 200:
        data, response_id = answered(body)
        got = [item.get("id") for item in data if item]
        back = [i for i in got if i in real]
        print("   asked for %d, returned %d" % (len(asked), len(got)))
        print("   real IDs that came back: %d of %d" % (len(back), len(real)))
        if not back:
            fate = "the whole answer came back empty"
        elif any(not item or not item.get("id") or (item["id"] == MADE_UP and not item.get("images")) for item in data):
            fate = "returned empty"
        elif MADE_UP in got:
            fate = "returned as if it were a GIF"
        else:
            fate = "left out"
        print("   made-up ID: %s" % fate)
        print("   order kept: %s" % (yes(back == [i for i in real if i in back]) if back else "nothing to compare"))
        print("   response_id set: %s" % yes(response_id))
        # Gifsmith cannot show a GIF without both (gif in internal/provider/giphy).
        returned = [item for item in data if item and item.get("id") in real]
        print("   returned GIFs without images.fixed_width.url: %d, without images.original.url: %d"
              % tuple(sum(not rendition(item, name) for item in returned) for name in ("fixed_width", "original")))
    elif status in (400, 404):
        print("   made-up ID: made the whole answer fail")
    else:
        print("   made-up ID: not known, the lookup did not succeed")
    print("   answer size: %.2f MB" % (len(body) / 1e6))
    limit_headers(headers)


def clip_lookup(base, key, clip):
    params = {"api_key": key, "ids": clip + "," + MADE_UP, "limit": 2}
    status, headers, body = request("4. Clip lookup", base, "/v1/content", params)
    if status != 200:
        if status in (400, 404):
            print("   made-up ID: made the whole Clip answer fail")
        if status is not None:
            limit_headers(headers)
        return
    found = [item for item in answered(body)[0] if item and item.get("id") == clip]
    assets = ((found[0].get("video") or {}).get("assets") or {}) if found else {}
    print("   the Clip came back: %s" % yes(found))
    # The renditions Gifsmith copies (clipRendition in internal/provider/giphy).
    print("   it has an MP4: %s" % yes(any((assets.get(k) or {}).get("url") for k in ("720p", "480p", "1080p", "360p"))))
    print("   it has images.fixed_width.url: %s" % yes(found and rendition(found[0], "fixed_width")))


def clip_id(typed):
    """The ID of a giphy.com/clips address (the part after its last hyphen), or the ID itself; "" = skip."""
    last = typed.strip().split("?")[0].rstrip("/").split("/")[-1].split("-")[-1]
    return last if re.fullmatch("[A-Za-z0-9]+", last) else ""


def main(argv, base=API):
    # base is for the self-test only: no option or variable reaches it, and only this machine may replace GIPHY.
    if base != API and not base.startswith("http://127.0.0.1:"):
        return 2
    if argv:
        print("Never pass the key as an argument: run python3 -I scripts/giphy-check.py and type it when asked.")
        return 2
    try:
        warnings.simplefilter("error", getpass.GetPassWarning)  # raised before a key would be read with echo
        key = getpass.getpass("GIPHY API key (nothing shows as you type): ").strip()
        if not key:
            print("No key typed. Nothing was sent.")
            return 1
        typed = input("A Clip from giphy.com/clips (address or ID), or Enter to skip: ")
        clip = clip_id(typed)
        if typed.strip() and not clip:
            print("That is not a Clip address or ID, so the Clip lookup is left out.")
        real = trending(base, key)
        if real:
            lookup(base, key, real)
            if clip:
                clip_lookup(base, key, clip)
            else:
                print("4. Clip lookup: skipped (no Clip given)")
        else:
            print("No IDs to look up, so no lookup was sent.")
        print("Copy the lines above into the chat.")
        return 0 if real else 1
    except BaseException as error:  # never a message or a traceback
        print("Stopped: %s" % type(error).__name__)
        return 1


def self_test():
    """Runs main() against a server in this process and reads what it printed."""
    import contextlib
    import io
    import socket
    import threading
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    key = "selftest-key-123"
    ids = ["real%02d" % i for i in range(100)]
    seen, elsewhere, mode = [], [], [""]

    def answer(path, query):
        """(status, headers, body) of the fake GIPHY for the current mode."""
        if mode[0] == "401":
            return 401, {}, {"meta": {"status": 401, "msg": key}}
        if mode[0] == "redirect first" or (mode[0] == "redirect lookup" and path == "/v1/gifs"):
            return 302, {"Location": other + path + "?api_key=" + key}, {}
        meta = {"status": 200, "response_id": "abc"}
        address = {"url": "https://media.example/x.gif"}
        images = {"fixed_width": address, "original": address}
        if path == "/v1/gifs/trending":
            first = int(query["offset"][0])
            return 200, {}, {"data": [{"id": i} for i in ids[first:first + int(query["limit"][0])]], "meta": meta}
        asked = query["ids"][0].split(",")
        if path == "/v1/content":
            if mode[0] == "403 clip":
                return 403, {}, {}
            if mode[0] == "404 clip":
                return 404, {}, {}
            clip = {"id": asked[0], "title": key, "images": images, "video": {"assets": {"720p": {"url": "https://media.example/x.mp4"}}}}
            if mode[0] == "bare clip":
                clip = {"id": asked[0]}
            return 200, {}, {"data": [clip], "meta": meta}
        if mode[0] == "404":
            return 404, {"Retry-After": "30"}, {}
        if mode[0] == "synthetic":
            return 200, {}, {"data": [], "meta": {"status": 200, "response_id": ""}}
        if mode[0] == "hollow":  # the unknown ID comes back as an object with no images
            return 200, {}, {"data": [{"id": i} if i == MADE_UP else {"id": i, "images": {"original": {}}} for i in asked], "meta": meta}
        if mode[0] == "null":
            data = [None if i == MADE_UP else {"id": i} for i in reversed(asked)]
        else:  # "omit": the unknown ID is left out. The answer also repeats the key, which must not be printed.
            data = [{"id": i, "title": key, "images": images} for i in asked if i != MADE_UP]
        if mode[0] == "no fixed_width":
            data[0] = {"id": data[0]["id"], "images": {"original": address}}
            data[1] = {"id": data[1]["id"], "images": {"fixed_width": address, "original": {"url": ""}}}
            data[2] = {"id": data[2]["id"]}
        if mode[0] == "cut":
            data = data[:50]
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
        ("unknown ID left out", "omit", clip, 4, [
            "1. Trending: HTTP 200", "3. Lookup by ID: HTTP 200", "asked for 100, returned 99", "real IDs that came back: 99 of 99",
            "made-up ID: left out", "order kept: yes", "response_id set: yes", "answer size: 0.02 MB", limits,
            "returned GIFs without images.fixed_width.url: 0, without images.original.url: 0",
            "4. Clip lookup: HTTP 200", "the Clip came back: yes", "it has an MP4: yes", "it has images.fixed_width.url: yes"]),
        ("GIFs without an address Gifsmith needs", "no fixed_width", "", 3, [
            "returned GIFs without images.fixed_width.url: 2, without images.original.url: 2"]),
        ("a Clip without renditions", "bare clip", clip, 4, [
            "the Clip came back: yes", "it has an MP4: no", "it has images.fixed_width.url: no"]),
        ("whole Clip answer 404", "404 clip", clip, 4, ["4. Clip lookup: HTTP 404", "made-up ID: made the whole Clip answer fail"]),
        ("unknown ID as null", "null", "", 3, [
            "asked for 100, returned 99", "made-up ID: returned empty", "order kept: no", "4. Clip lookup: skipped"]),
        ("unknown ID as an empty object", "hollow", "", 3, [
            "asked for 100, returned 100", "made-up ID: returned empty", "order kept: yes",
            "returned GIFs without images.fixed_width.url: 99, without images.original.url: 99"]),
        ("a lookup cut to 50", "cut", "", 3, ["asked for 100, returned 50", "real IDs that came back: 50 of 99"]),
        ("whole answer 404", "404", "", 3, [
            "3. Lookup by ID: HTTP 404", "made-up ID: made the whole answer fail", "limit headers: Retry-After 30"]),
        ("empty answer without response_id", "synthetic", "", 3, [
            "asked for 100, returned 0", "made-up ID: the whole answer came back empty", "response_id set: no"]),
        ("401", "401", clip, 1, ["1. Trending: HTTP 401", "no lookup was sent"]),
        ("403 on the Clip lookup", "403 clip", "clipID123", 4, ["4. Clip lookup: HTTP 403"]),
        ("no Clip given", "omit", "", 3, ["4. Clip lookup: skipped"]),
        ("a redirect", "redirect first", clip, 1, ["1. Trending: HTTP 302"]),
        ("a redirected lookup", "redirect lookup", "", 3, ["3. Lookup by ID: HTTP 302"]),
        ("a connection error", "closed", clip, 0, ["1. Trending: no answer (URLError)\nNo IDs to look up"]),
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
            if path == "/v1/content" and (query["ids"] != ["clipID123," + MADE_UP] or query["limit"] != ["2"]):
                problems.append("the Clip lookup is not the Clip and the made-up ID")
        if key in text:  # the fake also sends it as every title
            problems.append("THE KEY IS IN THE OUTPUT")
        if "media.example" in text:
            problems.append("an address is in the output")
        if (code == 0) != (requests >= 3):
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
