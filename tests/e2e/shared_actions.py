"""Exercise the portable menus, editors and timer using the local preview only."""
import os
from pathlib import Path
from time import sleep

from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait

from browser import run


def check(driver, port):
    url = f"http://127.0.0.1:{port}/preview"
    wait = WebDriverWait(driver, 10)
    js = driver.execute_script

    def visible(selector):
        return wait.until(lambda d: next((e for e in d.find_elements(By.CSS_SELECTOR, selector)
                                          if e.is_displayed()), None), selector)

    def button(text):
        return wait.until(lambda d: next((e for e in d.find_elements(By.TAG_NAME, "button")
                                          if e.is_displayed() and e.text.strip() == text), None), text)

    def stored(predicate):
        wait.until(lambda d: js("const data=JSON.parse(localStorage['olivepace:preview:v1']); return " + predicate), predicate)

    def goto(page, selector):
        js("location.hash=arguments[0]", page)
        return visible(selector)

    def click_save():
        visible(".sheet [data-sheet-submit]").click()
        wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, ".sheet[open]"), "save sheet")

    def size(width):
        driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", dict(
            width=width, height=760, deviceScaleFactor=1, mobile=False))

    def picture(page):
        if os.getenv("OLIVE_UI_DIAG"):
            driver.save_screenshot(str(Path(os.environ["TEMP"]) / f"olive-ui-diag-{page}.png"))

    size(1180)
    driver.get(url + "#today")
    visible(".stage .btn.p").click()
    stored("data.clock?.since != null")
    visible(".stage .btn.p").click()
    stored("data.clock?.since === null")
    goto("focus", ".focus")
    visible("[aria-controls=picker]").click()
    visible(".tileBtn[data-id=morning]").click()
    visible(".painting[data-scene=morning]")
    sleep(.8)
    assert js("return !!document.querySelector('.painting[data-scene=morning]').style.backgroundImage")
    for name in ("dawn", "morning", "sunset", "evening", "rain", "winter", "nile", "lavender", "cove", "desert"):
        assert driver.execute_async_script("""
            const key=arguments[0], done=arguments[1];
            const paths=[key+'-small.webp', (['morning','evening'].includes(key)?'grove-':'') + key+'.webp'];
            Promise.all(paths.map(path=>{const image=new Image();image.src=path;return image.decode()})).then(()=>done(true),()=>done(false));
        """, name), name
    if js("return !!window.documentPictureInPicture"):
        visible("button[aria-label='Floating timer']").click()
        wait.until(lambda d: js("return !!documentPictureInPicture.window?.document.querySelector('.fl .rd')"), "picture-in-picture")
        assert js("""const w=documentPictureInPicture.window, n=w.document.querySelector('.fl');
            return w.getComputedStyle(n).display==='flex' && n.offsetWidth>0 && n.offsetHeight>0""")
        js("documentPictureInPicture.window.document.querySelector('.fl .rd').click()")
        stored("data.clock?.since != null")
        js("documentPictureInPicture.window.document.querySelector('.fl .rd').click()")
        stored("data.clock?.since === null")
        js("documentPictureInPicture.window.document.querySelector('.shut').click()")
        wait.until(lambda d: js("return !documentPictureInPicture.window"))
        print("PASS  Document Picture-in-Picture styling, resume, pause and close", flush=True)
    else:
        print("SKIP  Browser has no Document Picture-in-Picture", flush=True)
    js("Object.defineProperty(window,'documentPictureInPicture',{configurable:true,value:undefined})")
    visible("[aria-label='Floating timer']").click()
    visible(".float-panel .fl .rd").click()
    stored("data.clock?.since != null")
    visible(".float-panel .fl .rd").click()
    stored("data.clock?.since === null")
    visible("button[aria-label='Floating timer']").click()
    wait.until(lambda d: js("return document.activeElement.matches('.float-panel .time-menu')"), "refocus timer")
    driver.switch_to.active_element.send_keys(Keys.ENTER)
    visible(".portable-menu")
    driver.switch_to.active_element.send_keys(Keys.END, Keys.ARROW_UP, Keys.ENTER)
    visible(".fl[data-display=expanded]")
    visible(".fl .time-menu").click()
    button("Minimal").click()
    visible(".fl[data-display=minimal]")
    panel = visible(".float-panel")
    left = panel.rect["x"]
    panel.send_keys(Keys.ARROW_LEFT)
    assert panel.rect["x"] < left, "move by keyboard"
    visible(".float-panel .shut").click()
    wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, ".float-panel"))
    print("PASS  Shared timer, fallback controls and all 20 Focus assets", flush=True)
    size(390)
    goto("today", ".stage")
    visible(".bar .btn").click()
    visible(".adder input").send_keys("Draft checklist tomorrow 30m", Keys.ENTER)
    stored("data.tasks.some(t=>t.title.includes('Draft checklist'))")
    visible(".adder input").send_keys(Keys.ESCAPE)
    goto("plan", ".plan .todo")
    visible("button[aria-label^='Task options for Draft checklist']").click()
    button("Pin to Today").click()
    stored("data.tasks.some(t=>t.title.includes('Draft checklist') && t.pinnedOn && t.pinnedOn !== t.date)")
    goto("today", ".stage")
    wait.until(lambda d: js("return document.querySelector('.today').innerText.includes('Draft checklist')"))
    print("PASS  Quick add, portable menu and daily pin", flush=True)
    goto("habits", ".hg")
    sleep(.25)
    picture("habits")
    assert js("""const rows=[...document.querySelectorAll('.hg [role=row]')].map(n=>n.getBoundingClientRect());
        return rows.every((r,i)=>!i||r.top >= rows[i-1].bottom-1) && rows[1].height>=88"""), "Habit rows overlap"
    visible(".hg .nm .t").click()
    visible(".sheet")
    button("Custom").click()
    field = visible("input[aria-label='Every (days)']")
    field.send_keys(Keys.CONTROL,"a",Keys.NULL,"14")
    visible(".link-section .seg button:last-child").click()
    visible(".link-add button").click()
    visible("[role=listbox] [role=option]").click()
    driver.switch_to.active_element.send_keys(Keys.ESCAPE)
    picture("habit-edit")
    click_save()
    stored("data.habits.some(h=>h.period==='custom' && h.every===14 && h.categoryIds?.length)")
    visible(".hg .nm .t").click()
    button("Monthly").click()
    click_save()
    stored("data.habits.some(h=>h.period==='month' && !h.every && h.categoryIds?.length)")
    goto("goals", ".goal h2 button").click()
    visible(".link-section .seg button:last-child").click()
    visible(".link-add button").click()
    visible("[role=listbox] [role=option]").click()
    driver.switch_to.active_element.send_keys(Keys.ESCAPE)
    click_save()
    stored("data.goals.some(g=>g.categoryIds?.length)")
    driver.refresh()
    visible(".goal h2 button")
    stored("data.goals.some(g=>g.categoryIds?.length) && data.habits.some(h=>h.period==='month')")
    print("PASS  Monthly and custom habits, goal and habit links, reload", flush=True)
    size(320)
    issues = []

    def fits(selector):
        sleep(.28)
        outside = js("""return [...document.querySelectorAll(arguments[0])].filter(n=>{
            const r=n.getBoundingClientRect();
            return r.width>0 && (r.left< -1 || r.right>innerWidth+1 || r.top< -1 || r.bottom>innerHeight+1);
        }).map(n=>[n.classList[0]||n.tagName, Math.round(n.getBoundingClientRect().width)])""", selector)
        if outside:
            issues.append((selector, outside[:4]))

    goto("plan", ".bar [aria-label=More]").click()
    button("Select tasks").click()
    visible(".picking button").click()
    fits(".picking, .picking button")
    visible(".picking>button:last-child").click()
    visible(".bar [aria-label='Show calendar']").click()
    visible(".cal")
    fits(".cal, .cal>.row button")
    goto("focus", ".tools")
    fits(".tools, .tools button")
    for style, minutes in [("digital", 25), ("digital", 90), ("minimal", 90), ("bar", 25), ("circular", 90)]:
        js("""const key='olivepace:preview:v1', data=JSON.parse(localStorage[key]);
              data.clock=null; delete data.oneOff;
              Object.assign(data.profile, {style:arguments[0], duration:arguments[1], mode:'pomodoro'});
              localStorage[key]=JSON.stringify(data)""", style, minutes)
        driver.refresh()
        visible(f".face[data-style={style}]")
        fits(f".face[data-style={style}] :is(.big,.meter)")
    if issues:
        print("OVERFLOW", issues, flush=True)
    assert not issues, issues
    print("PASS  Phone task selection, calendar, active controls and four Focus styles", flush=True)


if __name__ == "__main__":
    run(check, 3000)
