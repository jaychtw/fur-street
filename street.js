/* Fur Street · Presentation and clock. The market runs only on fixed ticks. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const stage = $('stage'), sheet = $('sheet'), defs = Market.defs;
const modes = ['quick','full','sandbox'];
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('furstreet.1.'+key)) ?? fallback; }
  catch { return fallback; }
}
function write(key, data) {
  try { localStorage.setItem('furstreet.1.'+key, JSON.stringify(data)); } catch {}
}
let zh = read('zh', /^zh/i.test(navigator.language));
let sound = read('sound',true), colors = read('colors','us'), mode = read('chart','line');
let reduce = read('reduce',matchMedia('(prefers-reduced-motion: reduce)').matches);
let chosen = 0, session = 'quick', phase = 'start', active = 0;
let market, chart, overlay = '', speed = 1, range = 120, orderInfo, lastEvent, lastLog;
let accumulator = 0, lastFrame = 0, countdown = 0, upgraded = false, record = false;
const txt = (en,tw) => zh ? tw : en;
const name = i => txt(defs[i].vendor,['葛利茲','土撥鼠','兔子','猴子','大象'][i]);
const good = i => txt(defs[i].item,['鮭魚','馬鈴薯','紅蘿蔔','香蕉','西瓜'][i]);
const shift = m => txt({quick:'Quick shift',full:'Full day',sandbox:'Sandbox'}[m],{quick:'快速交易',full:'整日交易',sandbox:'沙盒模式'}[m]);
const day = () => txt('Day '+market.day,'第 '+market.day+' 天');
const money = x => '$'+Math.abs(x).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const sign = (x,e=.005) => x <= -e ? '−' : x >= e ? '+' : '';
const gain = x => sign(x)+money(x);
const pct = x => sign(x,.05)+Math.abs(x).toFixed(1)+'%';
const change = (x,eps=.005) => x >= eps ? 'up' : x <= -eps ? 'down' : 'even';
const time = secs => PriceChart.clock(Math.max(0, Math.ceil(secs)));
const line = (id,s) => {const el=$(id); if(el && el.textContent!==String(s)) el.textContent=s;};
const delta = (id,x,s,eps) => {line(id,s);$(id).dataset.move=change(x,eps)};
function portrait(i,cls='') {
  return `<span aria-hidden="true" class="face ${cls}" style="--pos:${i*25}%"></span>`;
}
const paths = {
 help:'<circle cx="12" cy="12" r="9.25"/><path d="M9 9a3 3 0 1 1 4.3 2.7c-1 .55-1.3 1-1.3 2.2m0 3v.1"/>',
 book:'<path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/>',
 sound:'<path d="M3 9v6h4l5 4V5L7 9H3Zm13-1q4 4 0 8m3-11q6 7 0 14"/>',
 quiet:'<path d="M3 9v6h4l5 4V5L7 9H3Zm13 0 6 6m0-6-6 6"/>',
 close:'<path d="m6 6 12 12m0-12L6 18"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
 bell:'<path d="M4 16c5-5-1-12 8-12s3 7 8 12v1H4zM10 20q2 3 4 0M12 4V2M2 9q0-4 3-6m14 0q3 2 3 6"/>',
 cup:'<path d="M6 3h12v6a6 6 0 0 1-12 0V3ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-5 1h10"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 bolt:'<path d="M14 2 4 14h7l-1 8 10-12h-7Z" fill="currentColor"/>',
 sun:'<circle cx="12" cy="12" r="5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
 infinity:'<path d="M12 12C-1 -6 -1 30 12 12S25 30 12 12Z"/>',
 check:'<path d="m4 12 5 5L20 6" stroke-width="3"/>',
 play:'<path d="m7 4 12 8-12 8Z" fill="currentColor"/>',
 pause:'<path d="M8 5v14m8 0V5" stroke-width="4"/>',
 line:'<path d="M2 19 9 10l5 4 8-10"/>',
 kline:'<path d="M6 3v5m-2 0h4v9H4zM6 17v4m11-19v3m-2 0h4v8h-4zm2 8v6"/>',
 news:'<path d="M3 10v5h5l12 5V4L8 10Zm5 0v5m-4 0 2 5h3l-1-5"/>',
 bag:'<path d="M5 7h14l2 14H3L5 7Zm3 2V7a4 4 0 0 1 8 0v2"/>',
 list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.2M3 12h.2M3 18h.2"/>',
 gear:'<path d="M3 6h4m4 0h10M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="9" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
 arrow:'<path d="M3 12h17m-6-6 6 6-6 6"/>',
};
const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" class="icon" aria-hidden="true">${paths[k]}</svg>`;
const btn = (a,label,k,cls='tool') => `<button class="${cls}" data-do="${a}" title="${label}" aria-label="${label}">${icon(k)}</button>`;
const badge = i => `<span class="goods" aria-hidden="true">${produceIcon(i)}</span>`;
const tabs = (act,values,on,labels) => `<div class="seg">${values.map((v,j)=>`<button data-do="${act}" data-v="${v}" aria-pressed="${v===on}">${labels[j]}</button>`).join('')}</div>`;
const soundButton = () => btn('sound',sound?txt('Mute sounds','關閉音效'):txt('Enable sounds','開啟音效'), sound?'sound':'quiet');
const langButton = () => `<button class="tool lang" data-do="language" lang="${zh?'en':'zh-TW'}" title="${txt('繁體中文','English')}">${txt('ZH','EN')}</button>`;
function applyPrefs() {
  document.documentElement.lang=zh?'zh-TW':'en';
  document.body.classList.toggle('reduce', reduce);
  document.body.dataset.colors=colors;
}
let audio;
function fx(which) {
  if (!sound || !window.AudioContext) return;
  try {
    if (!audio) audio = new AudioContext();
    if (audio.state==='suspended') audio.resume().catch(()=>{});
    const tone=(hz,offset,decay,gain,fall=1)=>{
      const oscillator=audio.createOscillator(), envelope=audio.createGain();
      const t=audio.currentTime+offset;
      oscillator.frequency.setValueAtTime(hz,t);
      oscillator.frequency.exponentialRampToValueAtTime(hz*fall,t+decay);
      envelope.gain.setValueAtTime(.0001,t);
      envelope.gain.exponentialRampToValueAtTime(gain,t+.004);
      envelope.gain.exponentialRampToValueAtTime(.0001,t+decay);
      oscillator.connect(envelope).connect(audio.destination);
      oscillator.start(t); oscillator.stop(t+decay+.01);
    };
    const ding=(f,t,d)=>{tone(f,t,d,.09);tone(f*2.58,t,d*.55,.026);tone(f*3.77,t,d*.32,.014);};
    if(which==='open'||which==='close') {
      ding(794,0,1.65);ding(791,.17,1.38); if(which==='close')ding(798,.36,1.75);
    } else if(which==='register') {
      tone(170,0,.1,.11,.5);tone(235,.055,.07,.075,.7);ding(1540,.105,.64);ding(2130,.14,.44);
    } else if(which==='news') {ding(1140,0,.5);ding(1140,.13,.55);}
    else if(which==='buy') {tone(420,0,.085,.10,.63);tone(270,.07,.16,.065,.65);}
    else tone(460,0,.083,.054,.51);
  } catch { /* Silent play remains available. */ }
}
function logo() {
  return `<span class="logo" aria-label="Fur Street">Fur <span>Street</span></span>`;
}
function showStart() {
  phase='start'; market=null; overlay=''; clearChart();
  document.body.dataset.page='start';
  $('edge').style.opacity=0;
  stage.innerHTML=`<section id="lobby">
   <nav class="tools">
    <button class="tool manual" data-do="guide">${icon('book')}<span>${txt('How to play','玩法說明')}</span></button>
    <div>${btn('scores',txt('Records','最高紀錄'),'cup')}${soundButton()}${langButton()}${btn('options',txt('Settings','設定'),'gear')}</div>
   </nav>
   <header class="mast"><h1>${logo()}</h1><div class="motto">${txt('Trade like an animal.','動物上街，買賣成精。')}</div></header>
   <h2 class="choose">${txt('Choose your vendor','選擇攤商')}</h2>
   <div id="vendors">${defs.map((d,i)=>`
    <button class="vendor" data-do="choose" data-v="${i}" style="--vendor:${d.color}" aria-pressed="${i===chosen}">
     <span class="art">${portrait(i)}<span class="seal">${icon('check')}</span><span class="vname">${name(i)}</span></span>
     <span class="stockline">${badge(i)}<strong>${good(i)}</strong><b>$${d.basePrice}</b></span>
     <span class="strats"><span>${icon('clock')}${d.produceEvery}${txt('s','秒')}</span>
     <span class="risk"><span class="riskbars" aria-hidden="true">${[1,2,3,4,5].map(x=>`<i style="height:${3+x*2}px" class="${x<=[4,1,2,3,5][i]?'fill':''}"></i>`).join('')}</span>${txt(['High','Low','Mild','Lively','Wild'][i],['高波動','平穩','溫和','活躍','劇烈'][i])}</span></span>
    </button>`).join('')}</div>
   <div class="minipick">${defs.map((d,i)=>`<button data-do="choose" data-v="${i}" aria-label="${name(i)}" aria-pressed="${i===chosen}">${portrait(i)}</button>`).join('')}</div>
   <div id="opening" class="frame">
    <div id="startTip" role="status"></div>
    <div class="startActions">
     <div class="shifts">${modes.map((m,i)=>`<button data-do="shift" data-v="${m}" aria-pressed="${session===m}">${icon(['bolt','sun','infinity'][i])}<span>${shift(m)}<small>${txt(['3 minutes','5 minutes','Endless'][i],['3 分鐘','5 分鐘','無限時間'][i])}</small></span></button>`).join('')}</div>
     <button class="primary" data-do="start">${icon('bell')}${txt('Open market','開市')}</button>
    </div>
   </div>
  </section>`;
  selection();
}
function selection() {
  for(const el of stage.querySelectorAll('[data-do="choose"]')) el.setAttribute('aria-pressed',+el.dataset.v===chosen);
  for(const el of stage.querySelectorAll('[data-do="shift"]')) el.setAttribute('aria-pressed',el.dataset.v===session);
  const d=defs[chosen];
  $('startTip').innerHTML=txt(`Start with <b>$300</b> and <b>2 × ${good(chosen)}</b>. Your stall adds one free unit every <b>${d.produceEvery}s</b>.`,`以 <b>$300</b> 和 <b>2 份${good(chosen)}</b> 開局，每 <b>${d.produceEvery} 秒</b>自動獲得 1 份。`);
}

