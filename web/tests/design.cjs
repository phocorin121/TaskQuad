const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../..'),web=path.join(root,'web'),out=path.join(root,'.qa'),key='quad-task-prototype-v1';
let decodeQr;try{decodeQr=require('jsqr')}catch(error){decodeQr=require(path.join(out,'jsQR.js'))}
const skins=['fantasy','comic','craft','pastel','poster','pixel','future'];
const fonts={sans:'Noto Sans JP',serif:'Noto Serif JP',rounded:'Zen Maru Gothic',handwriting:'Yomogi',pixel:'DotGothic16'};
const results=[];let browser,server,url;
async function check(name,fn,page){
 try{await fn();results.push({name,pass:true});console.log('PASS '+name)}
 catch(error){results.push({name,pass:false,error:error.message});console.log('FAIL '+name+': '+error.message);if(page)await page.screenshot({path:path.join(out,'design-failure-'+results.length+'.png')}).catch(()=>{})}
}
async function open(options={}){
 const context=await browser.newContext({viewport:{width:options.width||390,height:options.height||844},locale:options.lang==='en'?'en-US':'ja-JP',isMobile:(options.width||390)<700,hasTouch:true,acceptDownloads:true});
 if(options.seed)await context.addInitScript(({key,seed})=>{if(!sessionStorage.getItem('design-seeded')){localStorage.setItem(key,JSON.stringify(seed));sessionStorage.setItem('design-seeded','yes')}},{key,seed:options.seed});
 const page=await context.newPage();page.setDefaultTimeout(6000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(options.protocol==='file'?pathToFileURL(path.join(web,'index.html')).href:url);await page.evaluate(()=>document.fonts.ready);
 return {context,page,errors};
}
const state=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const comparableTasks=tasks=>tasks.map(task=>({...task,completedAt:task.completedAt??null}));
async function ensureLayout(page){
 const bad=await page.evaluate(()=>[...document.querySelectorAll('.overlay:not(.hidden) .dialog')].map(el=>({scroll:el.scrollWidth,width:el.clientWidth})).filter(v=>v.scroll>v.width+1));
 assert.deepEqual(bad,[],'Dialogs do not overflow horizontally');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Page fits width');
 const hit=await page.locator('#closeAppearance').evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))});
 assert.equal(hit,true,'Close control is reachable');
}
async function add(page,title,q=0){await page.locator(`[data-add="${q}"]`).tap();await page.locator('#taskName').fill(title);await page.locator('#saveTask').tap()}
async function readQr(page){
 const pixels=await page.locator('#appQrCanvas').evaluate(c=>({width:c.width,height:c.height,data:[...c.getContext('2d').getImageData(0,0,c.width,c.height).data]}));
 return decodeQr(new Uint8ClampedArray(pixels.data),pixels.width,pixels.height)?.data;
}
(async()=>{
 await fs.mkdir(out,{recursive:true});await fs.mkdir(path.join(out,'design-shots'),{recursive:true});
 server=http.createServer(async(req,res)=>{try{
  const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);const target=path.resolve(web,'.'+(p==='/'?'/index.html':p));
  if(!target.startsWith(web+path.sep)){res.writeHead(403);res.end();return}
  const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.woff2':'font/woff2'}[path.extname(target)]||'application/octet-stream';
  res.setHeader('Content-Type',mime);res.end(await fs.readFile(target));
 }catch(error){res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
 for(const protocol of ['http','file']){
  const f=await open({protocol});const {page}=f;
  await check(protocol+' first launch is empty and remains empty after reload',async()=>{
   assert.equal(await page.locator('#matrix .task').count(),0);assert.equal(await page.locator('.quad').count(),4);
   await page.reload();assert.deepEqual((await state(page)).tasks,[]);assert.deepEqual(f.errors,[]);
  },page);await f.context.close();
 }
 const f=await open();const {page}=f;
 await check('seven selectable styles and five actual bundled typefaces',async()=>{
  await page.locator('#appearanceBtn').tap();assert.equal(await page.locator('[data-skin-choice]').count(),7);assert.equal(await page.locator('[data-font-choice]').count(),5);
  await page.evaluate(()=>document.fonts.ready);for(const family of Object.values(fonts))assert.equal(await page.evaluate(f=>document.fonts.check('16px "'+f+'"'),family),true,family);
  await page.locator('#closeAppearance').tap();
 },page);
 for(let q=0;q<4;q++)await add(page,['今日の一歩を決める','Plan the next chapter','小さなことから片づける','A little room to breathe'][q],q);
 const tasksBefore=(await state(page)).tasks;
 await page.locator('#appearanceBtn').tap();
 for(const skin of skins)for(const font of Object.keys(fonts))await check(skin+' / '+font+' selection and task preservation',async()=>{
  await page.locator(`[data-skin-choice="${skin}"]`).tap();await page.locator(`[data-font-choice="${font}"]`).tap();await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('body').getAttribute('data-skin'),skin);assert.equal(await page.locator('body').getAttribute('data-font'),font);
  assert.equal(await page.locator(`[data-skin-choice="${skin}"]`).getAttribute('aria-pressed'),'true');
  const s=await state(page);assert.equal(s.skin,skin);assert.equal(s.fontChoice,font);assert.deepEqual(comparableTasks(s.tasks),comparableTasks(tasksBefore));
  const actual=await page.locator('body').evaluate(e=>getComputedStyle(e).fontFamily);assert.ok(actual.includes(fonts[font]),actual);await ensureLayout(page);
 },page);
 await page.locator('#closeAppearance').tap();await page.reload();
 await check('style and font restore after a real reload',async()=>{assert.equal(await page.locator('body').getAttribute('data-skin'),'future');assert.equal(await page.locator('body').getAttribute('data-font'),'pixel');assert.deepEqual(comparableTasks((await state(page)).tasks),comparableTasks(tasksBefore))},page);
 for(const skin of skins){
  await page.locator('#appearanceBtn').tap();await page.locator(`[data-skin-choice="${skin}"]`).tap();await page.locator('[data-font-choice="sans"]').tap();await page.locator('#closeAppearance').tap();await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:path.join(out,'design-shots',skin+'-with-tasks.png')});
 }
 await page.locator('#appearanceBtn').tap();await page.screenshot({path:path.join(out,'design-shots','gallery.png')});await page.locator('#closeAppearance').tap();
 await check('style changes do not break complete and immediate undo',async()=>{
  const task=page.locator('.task').filter({hasText:'今日の一歩を決める'});await task.locator('.task-checkbox').tap();assert.equal(await page.locator('#undoButton').isVisible(),true);await page.locator('#undoButton').tap();assert.equal(await task.count(),1);assert.equal((await state(page)).completedHistory.length,0);
 },page);
 await page.locator('#shareAppBtn').tap();
 await check('no QR or share action until a public URL is set',async()=>{assert.equal(await page.locator('#appQrCanvas').isVisible(),false);assert.equal(await page.locator('#saveAppQr').isEnabled(),false);assert.equal(await page.locator('#shareAppUrl').isEnabled(),false)},page);
 for(const invalid of ['http://taskquad.app','https://localhost','https://127.0.0.1','https://192.168.1.4','https://demo.local','https://example.com','javascript:alert(1)','https://user:secret@taskquad.app'])await check('reject non-public URL: '+invalid,async()=>{
  await page.locator('#publicAppUrl').fill(invalid);await page.locator('#publicUrlForm button').tap();assert.equal(await page.locator('#shareUrlError').isVisible(),true);assert.equal((await state(page)).publicUrl,'');assert.equal(await page.locator('#appQrCanvas').isVisible(),false);
 },page);
 const link='https://taskquad.app/start?from=qr';
 await check('QR decodes to the exact configured app URL only',async()=>{
  await page.locator('#publicAppUrl').fill(link);await page.locator('#publicUrlForm button').tap();assert.equal(await page.locator('#appQrCanvas').isVisible(),true);assert.equal(await readQr(page),link);assert.ok(!(await readQr(page)).includes(tasksBefore[0].title));
  await page.screenshot({path:path.join(out,'design-shots','share-configured.png')});
 },page);
 await check('QR PNG downloads with its quiet zone and correct data',async()=>{
  const event=page.waitForEvent('download');await page.locator('#saveAppQr').tap();const download=await event;assert.equal(download.suggestedFilename(),'TaskQuad-QR.png');
  const png=await fs.readFile(await download.path());const expected=await page.locator('#appQrCanvas').evaluate(c=>c.toDataURL('image/png').split(',')[1]);assert.equal(png.toString('base64'),expected);assert.ok(png.readUInt32BE(16)>=232);
 },page);
 await check('copy uses only the published URL',async()=>{
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>window.copiedAppLink=value}}));
  await page.locator('#copyAppUrl').tap();assert.equal(await page.evaluate(()=>window.copiedAppLink),link);
 },page);
 await check('web sharing sends the app URL without task data',async()=>{
  await page.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.sharedAppLink=data}}));
  await page.locator('#shareAppUrl').tap();const shared=await page.evaluate(()=>window.sharedAppLink);assert.equal(shared.url,link);assert.equal(shared.title,'TaskQuad');assert.ok(!JSON.stringify(shared).includes(tasksBefore[0].title));
 },page);
 await check('native share and image-save adapters receive the URL and PNG',async()=>{
  await page.evaluate(()=>{window.nativeShareCalls=[];window.TaskQuadNative={copyUrl:(url,lang)=>window.nativeShareCalls.push({action:'copy',url,lang}),shareAppUrl:(url,lang)=>window.nativeShareCalls.push({action:'share',url,lang}),savePng:(data,name,lang)=>window.nativeShareCalls.push({action:'png',prefix:data.slice(0,22),name,lang})}});
  await page.locator('#copyAppUrl').tap();await page.locator('#shareAppUrl').tap();await page.locator('#saveAppQr').tap();
  const calls=await page.evaluate(()=>window.nativeShareCalls);assert.deepEqual(calls.map(c=>c.action),['copy','share','png']);assert.equal(calls[0].url,link);assert.equal(calls[1].url,link);assert.equal(calls[2].name,'TaskQuad-QR.png');assert.equal(calls[2].prefix,'data:image/png;base64,');
  await page.evaluate(()=>delete window.TaskQuadNative);
 },page);
 await check('public URL persists and QR is regenerated after reload',async()=>{await page.reload();await page.locator('#shareAppBtn').tap();assert.equal(await page.locator('#publicAppUrl').inputValue(),link);assert.equal(await readQr(page),link)},page);
 await check('removing a URL hides QR and disables sharing',async()=>{await page.locator('#publicAppUrl').fill('');await page.locator('#publicUrlForm button').tap();assert.equal(await page.locator('#appQrCanvas').isVisible(),false);assert.equal(await page.locator('#shareAppUrl').isEnabled(),false);assert.equal((await state(page)).publicUrl,'')},page);
 await check('no unhandled JavaScript errors in the new controls',async()=>assert.deepEqual(f.errors,[]),page);await f.context.close();
 for(const width of [320,768])for(const lang of ['ja','en']){
  const g=await open({width,lang});
  if(lang==='en'){await g.page.locator('#settingsBtn').tap();await g.page.locator('[data-lang="en"]').tap();await g.page.locator('#closeSettings').tap()}
  await g.page.locator('#appearanceBtn').tap();
  for(const skin of skins)await check(width+'px '+lang+' '+skin+' responsive controls',async()=>{await g.page.locator(`[data-skin-choice="${skin}"]`).tap();await g.page.locator('[data-font-choice="pixel"]').tap();await ensureLayout(g.page)},g.page);
  await g.context.close();
 }
 const legacy=await open({seed:{lang:'ja',tasks:[{id:'keep',title:'以前からの大切なタスク',quad:2,done:false,due:'2027-01-01',memo:'do not remove'}],completedHistory:[]}});
 await check('old saved user tasks survive the new preference defaults',async()=>{assert.equal(await legacy.page.locator('.task-title').textContent(),'以前からの大切なタスク');await legacy.page.locator('#appearanceBtn').tap();await legacy.page.locator('[data-skin-choice="craft"]').tap();await legacy.page.reload();assert.equal((await state(legacy.page)).tasks[0].memo,'do not remove')},legacy.page);await legacy.context.close();
 const report={passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).length,results};await fs.writeFile(path.join(out,'design-tests.json'),JSON.stringify(report,null,2));console.log('RESULT '+report.passed+' passed / '+report.failed+' failed');process.exitCode=report.failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r))});
