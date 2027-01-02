"""Render packaged sign-in, floating timer, and tray panel pages with a local-only host."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

from browser import run

ALLOWED_BASE = {
    "/index.html", "/dashboard.js", "/floating.js", "/floating.html",
    "/boot.js", "/style.css", "/olivepace.svg", "/google.png",
    "/grove-evening.webp", "/grove-morning.webp", "/inter-var.woff2",
}
ALLOWED_ELECTRON = ALLOWED_BASE | {
    "/panel.html", "/panel.js", "/menu.png", "/menu-paused.png",
    "/mb-morning.jpg", "/mb-evening.jpg", "/mb-dawn.jpg", "/mb-sunset.jpg",
    "/mb-rain.jpg", "/mb-winter.jpg", "/mb-nile.jpg", "/mb-lavender.jpg",
    "/mb-cove.jpg", "/mb-desert.jpg",
}


class Renderer(SimpleHTTPRequestHandler):
    allowed = ALLOWED_BASE

    def log_message(self, *args):
        pass

    def do_GET(self):
        clean = self.path.split("?", 1)[0]
        if clean == "/tauri.js":
            # Supply the native bridge in the test browser, without loading Tauri IPC.
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.end_headers()
            return
        if clean not in self.allowed:
            self.send_error(404)
            return
        super().do_GET()


def check(driver, _port):
    root = Path(__file__).resolve().parents[2] / "desktop"
    wait = WebDriverWait(driver, 10)
    js = driver.execute_script
    driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": """
      window.panelStyle = new URLSearchParams(location.search).get('style') || 'day';
      window.floatingPinned = true;
      window.oliveDesktop={
        platform:'win32', backdrop:'none',
        configure:async()=>false, read:async()=>null, write:async()=>{},
        theme:()=>{}, timerState:()=>{}, popup:async()=>null, onMenu:()=>()=>{},
        panelStyle:async()=>{}, openPanel:async()=>{}, record:async()=>{},
        onShortcut:()=>()=>{}
      };
      window.oliveCompanion={
        start:async()=>({kept:null,failed:false}), hold:async()=>false, draft:()=>{},
        size:(h)=>{window.panelHeight=h}, close:()=>{window.closedCount=(window.closedCount||0)+1},
        open:()=>{window.openedCount=(window.openedCount||0)+1}, drag:()=>{},
        dragStart:()=>{window.dragStarted=(window.dragStarted||0)+1}, dragMove:()=>{}, dragEnd:()=>{},
        resizeStart:()=>{window.resizeStarted=(window.resizeStarted||0)+1}, resizeMove:()=>{}, resizeEnd:()=>{},
        pin:async(on)=>{window.floatingPinned=!!on; return !!on},
        float:()=>{window.floatedCount=(window.floatedCount||0)+1},
        popup:async(items)=>{window.popupItems=items; return null}
      };
      window.fetch = () => Promise.reject(new Error("Local test only"));
      window.bus = new BroadcastChannel("olivepace:companion:v1");
      window.received = [];
      window.bus.onmessage = e => window.received.push(e.data);
    """})
    for folder in ("dist", "electron/dist/ui"):
        handler = type("ScopedRenderer", (Renderer,), {
            "allowed": ALLOWED_ELECTRON if folder.startswith("electron") else ALLOWED_BASE,
        })
        with ThreadingHTTPServer(("127.0.0.1", 0), partial(handler, directory=str(root / folder))) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                base = f"http://127.0.0.1:{server.server_port}"
                driver.get(base + "/index.html")
                wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".entry input[type=email], .entry input[name=url]"), folder + " sign-in")
                assert js("return document.querySelector('.entry main').offsetWidth") == 440
                assert js("return getComputedStyle(document.querySelector('.grove'),'::before').backgroundImage.includes('grove-')")
                driver.get(base + "/floating.html")
                wait.until(lambda d: js("return received.some(m=>m.type==='ready')"))
                for display, width, height in (("minimal", 190, 60), ("compact", 284, 92), ("expanded", 330, 192)):
                    driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", dict(
                        width=width, height=height, deviceScaleFactor=1, mobile=False))
                    js("""bus.postMessage({type:'snapshot', display:arguments[0], view:{
                        locale:arguments[1],theme:'light',palette:'classic',revision:'test',status:'running',
                        mode:'pomodoro',phase:'focus',time:'21:30',timed:true,progress:.14,ms:1290000,ends:null,
                        task:'Prepare notes',round:0,rounds:4,worked:3,rest:5,minutes:25
                    }})""", display, "ar-EG" if display == "expanded" else "en")
                    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, f".fl[data-display={display}]"))
                    assert js("return document.querySelector('.fl .big').innerText") == "21:30"
                    assert js("""const n=document.querySelector('.fl');
                        return n.scrollWidth<=innerWidth+1 && n.scrollHeight<=innerHeight+1"""), (folder, display, "overflow")
                    if display == "compact":
                        driver.find_element(By.CSS_SELECTOR, ".fl .rd").click()
                        wait.until(lambda d: js("return received.some(m=>m.type==='command' && m.value==='pause')"))
                    if display == "expanded":
                        assert js("return document.dir") == "rtl"
                if folder.startswith("electron"):
                    # Verify Pin toggle, Options button, context menu, and fluid resize
                    pin_btn = driver.find_element(By.CSS_SELECTOR, ".fl-act[aria-pressed]")
                    assert pin_btn.get_attribute("aria-pressed") == "true"
                    pin_btn.click()
                    wait.until(lambda d: d.find_element(By.CSS_SELECTOR, ".fl-act[aria-pressed]").get_attribute("aria-pressed") == "false")
                    pin_btn.click()
                    wait.until(lambda d: d.find_element(By.CSS_SELECTOR, ".fl-act[aria-pressed]").get_attribute("aria-pressed") == "true")
                    js("window.popupItems = null;")
                    driver.find_element(By.CSS_SELECTOR, ".fl-act[aria-haspopup=menu]").click()
                    wait.until(lambda d: js("return Array.isArray(window.popupItems) && window.popupItems.some(i=>i.id==='pin')"))
                    js("window.popupItems = null;")
                    js("""document.querySelector('.fl').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))""")
                    wait.until(lambda d: js("return Array.isArray(window.popupItems) && window.popupItems.length>0"))
                    assert js("return window.popupItems.some(i=>i.id==='minimal')")
                    assert js("return window.popupItems.some(i=>i.id==='pin' && i.checked===true)")
                    assert js("return window.popupItems.some(i=>i.id==='open')")
                    for w, h, disp in ((240, 76, "compact"), (420, 250, "expanded")):
                        driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", dict(
                            width=w, height=h, deviceScaleFactor=1, mobile=False))
                        js("""bus.postMessage({type:'snapshot', display:arguments[0], view:{
                            locale:'en',theme:'light',palette:'classic',revision:'test',status:'running',
                            mode:'pomodoro',phase:'focus',time:'21:30',timed:true,progress:.14,ms:1290000,ends:null,
                            task:'Prepare notes',round:0,rounds:4,worked:3,rest:5,minutes:25
                        }})""", disp)
                        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, f".fl[data-display={disp}]"))
                        assert js("const n=document.querySelector('.fl'); return n.scrollWidth<=innerWidth+1 && n.scrollHeight<=innerHeight+1"), (w, h, disp)
                    driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", dict(
                        width=330, height=192, deviceScaleFactor=1, mobile=False))
                driver.find_element(By.CSS_SELECTOR, ".fl .shut").click()
                wait.until(lambda d: js("return received.some(m=>m.type==='close') || (window.closedCount||0)>0"))
                print("PASS ", folder, "sign-in, three floating displays, RTL, pause, popup and close", flush=True)

                if folder.startswith("electron"):
                    driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", dict(
                        width=312, height=640, deviceScaleFactor=1, mobile=False))
                    for style in ("day", "calm", "scenery", "dial", "mini"):
                        locale = "ar-EG" if style == "scenery" else "en"
                        theme = "dark" if style == "dial" else "light"
                        driver.get(base + f"/panel.html?style={style}")
                        wait.until(lambda d: js("return received.some(m=>m.type==='ready')"))
                        js("""
                          window.received.length = 0;
                          const view = {
                            locale: arguments[0], theme: arguments[1], palette: 'classic', revision: 'rev1',
                            status: 'running', mode: 'pomodoro', phase: 'focus', time: '21:30',
                            timed: true, progress: .14, ms: 1290000, at: Date.now(), ends: null,
                            task: 'Write project intro', round: 0, rounds: 4, worked: 3, rest: 5, minutes: 25
                          };
                          const today = {
                            type: 'today', scene: 'morning', selected: 't1', shortcut: 'Control+Alt+P',
                            tasks: [{id: 't1', title: 'Write project intro'}],
                            day: {
                              date: '2026-12-31', done: 0, total: 1, more: 0,
                              tasks: [{id: 't1', title: 'Write project intro', done: false, detail: '25 min'}],
                              habits: [{id: 'h1', title: 'Read 10 pages', done: false, icon: 1, linked: false}],
                              next: null
                            },
                            record: {tasks: [], categories: [], weekLocale: arguments[0]}
                          };
                          bus.postMessage({type: 'snapshot', display: 'compact', view});
                          bus.postMessage(today);
                        """, locale, theme)
                        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, f".pn[data-style={style}]"))
                        assert js("return document.querySelector('.pn').scrollWidth <= 313"), (style, "overflow")
                        if style == "scenery":
                            assert js("return getComputedStyle(document.querySelector('.pn .painting'),'::before').backgroundImage.includes('mb-morning.jpg')")
                        if style == "day":
                            driver.find_element(By.CSS_SELECTOR, ".day-check").click()
                            wait.until(lambda d: js("return received.some(m=>m.type==='check' && m.kind==='task' && m.done===true)"))
                            driver.find_element(By.CSS_SELECTOR, ".day-habits button").click()
                            wait.until(lambda d: js("return received.some(m=>m.type==='check' && m.kind==='habit' && m.done===true)"))
                            inp = driver.find_element(By.CSS_SELECTOR, ".qa input")
                            inp.send_keys("Check tray panel\n")
                            wait.until(lambda d: js("return received.some(m=>m.type==='add' && m.text.includes('Check tray panel'))"))
                            driver.find_element(By.CSS_SELECTOR, ".panel-float").click()
                            wait.until(lambda d: js("return (window.floatedCount||0) > 0"))
                    print("PASS ", folder, "tray panel all 5 styles, scenery art, RTL, dark, checks, quick-add and pop-out", flush=True)
                driver.execute_cdp_cmd("Emulation.clearDeviceMetricsOverride", {})
            finally:
                server.shutdown()


if __name__ == "__main__":
    run(check, 0)
