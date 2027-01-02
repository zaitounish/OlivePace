"""Check the production shell and offline artwork with an empty local profile."""
import socket
import subprocess
from http.client import HTTPConnection
from time import sleep
from pathlib import Path

from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

from browser import run


def check(driver, _):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    command = ["node", "node_modules/next/dist/bin/next", "start",
               "--hostname", "127.0.0.1", "--port", str(port)]
    with subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)) as server:
        try:
            for _ in range(100):
                if server.poll() is not None:
                    raise RuntimeError("Build the production app with npm run build first.")
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=.2):
                        break
                except OSError:
                    sleep(.1)
            check_shell(driver, port, server)
        finally:
            if server.poll() is None:
                server.terminate()


def check_shell(driver, port, server):
    base = f"http://127.0.0.1:{port}"
    wait = WebDriverWait(driver, 20)
    js = driver.execute_script

    for route, expected in (("/sign-in", 200), ("/today", 307), ("/preview", 404), ("/offline", 200)):
        conn = HTTPConnection("127.0.0.1", port, timeout=10)
        try:
            conn.request("GET", route)
            response = conn.getresponse()
            assert response.status == expected, (route, response.status)
            if route == "/today":
                assert response.getheader("Location") in ("/sign-in", base + "/sign-in")
        finally:
            conn.close()
    print("PASS  Production sign-in, protected Today, disabled preview and offline route", flush=True)
    driver.get(base + "/sign-in")
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".entry .grove"))
    wait.until(lambda d: js("return !!navigator.serviceWorker.controller"), "service worker control")
    paths = driver.execute_async_script("""
      const done=arguments[0];
      caches.keys().then(names=>Promise.all(names.map(async name=>(await (await caches.open(name)).keys())
        .map(req=>new URL(req.url).pathname)))).then(all=>done(all.flat()),()=>done([]))
    """)
    art = {"/" + p.name for p in (Path(__file__).resolve().parents[2] / "public").glob("*.webp")}
    assert len(art) == 20 and art.issubset(paths), "missing Focus artwork"
    assert "/offline" in paths and not {"/preview", "/today", "/sign-in"}.intersection(paths), "cache boundary"
    # The service worker has its own network context. Take down this disposable
    # server too so a navigation cannot receive an online redirect to sign-in.
    server.terminate()
    server.wait(timeout=10)
    driver.execute_cdp_cmd("Network.enable", {})
    driver.execute_cdp_cmd("Network.emulateNetworkConditions", dict(
        offline=True, latency=0, downloadThroughput=0, uploadThroughput=0))
    try:
        driver.get(base + "/today")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".entry .retry"), "signed-out offline shell")
        assert not driver.find_elements(By.CSS_SELECTOR, ".win .rail, .stage"), "unexpected workspace"
        assert js("return !navigator.onLine")
        assert driver.execute_async_script("""
          const done=arguments[1];
          Promise.all(arguments[0].map(url=>{const i=new Image(); i.src=url; return i.decode()}))
            .then(()=>done(true),()=>done(false))
        """, sorted(art)), "offline artwork decoding"
    finally:
        driver.execute_cdp_cmd("Network.emulateNetworkConditions", dict(
            offline=False, latency=0, downloadThroughput=-1, uploadThroughput=-1))
    print("PASS  Empty offline shell, cache boundary and all 20 offline Focus assets", flush=True)


if __name__ == "__main__":
    run(check, 0)
