// Focused layout regression. No real user data, face images, camera, PiP or notification access.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const cfg={"slug": "text-inspector", "bp": 620, "footer": "body > footer", "badge": "[data-i18n=\"localBadge\"]", "nav": "#mobileBottomShell", "open": "#helpButton", "lang": "#languageButton", "head": ".dialog-head", "end": "[data-bk-about]"};
async function checkPhoneEditor(page, language, label) {
  const inspect = () => page.evaluate(() => {
    const bar = document.querySelector('#mobileBottomShell').getBoundingClientRect();
    const toast = document.querySelector('#toast.show')?.getBoundingClientRect();
    const issues = [];
    for (const node of document.querySelectorAll('#textInput, .toolbar button, .stat-card, #mobileBottomShell')) {
      const r = node.getBoundingClientRect();
      const name = node.id || node.className;
      if (toast && r.bottom > toast.top && r.top < toast.bottom) issues.push(name + ' under notification');
      if (!node.matches('#textInput, .toolbar button')) continue;
      if (r.bottom > bar.top || r.top < 0 || r.left < 0 || r.right > innerWidth) issues.push(name + ' out of view');
      if (node.matches('button')) {
        const range = document.createRange();
        range.selectNodeContents(node.querySelector('span') || node);
        if (r.height < 40 || range.getBoundingClientRect().height > parseFloat(getComputedStyle(node).lineHeight) + 1 ||
            node.scrollWidth > node.clientWidth) issues.push(name + ' wrapping or too small');
      }
    }
    return issues;
  });
  assert.deepEqual(await inspect(), [], label + ': initial editor');
  await page.locator('#sampleButton').click();
  await page.locator('#confirmAccept').click();
  await page.locator('#toast.show').waitFor();
  assert.deepEqual(await inspect(), [], label + ': sample notification');
  await page.locator('#languageButton').click();
  assert.equal(await page.locator('#toastMessage').textContent(), language === 'ja' ? 'Sample loaded' : 'サンプルを読み込みました');
  await page.locator('#languageButton').click();
  await page.locator('#toastClose').click();
  await page.locator('#sampleButton').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'undoButton', label + ': enabled Undo');
  await page.locator('#mobileUndoButton').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('#toast')), false, label + ': hidden toast skipped');
  await page.locator('#analysisSection').evaluate(node => node.scrollIntoView({ block: 'end' }));
  const endVisible = await page.evaluate(() => {
    const bottom = document.querySelector('#analysisSection').getBoundingClientRect().bottom;
    const bar = document.querySelector('#mobileBottomShell').getBoundingClientRect();
    return bottom <= bar.top + 1 && bottom > 0 && Math.abs(bar.bottom - innerHeight) <= 1;
  });
  assert.ok(endVisible, label + ': analysis end above bar');
  await page.locator('[data-mobile-target="inputSection"]').click();
  assert.deepEqual(await inspect(), [], label + ': return to editor');
}

