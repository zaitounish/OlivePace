"""Target only the shared Mac screens with an isolated synthetic preview."""
import os
from pathlib import Path
from time import sleep

from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait

from browser import run


def check(driver, port):
    base = f"http://127.0.0.1:{port}"
    wait = WebDriverWait(driver, 35)
    js = driver.execute_script

    def visible(selector):
        return wait.until(lambda d: next((el for el in d.find_elements(By.CSS_SELECTOR, selector)
                                          if el.is_displayed()), None), selector)

    def size(width, height):
        driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", dict(
            width=width, height=height, deviceScaleFactor=1, mobile=False))

    def layout(page, width):
        sleep(.22)
        issues = js("""
          const nodes = document.querySelectorAll(
            'body,.win,.main,.bar,.body,.today,.stage,.form,.tabs,.plots,.plan,.todo,.center,.report,.entry main,.adder,.sheet,.fr,.ft,.scene-page .side,.goal,.tiles,.hero,.seg,.chips');
          return [...nodes].filter(n => n.clientWidth && n.scrollWidth>n.clientWidth+(n.matches(".today,.report") ? 10 : 3)).map(n=>[n.classList[0]||n.tagName,n.scrollWidth-n.clientWidth]).slice(0,6);
        """)
        if issues:
            print("OVERFLOW", width, page, issues, flush=True)
            failures.append((width, page))
        if os.getenv("OLIVE_UI_DIAG") and page in os.environ["OLIVE_UI_DIAG"].split(","):
            driver.save_screenshot(str(Path(os.environ["TEMP"]) / f"olive-ui-{width}-{page}.png"))

    failures = []
    size(1180, 760)
    driver.get(base + "/sign-in")
    visible(".entry input[type=email]")
    layout("signin", 1180)
    size(360, 760)
    layout("signin", 360)
    visible(".ways button").click()
    wait.until(lambda d: js("return document.dir") == "rtl")
    visible(".ways button").click()
    wait.until(lambda d: js("return document.dir") == "ltr")
    size(1180, 760)
    driver.get(base + "/preview#today")
    visible(".stage")
    assert js("return document.querySelector('.rail').offsetWidth") == 212
    assert js("return document.querySelector('.stage').offsetWidth") == 332
    print("PASS  Sign-in locale, Today rail and timer dimensions", flush=True)
    for locale, widths in [("en", (1180, 820, 390, 320)), ("ar-EG", (1180, 360))]:
        if locale == "ar-EG":
            js("""const k='olivepace:preview:v1', data=JSON.parse(localStorage[k]);
                data.language='ar-EG'; data.theme='dark'; localStorage[k]=JSON.stringify(data);""")
            driver.refresh()
            wait.until(lambda d: js("return document.dir==='rtl' && document.documentElement.dataset.theme==='dark'"))
        for width in widths:
            size(width, 760)
            for page in ("today", "focus", "plan", "habits", "goals", "insights", "garden", "settings"):
                js("location.hash=arguments[0]", page)
                wait.until(lambda d: js("return document.querySelector('.main #page-title') && document.querySelector('.main').dataset.page === arguments[0].slice(1)", "#" + page))
                sleep(.12)
                layout(page, width)
                if page == "settings":
                    for tab in ("focus", "appearance", "sounds", "shortcuts", "account"):
                        visible(f"[data-tab={tab}]").click()
                        layout("settings-" + tab, width)
                if page == "today" and width in (390, 1180):
                    visible(".main .bar button").click()
                    field = visible(".adder input")
                    layout("add", width)
                    field.send_keys(Keys.ESCAPE)
                    wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, ".adder"))
            print("Checked", locale, width, flush=True)
    assert not failures, failures
    print("PASS  Shared screens and settings fit without overflow")


if __name__ == "__main__":
    run(check, 3000)
