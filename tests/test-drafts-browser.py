"""Offline reload and two-tab regression. Requires Playwright and Chromium."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
KEY = 'browser-kitty:text-inspector:v1'


def check_drafts(browser, file):
    context = browser.new_context(viewport={'width': 320, 'height': 568}, offline=True)
    errors, requests = [], []
    context.on('request', lambda r: requests.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    context.on('page', lambda page: page.on('pageerror', lambda e: errors.append(str(e))))
    context.on('dialog', lambda dialog: dialog.accept())
    # Simulate a quota error on the shared draft only, including after a reload.
    context.add_init_script("""
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (this === localStorage && key === 'browser-kitty:text-inspector:v1' && sessionStorage.failDraft)
            throw new DOMException('Storage full', 'QuotaExceededError');
          return write.call(this, key, value);
        };
    """)
    url = (ROOT / file).as_uri()
    a = context.new_page()
    a.goto(url)
    a.locator('#textInput').fill('reload-now-保存')
    a.reload()
    assert a.locator('#textInput').input_value() == 'reload-now-保存'

    a.evaluate("sessionStorage.failDraft = 'yes'")
    unsaved = 'unsaved-new-text\n原稿\u200b  '
    a.locator('#textInput').fill(unsaved)
    a.locator('#draftWarning').wait_for()
    a.reload()
    a.locator('#draftWarning').wait_for()
    assert a.locator('#textInput').input_value() == unsaved
    assert a.evaluate('key => localStorage.getItem(key)', KEY) == 'reload-now-保存'
    with a.expect_download() as result:
        a.locator('#downloadDraft').click()
    assert result.value.path().read_bytes() == unsaved.encode()
    a.locator('#retryDraft').click()
    assert a.evaluate('document.activeElement.id') == 'retryDraft'
    a.evaluate("sessionStorage.removeItem('failDraft')")
    a.locator('#retryDraft').click()
    assert a.locator('#draftWarning').is_hidden()
    assert a.evaluate('document.activeElement.id') == 'textInput'

    b = context.new_page()
    b.goto(url)
    assert b.locator('#textInput').input_value() == unsaved
    a.locator('#textInput').fill('tab-A-newer')
    a.wait_for_function("key => localStorage.getItem(key) === 'tab-A-newer'", arg=KEY)
    b.locator('#textInput').fill('tab-B-unsaved')
    b.locator('#loadDraft').wait_for()
    b.reload()
    b.locator('#loadDraft').wait_for()
    assert b.locator('#textInput').input_value() == 'tab-B-unsaved'
    a.reload()
    assert a.locator('#textInput').input_value() == 'tab-A-newer'
    b.locator('#loadDraft').click()
    b.keyboard.press('Escape')
    assert b.locator('#textInput').input_value() == 'tab-B-unsaved'
    b.locator('#loadDraft').click()
    b.locator('#confirmAccept').click()
    assert b.locator('#textInput').input_value() == 'tab-A-newer'
    assert b.locator('#draftWarning').is_hidden()
    context.close()
    assert not errors, errors
    assert not requests, requests
    print(f'PASS {file}: reload, failed save, download, retry and competing tabs', flush=True)


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        for file in ['dist/index.html', 'dist/index.self-extract.html']:
            check_drafts(browser, file)
        browser.close()