function clearChart() {
  if(chart?.observer)chart.observer.disconnect();
  chart=null;
}
function sideControls(buy) {
  const side=buy?'buy':'sell';
  return `<div class="${side} desk">${[1,5,buy?'max':'all'].map(n=>`<button data-do="${side}" data-v="${n}" id="${side}${n}"><strong>${buy?txt('Buy','買進'):txt('Sell','賣出')} ${n==='max'?txt('max','最多'):n==='all'?txt('all','全部'):n}</strong><span id="${side}${n}cost"></span></button>`).join('')}</div>`;
}
function colorButton() {
  const up=colors==='us'?'G':'R',down=colors==='us'?'R':'G';
  return `<button id="convention" data-do="colors" title="${txt('Swap gain and loss colors','切換漲跌顏色')}" aria-label="${txt('Switch to '+(colors==='us'?'Taiwan':'global')+' colors',colors==='us'?'切換為紅漲綠跌':'切換為綠漲紅跌')}"><span data-move="up">${txt(up,colors==='us'?'綠':'紅')}↑</span> <span data-move="down">${txt(down,colors==='us'?'紅':'綠')}↓</span></button>`;
}
function buildFloor() {
  clearChart();
  lastLog = null;
  const s=market, sandbox=s.mode==='sandbox';
  document.body.dataset.page='floor';
  stage.innerHTML=`<div id="floor">
  <header class="topbar frame">
    <div class="brand">${logo()}</div>
    <div class="clock"><span>${day()}<small>${shift(s.mode)}</small></span><b id="time">00:00</b></div>
    <div class="playback">${btn('pause',txt('Pause','暫停'),'pause')}${sandbox?tabs('speed',[1,2,4],speed,['1×','2×','4×']):''}</div>
    <div class="toptools">${btn('guide',txt('How to play','玩法說明'),'book')}${soundButton()}${langButton()}${btn('options',txt('Settings & exit','設定與離開'),'gear')}</div>
  </header>
  <div class="compact"><span>${txt('Cash','現金')} <b id="cash2"></b></span><span>${txt('Worth','淨值')} <b id="worth2"></b></span><span id="pnl2"></span></div>
  <nav class="quotes" aria-label="${txt('Commodities','商品行情')}">${defs.map((d,i)=>`<button class="symbol" data-do="select" data-v="${i}" id="symbol${i}" aria-label="${good(i)}">
    ${badge(i)}<span><strong>${good(i)}</strong><b id="mark${i}"></b></span><span class="tickmove" id="move${i}"></span>
    <i class="mine" ${i===s.player?'':'hidden'}></i>
  </button>`).join('')}</nav>
  <button id="wire" data-do="news"><span class="newsbadge">${icon('news')}<b id="newsType"></b></span><span id="headline"></span><b id="newsTime"></b></button>
  <div class="columns">
    <section class="marketpanel frame">
     <div class="instrument">
      <div class="instrumentText"><span id="assetName"></span><span id="price"></span><b id="vsBase"></b></div>
      <div class="controls">
      ${tabs('chart',['line','kline'],mode,[icon('line')+txt('Line','走勢'),icon('kline')+txt('K-Line','K 線')])}
      ${tabs('range',[30,120,0],range,[txt('30s','30 秒'),txt('2m','2 分'),txt('All','全部')])}
      ${colorButton()}
      </div>
     </div>
     <div class="basis"><span id="base"></span><span id="owned"></span><span id="average"></span></div>
     <canvas id="plot"></canvas>
     <div class="pool">
      <div><span>${txt('Pool / target','庫存 / 目標')}</span><b id="stock"></b><div class="meter"><i id="poolbar"></i></div></div>
      <div><span id="productionLabel"></span><b id="supply"></b></div>
      <div><span>${txt('Demand','消耗')}</span><b id="sink"></b></div>
      <div><span>${txt('Net flow','淨流量')}</span><b id="flow"></b></div>
     </div>
     <div class="ticket">${sideControls(true)}${sideControls(false)}</div>
     <div id="receipt" role="status"></div>
    </section>
    <aside class="portfolio frame">
     <div class="trader">
      ${portrait(s.player,'avatar')}<div><strong>${name(s.player)} ${s.level?`<small>Lv. ${s.level+1}</small>`:''}</strong>
      <span class="next"><span>+1 ${good(s.player)}</span><b id="count"></b></span>
      <div class="meter"><i id="grow"></i></div></div>
     </div>
     <div class="balance">
      <div><span>${txt('Net worth','資產淨值')}</span><b id="worth"></b></div>
      <div><span>${txt('Day P&L','當日損益')}</span><b id="pnl"></b></div>
     </div>
     <div class="split"><span>${txt('Cash','現金')} <b id="cash"></b></span><span>${txt('Holdings','持有市值')} <b id="holdings"></b></span></div>
     <h2 class="subhead">${icon('bag')}${txt('Portfolio','投資組合')}</h2>
     <div class="holdings headrow"><span>${txt('Item','商品')}</span><span>${txt('Qty','持有')}</span><span>${txt('Avg cost','均價')}</span><span>${txt('Value','市值')}</span><span>${txt('P&L','損益')}</span></div>
     ${defs.map((d,i)=>`<button class="holdings" id="holding${i}" data-do="select" data-v="${i}"><span>${badge(i)}${good(i)}</span><b id="qty${i}"></b><span id="avg${i}"></span><span id="value${i}"></span><span id="unreal${i}"></span></button>`).join('')}
    </aside>
    ${sandbox?`<section class="lab frame">
      <h2 class="subhead">${icon('gear')}${txt('Sandbox','沙盒模式')}</h2>
      <label>${txt('Volatility','波動率')} <input id="vol" type="range" min=".25" max="2.5" step=".05" value="${s.volMultiplier}"><b id="volval"></b></label>
      <label>${txt('Auto-sink','消耗量')} <input id="sinkControl" type="range" min="0" max="3" step=".05" value="${s.sinkMultiplier}"><b id="sinkval"></b></label>
      <div class="labacts"><button data-do="event" data-v="craving">${txt('Rush','搶購')}</button><button data-do="event" data-v="surplus">${txt('Harvest','豐收')}</button><button data-do="random">${txt('Random event','隨機事件')}</button> <button data-do="reset">${txt('Reset','重設')}</button></div>
    </section>`:''}
    <section class="journal frame">
     <h2 class="subhead">${icon('list')}${txt('Market tape','市場動態')}<small>${txt('Latest 10','最近 10 筆')}</small></h2>
     <div id="tape" tabindex="0"></div>
    </section>
  </div></div>`;
  chart=new PriceChart($('plot'));
  setAsset(active); paint();
}
function setAsset(i) {
  active=i;
  const s=market, d=s.items[i];
  $('assetName').innerHTML=badge(i)+good(i);
  line('base',txt('Base ','基準價 ')+money(d.basePrice)+' · '+name(i));
  line('productionLabel',i===s.player?txt('To you','進貨到攤'):txt('Supply','供貨'));
  for(const node of stage.querySelectorAll('[data-do="select"]'))node.setAttribute('aria-pressed',+node.dataset.v===i);
}
function logText(e) {
  const i=e.i,g=good(i),v=name(i);
  switch(e.type) {
    case 'open': return txt('Opening bell. All five stalls are trading.','開市鐘響，五攤同步交易。');
    case 'ai': return txt(`${v} supplied ${e.qty} × ${g}`,`${v} 供應 ${e.qty} 份${g}`);
    case 'produce': return txt(`Your stall produced 1 × ${g}`,`攤位生產 1 份${g}`);
    case 'buy': case 'sell': {
      const buy=e.type==='buy';
      return txt(`${buy?'Bought':'Sold'} ${e.qty} × ${g} for ${money(e.total)}`,`${buy?'買進':'賣出'} ${e.qty} 份${g}，共 ${money(e.total)}`);
    }
    case 'craving':return txt(g+' rush! Demand ×2.2',g+' 搶購潮！消耗量 ×2.2');
    case 'surplus':return txt(g+' harvest! Supply ×2, demand ×0.6',g+' 豐收！產量 ×2，消耗量 ×0.6');
    case 'end':return txt(g+' returns to normal',g+' 恢復正常');
    case 'close':return txt('Trading closed','交易結束');
  }
}
const hotLines=[
 ['A sushi critic orders the entire river.','壽司評論家把整條河都點了。'],
 ['Fries declared a breakfast cereal.','薯條獲認證為早餐穀片。'],
 ['The night-vision craze is back.','夜視力保健再度爆紅。'],
 ['Monkeys vote to pay rent in bananas.','猴子表決通過用香蕉付房租。'],
 ['Heat wave! One melon per bathtub.','熱浪來襲！每個浴缸都要冰一顆西瓜。']
];
const glutLines=[
 ['Grillzy finds a shortcut upstream.','葛利茲發現鮭魚洄游的捷徑。'],
 ['A second potato basement turns up.','意外發現第二座馬鈴薯地窖。'],
 ['Rabbit counted the carrots twice. Both counts were real.','兔子把紅蘿蔔數了兩遍，兩批都是真的。'],
 ['Every banana ripens at once.','所有香蕉同一時間成熟了。'],
 ['The prize melon had 500 siblings.','冠軍西瓜還有五百個兄弟姊妹。']
];
const quips=[
 ['The bears deny being bearish.','熊市傳言？熊老闆嚴正否認。'],
 ['Analysts upgrade potatoes from mashed to baked.','分析師將馬鈴薯評等從泥狀上調至焗烤。'],
 ['All five vendors beat estimates they wrote themselves.','五大攤商業績全數超越自家預測。'],
 ['Banana futures slip on weak peels.','香蕉期貨踩到果皮，應聲滑落。'],
 ['Elephant investors remember every dip.','大象投資人對每一次低點都記憶猶新。'],
 ['The exchange denies that the salad is rigged.','交易所否認沙拉遭到人為操盤。']
];
function forecast(e) {
  if(!e)return txt('Clear skies. No more surprises expected.','晴朗，預計不再有突發行情。');
  const g=good(e.i);
  return e.type==='craving'?txt(`Crowds gathering at the ${g} stall.`,`${g}攤前開始排隊了。`):txt(`Extra carts spotted at the ${g} stall.`,`${g}攤旁多了幾車貨。`);
}
function news() {
  const e=market.activeEvent, soon=market.forecast&&market.nextEventIn<=8;
  const wire=$('wire');
  wire.disabled=!e&&!soon;
  wire.className=e?e.type:soon?'tip':'';
  if(e) {
    const hot=e.type==='craving',g=good(e.i),own=e.i===market.player;
    const factor=hot?txt('Demand ×2.2','消耗 ×2.2'):txt('Output ×2 · Demand ×0.6','生產 ×2・消耗 ×0.6');
    line('newsType',g+' '+(hot?txt('rush','搶購'):txt('harvest','豐收')));
    line('headline',txt(...(hot?hotLines:glutLines)[e.i])+' '+factor+(own&&!hot?txt(' · Yours to sell','・自行出售'):''));
    line('newsTime',Math.ceil(e.remaining)+'s →');
  } else if(soon) {
    line('newsType',txt('Rumor','小道消息'));line('headline',forecast(market.forecast));line('newsTime',Math.ceil(market.nextEventIn)+'s →');
  } else {
    line('newsType',txt('Street wire','街頭快訊'));
    line('headline',txt(...quips[(market.player+market.day-1+Math.floor(market.time/9))%quips.length]));
    line('newsTime','');
  }
  if(e!==lastEvent){
    lastEvent=e;
    if(e){
      $('edge').style.setProperty('--wave',defs[e.i].color);
      $('edge').style.opacity='.9';
      line('announce',logText(e));
      if(phase==='trade')fx('news');
    } else $('edge').style.opacity=0;
  }
}
function paint() {
  const s=market,i=active,item=s.items[i],price=s.price(i),now=s.netWorth(),diff=now-s.initialNetWorth;
  const remaining=s.duration===Infinity?s.time:s.duration-s.time;
  line('time',s.duration===Infinity?PriceChart.clock(remaining):time(remaining));
  $('time').classList.toggle('last',s.duration!==Infinity&&remaining<=15);
  news();
  line('worth',money(now));line('worth2',money(now));
  line('cash',money(s.cash));line('cash2',money(s.cash));line('holdings',money(now-s.cash));
  delta('pnl',diff,gain(diff)+' ('+pct(diff*100/s.initialNetWorth)+')');delta('pnl2',diff,gain(diff));
  const my=s.items[s.player],next=(1-my.produceProgress)/s.rates(s.player).production;
  $('grow').style.width=my.produceProgress*100+'%';
  line('count',next.toFixed(1)+'s');
  s.items.forEach((d,j)=>{
    const p=s.price(j),move=(p/d.basePrice-1)*100;
    line('mark'+j,money(p));delta('move'+j,move,pct(move),.05);
    if(i===j) delta('vsBase',move,pct(move),.05);
    $('symbol'+j).classList.toggle('wave',s.activeEvent?.i===j);
    line('qty'+j,d.qty);line('avg'+j,d.qty?money(d.avgCost):'—');
    line('value'+j,d.qty?money(d.qty*p):'—');
    const unreal=d.qty*(p-d.avgCost);
    delta('unreal'+j,unreal,d.qty?gain(unreal):'—');
  });
  line('price',money(price));line('owned',txt('Owned ','持有 ')+item.qty);
  line('average',txt('Avg ','均價 ')+(item.qty?money(item.avgCost):'—'));
  chart.draw(item.history,item.basePrice,{mode,range,colors,zh,reduce});
  const rates=s.rates(i);
  line('stock',item.poolStock.toFixed(1)+' / 50');
  $('poolbar').style.width=Math.min(100,item.poolStock)+'%';
  line('supply','+'+rates.production.toFixed(2)+'/s');line('sink','−'+rates.sink.toFixed(2)+'/s');
  line('flow',sign(rates.net)+Math.abs(rates.net).toFixed(2)+'/s');
  for(const side of ['buy','sell'])for(const qty of [1,5,side==='buy'?'max':'all']) {
    const q=s.quote(i,side,qty), el=$(side+qty);
    el.disabled=!q.ok||phase!=='trade';
    const amount=typeof qty==='string'?q.qty+' · ':'';
    line(side+qty+'cost',q.qty ? amount+money(q.total):'—');
    el.title=q.ok?txt('Average per unit ','平均單價 ')+money(q.avg):
      q.reason==='cash'?txt('Insufficient cash','現金不足'):q.reason==='pool'?txt('Pool reserve limit','已達最低庫存'):txt('Insufficient stock','持有數量不足');
  }
  if(orderInfo&&s.time-orderInfo.t<3) {
    const e=orderInfo;
    line('receipt',logText(e)+txt(' · Avg ','・均價 ')+money(e.avg)+(e.type==='sell'?txt(' · P&L ','・損益 ')+gain(e.profit):''));
  } else line('receipt',txt('Order totals include price impact. Each unit moves the pool.','委託總額已計入滑價，每一份成交都會改變行情。'));
  if(s.mode==='sandbox') {
    line('volval',s.volMultiplier.toFixed(2)+'×');line('sinkval',s.sinkMultiplier.toFixed(2)+'×');
  }
  if(lastLog!==s.log[0]) {
    lastLog=s.log[0];
    $('tape').innerHTML=s.log.map(e=>`<div class="logentry"><time>${PriceChart.clock(e.t)}</time><i style="background:${defs[e.i].color}"></i><span>${logText(e)}</span></div>`).join('');
  }
}

