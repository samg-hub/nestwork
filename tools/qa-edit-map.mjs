#!/usr/bin/env node
// Map editor QA: wrong/right login, add+publish, reflected in game.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const load=(n)=>{try{return require(n);}catch{return require(path.join(os.homedir(),'workspace/tools/shot/node_modules',n));}};
const puppeteer=load('puppeteer-core');
const CHROME=process.env.CHROME_PATH||path.join(os.homedir(),'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const base=(process.env.BASE_URL||'http://127.0.0.1:8799').replace(/\/+$/,'');
const out=path.resolve(process.argv[2]||'work/edit-map'); fs.mkdirSync(out,{recursive:true});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const errors=[]; let fails=0;
const check=(name,ok)=>{console.log((ok?'PASS ':'FAIL ')+name); if(!ok)fails++;};
const browser=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
try{
  const page=await browser.newPage();
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('401'))errors.push(m.text());});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',async d=>{await d.accept();});
  await page.setViewport({width:1440,height:900});
  await page.goto(base+'/edit-map',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#pw');
  await page.type('#pw','wrong-pass'); await page.click('#loginForm button');
  await sleep(600);
  check('wrong password rejected', await page.$eval('#loginErr',e=>e.textContent.includes('Wrong')));
  await page.$eval('#pw',e=>e.value=''); await page.type('#pw','admin12345');
  await page.click('#loginForm button');
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('components'),{timeout:20000});
  check('right password logs in, map loads', true);
  await page.screenshot({path:path.join(out,'editor-desktop.png')});
  const before=await page.$eval('#status',e=>e.textContent);
  // add a fireplace from palette, move it via properties, publish
  await page.evaluate(()=>{[...document.querySelectorAll('#palette button')].find(b=>b.textContent==='Fireplace').click();});
  await sleep(300);
  await page.$eval('#pX',e=>{e.value=20;e.dispatchEvent(new Event('change'));});
  await page.$eval('#pY',e=>{e.value=44;e.dispatchEvent(new Event('change'));});
  await page.screenshot({path:path.join(out,'editor-selected.png')});
  await page.click('#publish'); await sleep(900);
  check('publish succeeds', await page.$eval('#status',e=>e.textContent.includes('Published')));
  await page.setViewport({width:390,height:844}); await sleep(500);
  await page.screenshot({path:path.join(out,'editor-mobile.png')});
  // game reflects published map
  const game=await browser.newPage();
  game.on('pageerror',e=>errors.push('game '+e.message));
  await game.setViewport({width:390,height:844});
  await game.goto(base+'/?name=QABot&auto=1&notour=1&day=0',{waitUntil:'domcontentloaded'});
  await game.waitForFunction(()=>window.__office?.ready(),{timeout:30000});
  await sleep(800);
  const found=await game.evaluate(()=>window.__office.objects().some(o=>o.type===25&&Math.abs(o.x-20)<.01&&Math.abs(o.y-44)<.01));
  check('published fireplace appears in game objects', found);
  await game.evaluate(()=>window.__office.teleport(21,47)); await sleep(700);
  await game.screenshot({path:path.join(out,'game-published-change.png')});
  // revert so production/local default is clean
  await page.evaluate(async()=>{await fetch('/api/edit-map/revert',{method:'POST'});});
  const after=await (await fetch(base+'/api/map')).json();
  check('revert clears published map', after.objects===null);
  console.log('status before edit:',before);
}finally{await browser.close();}
console.log('console errors:',errors.length,errors.slice(0,3).join(' | '));
process.exit(fails||errors.length?1:0);
