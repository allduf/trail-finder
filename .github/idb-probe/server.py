import http.server, os, urllib.parse
os.chdir(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        p = urllib.parse.urlparse(self.path)
        if p.path == "/done":
            step = urllib.parse.parse_qs(p.query)["s"][0]
            print("DONE", self.path, flush=True)
            if step in ("ride", "drop", "look"): open("/tmp/step-" + step, "w").close()
            self.send_response(204); self.end_headers(); return
        super().do_GET()
http.server.ThreadingHTTPServer(("127.0.0.1", 8123), H).serve_forever()
