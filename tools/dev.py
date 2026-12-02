#!/usr/bin/env python3
"""StemSiege dev launcher (macOS/Linux/Windows, Python 3 stdlib only).

  • Live preview of the web app at http://localhost:5173 (reloads the page whenever a file changes)
  • Auto-commit + push of every change to GitHub → the GitHub Pages workflow republishes the live web app

Run:  python3 tools/dev.py      (or double-click "Start StemSiege Dev.command" on a Mac)
"""
import http.server, os, socketserver, subprocess, sys, threading, time, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, "app")
REMOTE = "https://github.com/stemsiege/app.git"
BRANCH = "main"
PORT = int(os.environ.get("STEMSIEGE_PORT", "5173"))
QUIET_SECONDS = 6          # wait this long after the last change before committing
IGNORE_DIRS = {".git", "node_modules", "dist", "__pycache__"}
IGNORE_FILES = {".DS_Store"}

version = 0
cond = threading.Condition()

def log(msg):
    print(f"[{datetime.datetime.now():%H:%M:%S}] {msg}", flush=True)

def git(*args, check=False):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip())
    return r

# ---------------- git ----------------
def ensure_repo():
    if not os.path.isdir(os.path.join(ROOT, ".git")):
        log("Setting up git for this folder…")
        git("init", check=True)
        git("checkout", "-B", BRANCH)
    if git("config", "user.name").stdout.strip() == "":
        git("config", "user.name", "StemSiege dev")
    if git("config", "user.email").stdout.strip() == "":
        git("config", "user.email", "dev@stemsiege.local")
    remotes = git("remote").stdout.split()
    if "origin" not in remotes:
        git("remote", "add", "origin", REMOTE)
    git("add", "-A")
    if git("diff", "--cached", "--quiet").returncode != 0:
        git("commit", "-m", "StemSiege: full project", check=True)
    # Join up with whatever was uploaded on github.com before (keeps their history, uses our files)
    if git("fetch", "origin").returncode == 0 and git("rev-parse", "--verify", f"origin/{BRANCH}").returncode == 0:
        if git("merge-base", "--is-ancestor", f"origin/{BRANCH}", "HEAD").returncode != 0:
            git("merge", "-s", "ours", "--allow-unrelated-histories", "-m", "Merge earlier web upload", f"origin/{BRANCH}")
    push()

AUTH_HELP = """
  GitHub needs you to sign in once (it's remembered after that):
    1. Open https://github.com/settings/tokens/new  (Note: StemSiege, Expiration: as you like)
       Tick the scopes:  repo  and  workflow   → Generate token → copy it.
    2. Back here, when asked:  Username = your GitHub username,  Password = paste the token.
  (Nothing shows while you paste — that's normal.)
"""

def push():
    r = git("push", "-u", "origin", BRANCH)
    if r.returncode == 0:
        log("✓ Pushed to GitHub — the live web app updates in about a minute.")
        return True
    err = (r.stderr or "") + (r.stdout or "")
    if "rejected" in err or "fetch first" in err or "non-fast-forward" in err:
        log("GitHub has newer changes — pulling them in first…")
        git("pull", "--rebase", "--autostash", "origin", BRANCH)
        if git("push", "-u", "origin", BRANCH).returncode == 0:
            log("✓ Pushed to GitHub.")
            return True
    if "Authentication" in err or "could not read Username" in err or "403" in err or "denied" in err.lower():
        log("✗ GitHub sign-in needed." + AUTH_HELP)
        # retry interactively so git can ask for the username/token in this window
        if subprocess.run(["git", "push", "-u", "origin", BRANCH], cwd=ROOT).returncode == 0:
            log("✓ Signed in and pushed.")
            return True
    log("✗ Push failed:\n" + err.strip())
    return False

def sync(changed):
    git("add", "-A")
    if git("diff", "--cached", "--quiet").returncode == 0:
        return
    names = sorted({os.path.relpath(p, ROOT) for p in changed})[:6]
    msg = "Auto-update: " + ", ".join(names) + (" …" if len(changed) > 6 else "")
    git("commit", "-m", msg)
    log("Committed: " + msg)
    push()

# ---------------- watcher ----------------
def snapshot():
    out = {}
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in IGNORE_DIRS]
        for f in files:
            if f in IGNORE_FILES or f.endswith("~"):
                continue
            p = os.path.join(d, f)
            try:
                out[p] = os.stat(p).st_mtime_ns
            except OSError:
                pass
    return out

def watch():
    global version
    prev = snapshot()
    pending, last_change = set(), 0.0
    while True:
        time.sleep(0.6)
        cur = snapshot()
        changed = {p for p in cur if prev.get(p) != cur[p]} | (set(prev) - set(cur))
        prev = cur
        if changed:
            pending |= changed
            last_change = time.time()
            with cond:
                version += 1
                cond.notify_all()
            log("Changed: " + ", ".join(sorted(os.path.relpath(p, ROOT) for p in changed)[:5]) + " → preview reloaded")
        if pending and time.time() - last_change > QUIET_SECONDS:
            batch, pending = pending, set()
            threading.Thread(target=sync, args=(batch,), daemon=True).start()

# ---------------- live preview server ----------------
LIVE = b"<script>(()=>{const s=new EventSource('/__live');s.onmessage=()=>location.reload();})();</script>"

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=APP, **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/__live"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            seen = version
            try:
                while True:
                    with cond:
                        cond.wait(timeout=15)
                        now = version
                    self.wfile.write(b"data: reload\n\n" if now != seen else b": ping\n\n")
                    self.wfile.flush()
                    seen = now
            except (BrokenPipeError, ConnectionResetError):
                return
        path = self.path.split("?")[0]
        if path in ("/", "/index.html"):
            path = "/app.html"
        if path.endswith(".html"):
            f = os.path.join(APP, path.lstrip("/"))
            if os.path.isfile(f):
                html = open(f, "rb").read().replace(b"</body>", LIVE + b"</body>")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(html)))
                self.end_headers()
                self.wfile.write(html)
                return
        return super().do_GET()

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

if __name__ == "__main__":
    print("\n  ⚔  STEMSIEGE DEV  ⚔\n")
    try:
        ensure_repo()
    except Exception as e:
        log(f"Git setup problem: {e}\n  (Preview still works; changes will be pushed once git is fixed.)")
    port = PORT
    for p in range(PORT, PORT + 10):
        try:
            srv = Server(("127.0.0.1", p), Handler)
            port = p
            break
        except OSError:
            continue
    threading.Thread(target=watch, daemon=True).start()
    log(f"Live preview: http://localhost:{port}   (keep this window open; Ctrl+C to stop)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
