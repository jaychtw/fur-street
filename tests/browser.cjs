// npm install --no-save playwright-core@1.56.1
// CHROME_PATH=/path/to/chrome node tests/browser.cjs [path/to/game.html]
const { chromium } = require('playwright-core');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const url = pathToFileURL(resolve(process.argv[2] || 'index.html')).href;

async function exercise(browser, width, height, locale, sandbox) {
  const page = await browser.newPage({ viewport:{width,height},locale,hasTouch:width<800 });
  await page.context().setOffline(true);
  page.setDefaultTimeout(6000);
  const errors=[],issues=[];
  page.on('pageerror', err=>errors.push(String(err)));
  page.on('requestfailed', req=>errors.push(req.url().slice(0,60)+' failed'));
  // Step the game's frame clock independently of input and browser rendering.
  await page.addInitScript(()=>{
    let frame,clock=0;
    Object.defineProperty(performance,"now",{value:()=>clock});
    const raf=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>{
      if(fn.name==='frame') {frame=fn;return 1;}
      return raf(fn);
    };
    window.marketTime=seconds=>{
      while(seconds>0) {
        const d=Math.min(seconds,1);
        clock+=d*1000; frame(clock);
        seconds-=d;
      }
    };
  });
  const act=(key,v)=>page.locator('[data-do="'+key+'"]'+(v===undefined?'':'[data-v="'+v+'"]')).filter({visible:true}).first().click();
  const step=s=>page.evaluate(x=>window.marketTime(x),s);
  const layout=async(label)=>{
    const info=await page.evaluate(async()=>{
      await document.fonts.ready;
      const over=[...document.querySelectorAll('.vendor,.symbol,.desk button,.controls,.clock,.holding,.sheetin,.holdings,.topbar,.shifts,.toptools,.instrument,.basis,.trader,.lab,.compact,.scorelist,.receipt,.seg')].filter(e=>e.clientWidth>0&&e.scrollWidth-e.clientWidth>3).map(e=>[e.className,e.scrollWidth,e.clientWidth]);
      return {over,overflow:document.documentElement.scrollWidth-innerWidth,height:document.body.scrollHeight,
        faces:document.querySelectorAll('.face').length,fonts:[...document.fonts].map(f=>[f.family,f.status]),
        tradeBottom:Math.round(document.querySelector('.ticket')?.getBoundingClientRect().bottom||0)};
    });
    console.log(width,locale,label,JSON.stringify(info));
    if(info.overflow>1) issues.push(info.overflow);
    if(info.over.length) issues.push(info.over);
    assert.equal(info.fonts.filter(f=>f[1]==='loaded').length,2);
    assert.deepEqual(errors,[]);
  };
  try {
    await page.goto(url);
    if(process.argv[2]){
      const requests=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/^(file|https?):/.test(r.name)).length);
      assert.equal(requests,0,'The standalone edition must load its own resources');
    }
    await page.evaluate(async()=>{
      const arts=['#scenery','.face'].map(sel=>getComputedStyle(document.querySelector(sel),sel==='.face'?'::before':null).backgroundImage);
      for(const art of arts){
        const img=new Image();
        img.src=art.slice(5,-2);
        await img.decode();
        if(img.naturalWidth<1000) throw Error('Missing market artwork');
      }
    });
    await page.locator('#lobby').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'),locale==='zh-TW'?'zh-TW':'en');
    await layout('lobby');
    await act('sound');
    await act('scores');await page.keyboard.press('Escape');
    await act('guide');await page.keyboard.press('Escape');
    if(width<781)await page.locator('.minipick [data-v="3"]').click();
    else await act('choose',3);
    if(sandbox)await act('shift','sandbox');
    if(width===820)await act('shift','full');
    await act('start');
    await page.locator('[data-kind="pre"][open]').waitFor();
    await step(3.2);
    await layout('floor');
    assert.equal(await page.locator('#qty3').innerText(),'2');
    await act('select',1);
    await act('buy',5);
    assert.equal(await page.locator('#qty1').innerText(),'5');
    await act('sell','all');
    assert.equal(await page.locator('#qty1').innerText(),'0');
    await act('range',30);await act('chart','kline');await act('colors');
    await step(15);
    assert.ok(await page.locator('#wire').isEnabled());
    await act('news');
    if(width===390)await act('chart','line');
    await page.locator('#plot').focus();await page.keyboard.press('ArrowLeft');
    assert.ok((await page.locator('#plot').getAttribute('aria-valuetext')).length>8);
    await act('pause');const when=await page.innerText('#time');await step(5);
    assert.equal(await page.innerText('#time'),when);
    await act('close');
    if(sandbox) {
      await act('speed',4);await act('event','craving');await step(1);
      assert.ok((await page.innerText('#newsTime')).includes('8s'));
      await step(2);
      assert.ok(!(await page.locator('#wire').evaluate(el=>el.classList.contains('craving'))));
      await act('event','surplus');await step(1);
      await page.locator('#vol').fill('1.5');
      assert.equal(await page.innerText('#volval'),'1.50×');
      const glow=()=>page.locator('#edge').evaluate(el=>Number(el.style.opacity));
      assert.ok(await glow()>0,'A harvest lights the edge of the screen');
      await act('reset');await act('start');
      assert.equal(await glow(),0,'Reset clears the last event at the opening bell');
      await step(3.2);
      assert.equal(await glow(),0,'No stale glow on the new trading floor');
      await act('options');await page.locator('#sheet [data-do=language]').click();
      await act('close');await layout('locale switch');
      await act('pause');await act('quit');await act('home');
    } else {
      await act('select',3);await act('sell','all');
      await step(width===820?295:177); await page.locator('[data-kind="result"][open]').waitFor();
      await layout('settlement');
      assert.ok(await page.locator('#upgrade').isEnabled());
      await page.locator('#upgrade').check();await act('next');await step(3.2);
      assert.match(await page.innerText('.clock'),/2/);
      assert.match(await page.innerText('.trader'),/Lv. 2/);
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(issues,[]);
  } catch(e) {
    console.error(errors); throw e;
  } finally { await page.close(); }
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome'});
  try {
    const failures=[];
    for(const args of [[1440,900,'en-US',false],[1280,720,'zh-TW',true],[1024,768,'en-US',true],
      [820,1180,'en-US',false],[390,844,'en-US',true],[360,800,'zh-TW',false],[320,680,'en-US',true]]) {
      try { await exercise(browser,...args); } catch(e) {console.error(args,e);failures.push(args); }
    }
    assert.deepEqual(failures,[]);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
