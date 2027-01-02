"""Check the original Mac artwork and reference geometry in the local web preview."""
import json
import os
from pathlib import Path
from time import sleep

from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

from browser import run


def check(driver, port):
    directory = Path(__file__).resolve().parents[2] / "desktop" / "mac" / "dist"
    fixture = json.loads((directory / "fixture-en.json").read_text(encoding="utf-8"))
    # Match the Today, Focus and Habits samples in desktop/mac/design/states.ts.
    for task in fixture["tasks"]:
        if task["id"] in ("intro", "images", "notes"):
            task["queued"] = True
    next(row for row in fixture["history"] if row["id"] == "s-today")["habitIds"] = ["practice"]
    now = fixture["clock"]["since"] + 210000
    url = f"http://127.0.0.1:{port}/preview"
    wait = WebDriverWait(driver, 15)
    js = driver.execute_script
    driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", dict(
        width=1180, height=760, deviceScaleFactor=1, mobile=False))
    driver.execute_cdp_cmd("Emulation.setTimezoneOverride", {"timezoneId": "Africa/Cairo"})
    driver.get(url)
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".win .stage"))
    js("localStorage.setItem('olivepace:preview:v1', arguments[0])", json.dumps(fixture))
    driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {
        "source": f"if (location.pathname === '/preview') Date.now=()=>{now};"
    })
    driver.refresh()

    def rect(selector):
        return js("""const r = document.querySelector(arguments[0]).getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map(Math.round)""", selector)

    def picture(name):
        if os.getenv("OLIVE_UI_DIAG"):
            driver.save_screenshot(str(Path(os.environ["TEMP"]) / f"olive-ui-ref-{name}.png"))

    wait.until(lambda d: js("return document.querySelector('.stage .big')?.textContent==='21:30'"))
    assert rect(".rail") == [0, 0, 212, 760]
    assert rect(".stage")[:3] == [244, 72, 332]
    assert rect(".stage .dial")[2:] == [236, 236], rect(".stage .dial")
    assert js("return document.querySelectorAll('.today [data-row]').length>=4")
    picture("today")
    driver.find_element(By.CSS_SELECTOR, ".nav[aria-label=Focus]").click()
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".painting[data-scene=morning]"))
    sleep(.9)
    assert rect(".focus .side")[2] > 240
    assert rect(".center .dial")[2:] == [312, 312], rect(".center .dial")
    picture("focus")
    fixture["theme"] = "dark"
    js("localStorage.setItem('olivepace:preview:v1', arguments[0]);location.hash='habits'", json.dumps(fixture))
    driver.refresh()
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".hg"))
    assert js("return document.documentElement.dataset.theme==='dark'")
    assert len(driver.find_elements(By.CSS_SELECTOR, ".hg [role=rowheader]")) == 4
    picture("habits")
    print("PASS  Mac reference data, active dial geometry, grove and dark Habits", flush=True)

    # Exercise the breakpoints around the compact rail and a 2x reflow viewport.
    for locale, width, height, rail in (("en", 1440, 900, 212), ("ar-EG", 768, 768, 64),
                                        ("en", 640, 450, 640), ("ar-EG", 320, 680, 320)):
        fixture["language"] = locale
        fixture["tasks"][0].update(title="Long title " * 14, ar="اسم طويل " * 15)
        driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", dict(
            width=width, height=height, deviceScaleFactor=1, mobile=False))
        js("localStorage.setItem('olivepace:preview:v1', arguments[0]); location.hash='today'", json.dumps(fixture))
        driver.refresh()
        wait.until(lambda d: js("return document.querySelector('.stage .big')?.textContent==='21:30'"))
        assert rect(".rail")[2] == rail, (locale, width, rect(".rail"))
        assert js("return document.dir") == ("rtl" if locale == "ar-EG" else "ltr")
        for page in ("today", "focus", "plan", "habits"):
            js("location.hash=arguments[0]", page)
            wait.until(lambda d: js("return document.querySelector('.main')?.dataset.page===arguments[0]", page))
            sleep(.34)
            overflow = js("""return [...document.querySelectorAll('.rail,.main,.main .bar,.stage,.hg,.tools,.main .todo')]
                .filter(n=>n.clientWidth>0 && n.scrollWidth>n.clientWidth+3)
                .map(n=>[n.classList[0], n.scrollWidth - n.clientWidth])""")
            assert not overflow, (locale, width, page, overflow)
            if page == "focus":
                assert js("""return [...document.querySelectorAll('.tools button')].every(n=>{
                    n.scrollIntoView({block:"nearest"}); const r=n.getBoundingClientRect();
                    return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight
                })"""), (locale, width, "unreachable timer buttons")
    print("PASS  Active timer, long titles, RTL and reflow at 1440, 768, 640 and 320 px")


if __name__ == "__main__":
    run(check, 3000)
