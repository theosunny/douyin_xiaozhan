import assert from 'node:assert/strict';

const wait=ms=>new Promise(r=>setTimeout(r,ms));

// Drive the packaged game through browser touch input, without editing game state.
export async function playNight({cdp,port,snap,setViewport}) {
  const send=(name,params)=>cdp.send(name,params);
  const evaluate=async expression=>{
    const result=await send('Runtime.evaluate',{expression,returnByValue:true});
    if(result.exceptionDetails) throw Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const read=()=>evaluate('window.__DY_QA__?.read()');
  const until=async (check,timeout=6000)=>{
    const start=Date.now();
    while(Date.now()-start<timeout){
      const s=await read();
      if(s && check(s)) return s;
      await wait(65);
    }
    throw Error('Timeout: '+check+' '+JSON.stringify(await read()));
  };
  const touch=(type,x,y,timestamp)=>send('Input.dispatchTouchEvent',{type,timestamp,touchPoints:x==null?[]:[{x,y,id:1}]});
  // Timestamp the two samples at the source so software rendering and screenshot
  // compression on a loaded CI host cannot turn a fast swipe into a slow one.
  const swipe=async (x,y,a,b)=>{
    const now=Date.now()/1000;
    await touch('touchStart',x,y,now);
    await touch('touchMove',a,b,now+.065);
  };
  const down=(x,y)=>touch('touchStart',x,y);
  const move=(x,y)=>touch('touchMove',x,y);
  const up=()=>touch('touchEnd');
  const tap=async(x,y)=>{await down(x,y);await wait(65);await up()};
  const network=offline=>send('Network.emulateNetworkConditions',{offline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  const navigate=async(mode)=>{
    await send('Page.navigate',{url:`http://127.0.0.1:${port}/index.html?mode=${mode}`});
    await wait(750);
    await until(()=>true);
  };
  const bounds=async selector=>evaluate(`[...document.querySelectorAll("${selector}")].map(el=>el.getBoundingClientRect().toJSON())`);
  const checkSafe=async (selector,right,bottom)=>{
    const rects=await bounds(selector);
    assert(rects.length);
    for(const r of rects) assert(r.top>=50 && r.right<=390-right && r.bottom<=844-bottom,JSON.stringify(r));
    console.log('Safe',selector,rects.map(r=>[r.x,r.y,r.right,r.bottom].map(Math.round)));
  };
  await network(false);
  await send('Emulation.setTouchEmulationEnabled',{enabled:true});
  await send('Page.navigate',{url:'about:blank'});
  await wait(250);
  await send('Storage.clearDataForOrigin',{origin:`http://127.0.0.1:${port}`,storageTypes:'local_storage'});
  await navigate('feed');
  await snap('frame1_shiver_390x844.png');
  await checkSafe('nav button',78,158);
  await tap(335,350);await tap(120,715);
  await down(174,394);await move(174,282);await up();
  await down(145,377);await wait(530);await up();
  assert.equal((await read()).act,'feed');
  await network(true);
  const layouts=async()=>(await send('Performance.getMetrics')).metrics.find(m=>m.name==='LayoutCount').value;
  const before=await layouts();
  await tap(154,354);
  await until(s=>s.act==='wipe');
  await wait(500);
  const delta=await layouts()-before;
  console.log('Feed single tap LayoutDelta',delta);
  assert.equal(delta,0);
  await swipe(110,366,250,344);
  await until(s=>s.fear>.86 && s.drops>0);
  await snap('frame2_startled_390x844.png');
  await up();
  await until(s=>s.fear<.05);
  assert.equal((await read()).dry.reduce((a,b)=>a+b),0);
  await down(128,344);
  await wait(1770);
  const first=await read();
  assert(first.dry[0]>first.dry[4] && first.pan<0);
  await send('Runtime.evaluate',{expression:"window.dispatchEvent(new PageTransitionEvent('pagehide'))"});
  await wait(350);
  const paused=await read();
  assert(paused.paused && paused.audio==='suspended');
  await up();
  await send('Runtime.evaluate',{expression:"window.dispatchEvent(new PageTransitionEvent('pageshow'))"});
  await wait(410);
  await down(130,364);
  let purr=false;
  for(let i=1;i<=320;i++){
    const a=i*.105;
    await wait(75);
    await move(186-56*Math.cos(a),364+37*Math.sin(a));
    await wait(5);
    if(i%10===0){
      const s=await read();
      assert(s.fear<.1);
      if(!purr && s.dry.reduce((a,b)=>a+b)>2.4 && s.pan>0 && s.act==='wipe'){
        assert(s.calm>.5);
        await wait(210);
        const {finger,towel}=await read();
        console.log('Nuzzle', {finger,towel});
        assert(Math.hypot(finger[0]-towel[0],finger[1]-towel[1])<43);
        await snap('extra_nuzzle_390x844.png');
        purr=true;
      }
      if(s.act==='pour') break;
    }
  }
  await up();
  assert(purr);
  await until(s=>s.act==='pour' && s.age>.86);
  console.log('Drying',first.dry,(await read()).dry);
  await swipe(250,560,162,534);
  await until(s=>s.fear>.5);
  await up();
  await until(s=>s.fear<.04);
  await down(247,567);
  await until(s=>s.water>.24 && s.flow>.55);
  await snap('frame3_purring_390x844.png');
  const drink=await until(s=>s.act==='drink' && s.age>1.06,20000);
  assert.equal(drink.pose,1);
  await up();await snap('extra_lick_390x844.png');
  await until(s=>s.act==='cover');
  await wait(1000);
  await snap('extra_knit_390x844.png');
  await down(169,690);
  for(let i=1;i<=22;i++){await move(169,690-i*10);await wait(68)}
  await up();
  await until(s=>s.act==='sleep' && s.age>5.65,9200);
  await snap('frame4_sleeping_390x844.png');
  await checkSafe('article,footer button,#volume',60,22);
  await checkSafe('#hands',60,22);
  const [stay,again]=await bounds('footer button');
  await tap(stay.x+22,stay.y+18);
  assert(await evaluate('document.querySelector("article").hidden'));
  await tap(139,382);
  assert(!await evaluate('document.querySelector("article").hidden'));
  console.log('Offline, pause/resume, stay passed',JSON.stringify(await read()));
  await network(false);
  await navigate('detail');
  assert.equal((await read()).act,'sleep');
  await wait(1250);
  await tap(again.x+28,again.y+21);
  await until(s=>s.act==='feed');
  await setViewport(360,800);
  await wait(550);
  await snap('extra_restart_360x800.png');
  console.log('Restored record and restarted at 360x800');
}