async function main(){const evidence=path.resolve('test-results/mobile-footer');fs.mkdirSync(evidence,{recursive:true});const browser=await chromium.launch();
try{const cases=[];for(const language of ['ja','en'])for(const [width,height]of [[1360,900],[cfg.bp+1,568],[cfg.bp,568],[320,568],[320,640],[360,640],[360,740],[390,667],[390,844],[393,252]])cases.push({file:'dist/index.html',language,width,height});cases.push({file:cfg.slug+'.html',language:'en',width:360,height:640});if(cfg.slug!=='popup-face-check-in')cases.push({file:'dist/index.self-extract.html',language:'ja',width:360,height:640});
for(const {file,language,width,height}of cases){const context=await browser.newContext({viewport:{width,height},locale:language,reducedMotion:'reduce'}),page=await context.newPage(),errors=[],requests=[],label=`${file} ${language} ${width}x${height}`;
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
try{await page.goto(pathToFileURL(path.resolve(file)).href);await page.locator(cfg.open).waitFor();
if(cfg.slug==='popup-face-check-in'){await page.locator('#sessionDialog').waitFor();await page.locator('#privacyAck').check();await page.locator('#sessionStartBtn').click();await page.locator('#sessionDialog').waitFor({state:'hidden'});await page.locator('#runtime.ready').waitFor({timeout:60000});}
if(await page.locator('html').getAttribute('lang')!==language)await page.locator(cfg.lang).click();
 const expectedVersion = require('../app.config.json').version;
  assert.equal(await page.locator('header #versionBadge, header .version-badge, .app-header .version').count(), 0);
  const appFooter = page.locator('[data-bk-footer]');
  assert.ok((await appFooter.textContent()).includes('v' + expectedVersion));
  assert.equal(await page.locator('[data-bk-about] [data-bk-info]').getAttribute('data-version'), expectedVersion);
assert.equal((await page.locator(cfg.badge).textContent()).trim(),language==='en'?'Fully local processing':'完全ローカル処理',label+': canonical badge');
if(await page.locator(cfg.badge).isVisible()){const r=await page.locator(cfg.badge).boundingBox();assert.ok(r&&r.x>=0&&r.x+r.width<=width,label+': visible badge fits');}
assert.equal(await page.locator(cfg.footer).isVisible(),page.viewportSize().width > 820,label+': informational footer');assert.equal(await page.locator(cfg.nav).isVisible(),width<=cfg.bp,label+': functional controls');if(width<=cfg.bp){const r=await page.locator(cfg.nav).boundingBox();assert.ok(r&&r.x>=0&&r.x+r.width<=width&&r.y>=0&&r.y+r.height<=height,label+': functional bar fits viewport');}
if(cfg.slug==='text-inspector'){await page.locator('#textInput').fill('Synthetic local text.');assert.equal(await page.locator('#textInput').inputValue(),'Synthetic local text.');}
if(cfg.slug==='pomodoro-timer'&&width<=cfg.bp){await page.locator('#mobileToggleButton').click();await page.locator('#mobileToggleButton').click();assert.match(await page.locator('#timerTime').textContent(),/\d+:\d+/);}
assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+': page width');
if(file==='dist/index.html'&&[320,360,390,1360].includes(width))await page.screenshot({path:path.join(evidence,`main-${language}-${width}x${height}.png`)});
if(width<=cfg.bp && height>=568)await checkPhoneEditor(page, language, label);
await page.locator(cfg.open).click();const body=page.locator('#helpDialog .dialog-body');await body.evaluate(e=>{e.scrollTop=e.scrollHeight});
if(cfg.slug==='pomodoro-timer'){assert.ok(await body.evaluate(e=>e.lastElementChild.contains(document.querySelector('#footerBuild'))));assert.match(await page.locator('#footerBuild').textContent(),/Build .*\d{4}/);assert.match(await page.locator('#footerDeps').textContent(),/Dependencies 0/);}
const about=page.locator('[data-bk-about]');
assert.equal(await about.count(),1);
assert.ok(await body.evaluate(e=>e.lastElementChild.matches('[data-bk-about]')));
assert.match(await about.locator('[data-bk-info]').getAttribute('data-built'),/^\d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
const lastItem=about.locator(':scope > summary [data-bk-'+language+']');
await lastItem.scrollIntoViewIfNeeded();
const bounds=await lastItem.evaluate(e=>{const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let t,last;while(t=walker.nextNode())if(t.textContent.trim())last=t;const r=document.createRange();r.setStart(last,last.textContent.length-1);r.setEnd(last,last.textContent.length);const b=r.getBoundingClientRect();let top=0,bottom=innerHeight;for(let p=e.parentElement;p;p=p.parentElement)if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowY)){const x=p.getBoundingClientRect();top=Math.max(top,x.top);bottom=Math.min(bottom,x.bottom)}return{top:b.top,bottom:b.bottom,clipTop:top,clipBottom:bottom}});
assert.ok(bounds.top>=bounds.clipTop-1&&bounds.bottom<=bounds.clipBottom+1,label+': Help end '+JSON.stringify(bounds));assert.ok(await body.evaluate(e=>e.scrollWidth<=e.clientWidth+1),label+': Help width');const header=await page.locator('#helpDialog '+cfg.head).boundingBox();assert.ok(header&&header.y>=0&&header.y+header.height<=height,label+': Help header');
if(file==='dist/index.html'&&[1360,320].includes(width))await page.screenshot({path:path.join(evidence,`${language}-${width}.png`)});
const box=await page.locator('#helpDialog').boundingBox(),point=[[1,1],[width-1,1],[1,height-1],[width-1,height-1]].find(([x,y])=>x<box.x||x>box.x+box.width||y<box.y||y>box.y+box.height);assert.ok(point,label+': genuine backdrop');
const scrollPosition = () => page.evaluate(() => [scrollY, document.querySelector('main').scrollTop]);
const beforeWheel = await scrollPosition();
await page.mouse.move(...point);
await page.mouse.wheel(0,400);
await page.waitForTimeout(100);
assert.deepEqual(await scrollPosition(), beforeWheel, label + ': background locked');
await page.keyboard.press('Escape');assert.equal(await page.locator('#helpDialog').isVisible(),false);await page.locator(cfg.lang).click();await page.locator(cfg.lang).click();await page.locator(cfg.open).click();if(cfg.slug==='pomodoro-timer'){for(const id of ['footerBuild','footerDeps'])assert.equal(await page.locator('#'+id).count(),1);assert.match(await page.locator('#footerBuild').textContent(),/Build .*\d{4}/);assert.equal((await page.locator('#footerDeps').textContent()).trim(),'Dependencies 0');}assert.equal(await about.count(),1);
assert.equal(await about.locator('[data-bk-info]').getAttribute('data-version'),expectedVersion);
assert.match(await about.locator('[data-bk-info]').getAttribute('data-built'),/^\d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
await page.locator('#helpClose').click();assert.equal(await page.locator('#helpDialog').isVisible(),false);
assert.deepEqual(errors,[],label+': console errors');assert.deepEqual(requests,[],label+': network');console.log('PASS '+label);
}catch(e){await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});throw new Error(label+': '+e.message,{cause:e})}finally{await context.close()}}
}finally{await browser.close()}}
main().catch(e=>{console.error(e);process.exitCode=1});