function storedScore(i,m) {
  const v=read('best.'+m+'.'+i,null);
  return v && Number.isFinite(v.pnl)&&Number.isInteger(v.day)&&/^[SABC]$/.test(v.rank)?v:null;
}
function highScores() {
  return `<p>${txt('Best daily profit on this device, by vendor and shift.','本機紀錄各攤商在不同班別的最高單日獲利。')}</p><div class="scorelist"><div><span></span><b>${shift('quick')}</b><b>${shift('full')}</b></div>
    ${defs.map((d,i)=>`<div><strong>${portrait(i,'tiny')}${name(i)}</strong>${modes.slice(0,2).map(m=>{
       const best=storedScore(i,m);
       return `<span>${best?gain(best.pnl)+' · '+best.rank:'—'}</span>`;
    }).join('')}</div>`).join('')}</div>`;
}
function guide() {
  return `<div class="guide">
  <h3>${txt('Grow your net worth before the bell.','收盤前，盡量提高資產淨值。')}</h3>
  <p>${txt('Pick a stall. You get $300 plus two free units of your own goods. Every few seconds you get another. You can trade all five goods.','選好攤位後，你有 $300 和兩份自家商品。每隔幾秒，攤位就會免費補貨。五種商品都能自由交易。')}</p>
  <h3>${txt('Watch the pool','觀察庫存')}</h3>
  <p>${txt('Each pool aims for 50 units. Buyers drain it and push prices up. Sellers refill it and push prices down. Each rival delivers two units at a time. Your goods stay with you until you sell.','每個市場以 50 份為基準。買進會減少庫存、推高價格，賣出則反之。其他攤商每累積兩份就會賣出，你的貨得自己賣。')}</p>
  <p>${txt('Try buying just after a delivery. The buttons show the entire order cost or proceeds. A large order moves the price one unit at a time. The last four units in a pool are reserved.','試著在補貨後買進。按鈕上的金額為整筆成本或收入。大單會逐份改變成交價，市場保留最後四份庫存。')}</p>
  <h3>${txt('Trade the news','掌握消息')}</h3>
  <p>${txt('Tap a rumor or headline to jump to that chart. A rush multiplies demand by 2.2. A harvest doubles output and cuts demand to 60%. Both last 12 seconds.','點選傳聞或新聞就能切換商品。搶購使需求增為 2.2 倍，豐收則使產量加倍、需求降至 60%。兩者皆持續 12 秒。')}</p>
  <p>${txt('Prices and percentages compare with the base price. Hover, touch or use arrow keys on the chart for details. Each candle shows the open, high, low and close for its interval.','漲跌幅以基準價計算。用滑鼠、觸控或方向鍵可檢視圖表。K 線記錄每段時間的開盤、最高、最低、收盤價。')}</p>
  <h3>${txt('Bank enough to rank up','把獲利放進口袋')}</h3>
  <p>${txt('At close, net worth is cash plus all goods at closing prices. A large sale may fetch less. Day P&L is the change from opening worth. Realized profit is sale proceeds minus average cost, including free stock at zero cost.','收盤淨值為現金加上持有商品的收盤市值，大量賣出的收入可能較低。單日損益是淨值相較於開盤的變化。已實現損益為賣出所得減去平均成本，自產商品以零成本計入。')}</p>
  <p>${txt('Your benchmark is free production this shift × base price. Earn B for positive P&L. A needs 90% of the benchmark in P&L and 50% in realized profit. S needs 135% and 75%. Otherwise you get C.','基準收益是本日自產數量乘以基準價。獲利為正即可得 B。單日損益和已實現損益分別達基準收益的 90% 和 50% 可得 A，達 135% 和 75% 可得 S。持平或虧損為 C。')}</p>
  <p>${txt('Next day carries your cash, goods and pools forward. Sandbox runs indefinitely, with speed controls, adjustable demand and volatility, and events for the selected item.','隔天保留現金、持有商品和市場庫存。沙盒沒有時間限制，可以調整速度、消耗量和波動率，或觸發指定商品的事件。')}</p>
  <p>${txt('Keys 1–5 select goods. P pauses. Esc closes a panel or pauses the market.','數字鍵 1–5 切換商品，P 暫停，Esc 關閉視窗或暫停交易。')}</p></div>`;
}
function settings() {
  return `<div class="prefs">
    <label>${txt('Price colors','漲跌顏色')}${tabs('setColors',['us','tw'],colors,[txt('Green ↑','綠漲紅跌'),txt('Red ↑','紅漲綠跌')])}</label>
    <label>${txt('Chart style','圖表模式')}${tabs('chart',['line','kline'],mode,[txt('Line','走勢'),txt('K-Line','K 線')])}</label>
    <label>${txt('Reduce motion','減少動態效果')}<input type="checkbox" id="reduce" ${reduce?'checked':''}></label>
    <label>${txt('Sound effects','音效')}<input type="checkbox" id="sfx" ${sound?'checked':''}></label>
    <label>${txt('Language','語言')}${langButton()}</label>
    </div>
    <p class="smallprint">Fur Street · Jolly Chubby Studio<br>${txt('A fictional exchange. No real money or market data.','純屬虛構的交易市場，不涉及真實金錢或行情。')}</p>
    ${market?`<button class="outline" data-do="quit">${txt('Leave trading floor','離開交易市場')}</button>`:''}`;
}
function premarket() {
  return `<div class="bellring">${icon('bell')}<strong id="timer">${Math.ceil(countdown)}</strong></div>
    <p>${txt('Opening prices','開盤價格')}</p><div class="opentable">${defs.map((d,i)=>`<div>${badge(i)}${good(i)}<b>${money(market.price(i))}</b></div>`).join('')}</div>
    <p class="hint">${icon('sun')}${forecast(market.forecast)}</p>`;
}
function result() {
  const s=market, r=s.settlement, best=r.bestTrade;
  return `<div class="stamp"><span>${portrait(s.player,'avatar')}${name(s.player)} · ${day()}</span><strong>${r.rank}</strong></div>
   <div class="total"><small>${txt('Closing net worth','收盤淨值')}</small><strong>${money(r.netWorth)}</strong>
   <b data-move="${change(r.pnl)}">${gain(r.pnl)} (${pct(r.pct)})</b></div>
   ${record?`<div class="newbest">${icon('cup')} ${txt('New daily profit record','單日獲利新紀錄')}</div>`:''}
   <div class="ledger">
    <div><span>${txt('Cash + holdings','現金 + 持有市值')}</span><b>${money(r.cash)} + ${money(r.holdings)}</b></div>
    <div><span>${txt('Best sale','最佳交易')}</span>${best?`<b>${best.qty} × ${good(best.i)} <span data-move="${change(best.profit)}">${gain(best.profit)}</span></b>`:'—'}</div>
    <div><span>${txt('Realized profit','已實現損益')}</span><b data-move="${change(r.realized)}">${gain(r.realized)}</b></div>
    <div><span>${txt('Output benchmark','基準收益')}</span><b>${r.produced} × $${defs[s.player].basePrice} = ${money(r.benchmark)}</b></div>
   </div>
   <details><summary>${txt('How was I ranked?','如何評級？')}</summary>${txt('B for positive day P&L. A requires 90% of the benchmark in day P&L and 50% in realized profit. S requires 135% and 75%.','正報酬為 B。單日和已實現損益各達基準收益的 90%、50% 可獲 A，達 135%、75% 可獲 S。')}</details>
   ${s.level<Market.MAX_LEVEL?`<label class="upgrade"><input type="checkbox" id="upgrade" ${s.canUpgrade?'':'disabled'}>${txt('Upgrade stall · +10% production speed for $150','升級攤位・花費 $150 增加 10% 生產速度')}</label>`:`<p>${txt('Stall fully upgraded.','攤位已升到最高等級。')}</p>`}
   <div class="ends"><button class="outline" data-do="home">${txt('New run','重新開局')}</button><button class="primary" data-do="next">${txt('Next day','下一天')}${icon('arrow')}</button></div>`;
}
function modal(kind) {
  overlay=kind;
  const fixed=kind==='pre'||kind==='result', title={
    guide:txt('How to play','玩法說明'),scores:txt('Stall records','攤商紀錄'),options:txt('Settings','設定'),pause:txt('Market paused','交易已暫停'),
    pre:market?day()+' · '+txt('Opening bell','即將開市'):'',result:txt('Closing bell','收盤結算'),quit:txt('End this run?','結束這一局？'),reset:txt('Reset sandbox?','重設沙盒？')
  }[kind];
  let content='';
  if(kind==='pre')content=premarket();
  if(kind==='guide')content=guide();
  if(kind==='scores')content=highScores();
  if(kind==='options')content=settings();
  if(kind==='result')content=result();
  if(kind==='pause')content=`<div class="paused">${portrait(market.player,'avatar')}<p>${day()} · ${good(active)} · ${money(market.price(active))}</p></div>
     <button class="primary" data-do="close">${icon('play')}${txt('Resume','繼續交易')}</button>
     <button class="outline" data-do="quit">${txt('Switch vendor / New run','更換攤商 / 重新開局')}</button>`;
  if(kind==='quit'||kind==='reset')content=`<p>${txt('This clears your cash, holdings and stall upgrades. Your records stay on this device.','現金、持有商品和攤位升級都將清除，本機保留最高紀錄。')}</p>
    <div class="ends"><button class="outline" data-do="close">${txt('Cancel','取消')}</button><button class="primary" data-do="${kind==='reset'?'start':'home'}">${kind==='reset'?txt('Reset','重設'):txt('Leave','離開')}</button></div>`;
  sheet.dataset.kind=kind;
  sheet.innerHTML=`<div class="sheetin"><div class="sheethead"><h2 id="sheetTitle" tabindex="-1">${title}</h2>${fixed?'':btn('close',txt('Close','關閉'),'close')}</div>${content}</div>`;
  if(!sheet.open)sheet.showModal();
  sheet.scrollTop=0;
  $('sheetTitle').focus({preventScroll:true});
}
function dismiss(now=performance.now()) {
  overlay='';
  if(sheet.open)sheet.close();
  lastFrame=now;
}
function begin(next=false) {
  if(next) {
    if(!market.nextDay(upgraded))return;
  } else {
    market=new Market(chosen,session);
    speed=1; active=chosen;
  }
  upgraded=false;phase='pre';countdown=3;orderInfo=null;
  // Force news() to refresh the edge glow, even when a reset clears an active wave.
  lastEvent=undefined;
  accumulator=0;lastFrame=performance.now();
  buildFloor();modal('pre');window.scrollTo(0,0);
}
function finish() {
  phase='result';fx('close');
  const s=market,r=s.settlement,old=storedScore(s.player,s.mode);
  record=!old||r.pnl>old.pnl;
  if(record)write('best.'+s.mode+'.'+s.player,{pnl:r.pnl,rank:r.rank,day:s.day});
  modal('result');
}
function order(side,key) {
  if(phase!=='trade'||overlay)return;
  const q=market.trade(active,side,Number(key)||key);
  if(q.ok) {
    orderInfo=market.log[0];
    fx(q.profit>0?'register':'buy');
    paint();
  }
}
function frame(now) {
  const dt=Math.max(0,(now-lastFrame)/1000);
  lastFrame=now;
  if(!document.hidden) {
    if(phase==='pre'){
      countdown-=dt;
      if(countdown<=0) {
        dismiss(now);phase='trade';fx('open');paint();
        line('announce',txt('Market open','開始交易'));
      } else line('timer',Math.ceil(countdown));
    } else if(phase==='trade'&&!overlay) {
      accumulator+=Math.min(dt,5)*speed;
      if(accumulator>=Market.TICK_DT) {
        while(accumulator>=Market.TICK_DT&&!market.ended) {
          market.tick();accumulator-=Market.TICK_DT;
        }
        paint();
        if(market.ended)finish();
      }
    }
  }
  requestAnimationFrame(frame);
}
function updateSegments(a,v) {
  for(const el of document.querySelectorAll(`[data-do="${a}"]`))el.setAttribute('aria-pressed',el.dataset.v===String(v));
}
function updateSound() {
  write('sound',sound);
  for(const el of document.querySelectorAll('[data-do="sound"]')) {
    el.innerHTML=icon(sound?'sound':'quiet');
    el.title=sound?txt('Mute sounds','關閉音效'):txt('Enable sounds','開啟音效');
    el.setAttribute('aria-label',el.title);
  }
  if(sound)fx('click');
}
function action(a,v,el) {
  if(!['sound','buy','sell'].includes(a))fx('click');
  switch(a) {
    case 'language':
      zh=!zh;write('zh',zh);applyPrefs();
      if(market)buildFloor();else {const panel=overlay;showStart();overlay=panel;}
      if(overlay)modal(overlay);
      break;
    case 'sound':sound=!sound;updateSound();break;
    case 'choose': chosen=+v;selection();break;
    case 'shift':session=v;selection();break;
    case 'start':begin();break;
    case 'guide':case 'options':case 'scores':case 'pause':case 'quit':case 'reset':modal(a);break;
    case 'close':dismiss();break;
    case 'home':dismiss();showStart();window.scrollTo(0,0);break;
    case 'next':begin(true);break;
    case 'select':setAsset(+v);paint();if(el?.classList.contains('holdings')&&window.innerWidth<=850)$('floor').scrollIntoView();break;
    case 'news':if(market.activeEvent||market.forecast)setAsset((market.activeEvent||market.forecast).i);paint();break;
    case 'buy':case 'sell':order(a,v);break;
    case 'colors':case 'setColors':
      colors=v||(colors==='us'?'tw':'us');write('colors',colors);applyPrefs();updateSegments('setColors',colors);
      if(market){$('convention').outerHTML=colorButton();paint();if(a==='colors')$('convention').focus({preventScroll:true});}break;
    case 'range':range=+v;updateSegments(a,v);paint();break;
    case 'chart':mode=v;write('chart',mode);updateSegments(a,v);if(market)paint();break;
    case 'speed':speed=+v;updateSegments(a,v);break;
    case 'event':market.trigger(active,v);paint();break;
    case 'random':market.trigger();paint();break;
  }
}
document.addEventListener('click',e=>{
  const el=e.target.closest('button[data-do]');
  if(el&&!el.disabled)action(el.dataset.do,el.dataset.v,el);
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='upgrade')upgraded=el.checked;
  if(el.id==='reduce'){reduce=el.checked;write('reduce',reduce);applyPrefs();if(market)paint();}
  if(el.id==='sfx'){sound=el.checked;updateSound();}
  if(el.id==='vol'){market.volMultiplier=+el.value;paint();}
  if(el.id==='sinkControl'){market.sinkMultiplier=+el.value;paint();}
});
sheet.addEventListener('cancel',e=>{
  e.preventDefault();
  if(!['pre','result'].includes(overlay))dismiss();
});
document.addEventListener('keydown',e=>{
  if(e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
  if(overlay) {
    if(overlay==='pause'&&e.key.toLowerCase()==='p')dismiss();
    return;
  }
  if(/^[1-5]$/.test(e.key)) action(market?'select':'choose',String(+e.key-1));
  if(phase==='trade'&&(e.key.toLowerCase()==='p'||e.key==='Escape')){
    e.preventDefault();modal('pause');
  }
});
document.addEventListener('visibilitychange',()=>{
  lastFrame=performance.now();
  if(document.hidden&&phase==='trade'&&!overlay)modal('pause');
});
applyPrefs();showStart();requestAnimationFrame(frame);
})();
