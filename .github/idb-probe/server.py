import http.server, os, urllib.parse
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../.."))
class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        p = urllib.parse.urlparse(self.path)
        if p.path == "/done":
            step = urllib.parse.parse_qs(p.query)["s"][0]
            print("DONE", self.path, flush=True)
            if step in ("ride", "drop", "look"): open("/tmp/step-" + step, "w").close()
            self.send_response(204); self.end_headers(); return
        if p.path == "/start.html":
            do = open("/tmp/do").read().strip()
            self.send_response(302); self.send_header("Cache-Control", "no-store")
            self.send_header("Location", "/ride.html#rides" if do == "tours" else "/.github/idb-probe/page.html?do=" + do); self.end_headers(); return
        super().do_GET()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 8080), H).serve_forever()
