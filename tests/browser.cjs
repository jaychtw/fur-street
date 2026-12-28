// npm install --no-save playwright-core@1.56.1
// CHROME_PATH=/path/to/chrome node tests/browser.cjs [path/to/game.html]
const { chromium } = require('playwright-core');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const url = pathToFileURL(resolve(process.argv[2] || 'index.html')).href;

async function checkDisclaimer(page, zh, container='#sheet[open]') {
  const notice=page.locator(container+' .disclaimer');
  await notice.waitFor({state:'visible'});
  assert.equal(await notice.innerText(),zh
    ? '《毛爾街》為純娛樂性質的虛構交易遊戲。遊戲內的價格、K線走勢與市場變化皆經過大幅簡化以配合遊戲體驗，不代表真實金融市場，亦不構成任何投資或理財建議。'
    : 'Fur Street is a fictional trading game created for entertainment purposes only. All prices, K-line charts, and market patterns are dramatically simplified for gameplay and do not represent real-world markets. Nothing in this game constitutes financial or investment advice.');
  assert.ok(await notice.evaluate(el=>
    el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1
  ),'The full notice should wrap without clipping');
  if(container==='#opening') {
    const id=await notice.getAttribute('id');
    const description=await page.locator('#opening [data-do=start]').getAttribute('aria-describedby');
    assert.ok(id && description?.split(/\s+/).includes(id),'The start button must reference the notice');
  }
}

async function checkLocale(page, zh, colors=zh?'tw':'us') {
  assert.equal(await page.locator('html').getAttribute('lang'),zh?'zh-TW':'en');
  assert.match(await page.title(),zh?/毛爾街/:/Fur Street/);
  assert.equal(await page.locator('#stage [data-do="language"]').textContent(),zh?'EN':'繁');
  assert.equal(await page.locator('body').getAttribute('data-colors'),colors);
  if(await page.locator('#lobby').count()) {
    await checkDisclaimer(page,zh,'#opening');
    const heading=await page.locator('.mast h1').textContent();
    assert.match(heading.replace(/\s/g,''),zh?/毛爾街/:/FurStreet/);
    if(zh) assert.deepEqual(await page.locator('#vendors .vname').allTextContents(),
      ['葛大','土仔','邦尼','猴哥','象爺']);
    return;
  }
  if(zh) assert.deepEqual(await page.locator('.ticket button strong').allTextContents(),
    ['進場 1','加碼 5','歐印','減碼 1','倒貨 5','清倉']);
  const green='rgb(16, 185, 129)', red='rgb(244, 63, 94)';
  const movement=await page.locator('body').evaluate(body=>{
    const css=getComputedStyle(body);
    return ['--up','--down'].map(prop=>css.getPropertyValue(prop).trim());
  });
  assert.deepEqual(movement,colors==='tw'?['#f43f5e','#10b981']:['#10b981','#f43f5e']);
  const up = await page.locator('#convention [data-move=up]').evaluate(el=>getComputedStyle(el).color);
  assert.equal(up,colors==='tw'?red:green);
  if(zh) {
    assert.equal(await page.locator('#convention').innerText(),colors==='tw'?'台股 (紅漲)':'美股 (綠漲)');
    assert.deepEqual(await page.locator('.controls [data-do=chart]').allTextContents(),['走勢圖','K線']);
    assert.ok((await page.innerText('#base')).includes('平盤價'));
  }
}

async function exercise(browser, width, height, locale, sandbox) {
  const zh=locale==='zh-TW', manual=zh?'us':'tw';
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
    await checkLocale(page,zh);
    await layout('lobby');
    await act('sound');
    await act('scores');await page.keyboard.press('Escape');
    await act('guide');await checkDisclaimer(page,zh);await page.keyboard.press('Escape');
    if(width<781)await page.locator('.minipick [data-v="3"]').click();
    else await act('choose',3);
    if(sandbox)await act('shift','sandbox');
    if(width===820)await act('shift','full');
    await act('start');
    await page.locator('[data-kind="pre"][open]').waitFor();
    await step(3.2);
    await layout('floor');
    await checkLocale(page,zh);
    await act('guide');await checkDisclaimer(page,zh);await act('close');
    if(width>=1024) {
      // Until the player chooses a convention, prices follow the active language.
      await act('language');await checkLocale(page,!zh);
      await act('language');await checkLocale(page,zh);
    }
    assert.equal(await page.locator('#qty3').innerText(),'2');
    await act('select',1);
    await act('buy',5);
    assert.equal(await page.locator('#qty1').innerText(),'5');
    await act('sell','all');
    assert.equal(await page.locator('#qty1').innerText(),'0');
    await act('range',30);await act('chart','kline');await act('colors');
    await checkLocale(page,zh,manual);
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
      await act('options');await checkDisclaimer(page,zh);
      await page.locator('#sheet [data-do=language]').click();
      await checkDisclaimer(page,!zh);
      await layout('settings');await act('close');await layout('locale switch');
      await checkLocale(page,!zh,manual);
      // Switch back to the language whose default conflicts with the explicit override.
      await act('options');await page.locator('#sheet [data-do=language]').click();
      assert.equal(await page.locator('#sheet [data-do=setColors][aria-pressed=true]').getAttribute('data-v'),manual);
      await act('close');await checkLocale(page,zh,manual);
      await act('pause');await act('quit');await act('home');
      await page.reload();await checkLocale(page,zh,manual);
      if(width===1280) {
        // Legacy profiles stored an explicit color with no override flag.
        await page.evaluate(()=>{
          localStorage.clear();
          localStorage.setItem('furstreet.1.colors',JSON.stringify('us'));
        });
        await page.reload();await checkLocale(page,true,'us');
        // Explicitly selecting the current default in Settings also locks it in.
        await page.evaluate(()=>localStorage.clear());
        await page.reload();await checkLocale(page,true);
        await act('options');await act('setColors','tw');await act('close');
        await act('language');await checkLocale(page,false,'tw');
        await page.reload();await checkLocale(page,false,'tw');
      }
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
