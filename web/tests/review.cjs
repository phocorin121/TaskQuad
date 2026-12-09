// Real pointer/touch events against the HTML file and an HTTP server; no app test API.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '../..');
const htmlPath = path.resolve(root, process.env.TASKQUAD_HTML || 'web/index.html');
const out = path.join(root, '.qa');
const key = 'quad-task-prototype-v1';
const results = [];
let browser, server, baseURL;
const task = (id, extra = {}) => ({ id, title: id, quad: 0, due: '', done: false,
  memo: '', private: false, repeatEnabled: false, repeatFrequency: 'daily', order: 0, created: 1, ...extra });

async function fixture(options = {}) {
  const { protocol = 'http', size = [390, 844], seed = { tasks: [], completedHistory: [] },
    mode, now = '2026-11-10T12:00:00+09:00', timezoneId = 'Asia/Tokyo' } = options;
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] },
    hasTouch: size[0] < 700, isMobile: size[0] < 700, locale: 'ja-JP', timezoneId, acceptDownloads: true });
  await context.addInitScript(({ key, seed, mode }) => {
    if (!sessionStorage.getItem('review-seeded')) {
      localStorage.setItem(key, typeof seed === 'string' ? seed : JSON.stringify(seed));
      sessionStorage.setItem('review-seeded', 'yes');
    }
    if (mode === 'unavailable') Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    if (mode === 'quota' || mode === 'read-denied') {
      const method = mode === 'quota' ? 'setItem' : 'getItem';
      const original = Storage.prototype[method];
      Storage.prototype[method] = function(k, ...args) {
        if (k === key) throw new DOMException('Test storage failure', mode === 'quota' ? 'QuotaExceededError' : 'SecurityError');
        return original.call(this, k, ...args);
      };
    }
  }, { key, seed, mode });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date(now) });
  await page.clock.setFixedTime(new Date(now));
  await page.goto(protocol === 'file' ? pathToFileURL(htmlPath).href : baseURL);
  return { context, page, errors };
}
async function run(name, fn, options) {
  if (process.env.REVIEW_FILTER && !name.includes(process.env.REVIEW_FILTER)) return;
  let f;
  try {
    f = await fixture(options);
    await fn(f.page, f);
    assert.deepEqual(f.errors, [], 'No JavaScript page errors');
    results.push({ name, pass: true });
    console.log('PASS ' + name);
  } catch (error) {
    results.push({ name, pass: false, error: error.message, stack: error.stack });
    console.log('FAIL ' + name + ': ' + error.message.split('\n')[0]);
    if (f) await f.page.screenshot({ path: path.join(out, `failure-${results.length}.png`) }).catch(() => {});
  } finally { if (f) await f.context.close(); }
}
const saved = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const row = (page, title) => page.locator('.task').filter({ has: page.locator('.task-title').getByText(title, { exact: true }) });
async function tap(page, selector) {
  if (page.viewportSize().width < 700) await page.locator(selector).tap();
  else await page.locator(selector).click();
}
async function add(page, title, opts = {}) {
  await tap(page, `[data-add="${opts.quad || 0}"]`);
  await page.locator('#taskName').fill(title);
  if (opts.due) await page.locator('#taskDue').fill(opts.due);
  if (opts.repeat) {
    await page.locator('#taskRepeat').check();
    await page.locator('#taskRepeatFrequency').selectOption(opts.repeat);
  }
  if (opts.private || opts.memo) {
    await page.locator('#advancedFields summary').click();
    if (opts.private) await page.locator('#taskPrivacy').check();
    if (opts.memo) await page.locator('#taskMemo').fill(opts.memo);
  }
  await tap(page, '#saveTask');
  assert.equal(await page.locator('#taskOverlay').isVisible(), false, 'Save closes editor');
}
async function records(page, type = 'completed') {
  await tap(page, '#settingsBtn');
  await tap(page, type === 'completed' ? '#settingsCompleted' : '#settingsRecurring');
}
async function complete(page, title) {
  const checkbox = row(page, title).locator('.task-checkbox');
  if (page.viewportSize().width < 700) await checkbox.tap();
  else await checkbox.click();
}
async function noOverflow(page) {
  const bounds = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
  assert.ok(bounds.scroll <= bounds.width, JSON.stringify(bounds));
  assert.equal(await page.locator('.quad').count(), 4);
  assert.equal(await page.locator('.view-tabs').count(), 0);
}
async function atDate(page, date) {
  await page.clock.setFixedTime(new Date(date + 'T12:00:00+09:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

(async () => {
  await fs.mkdir(out, { recursive: true });
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  server = http.createServer(async (req, res) => {
    try {
      const requestPath=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      const base=path.dirname(htmlPath);
      const target=requestPath==='/'?htmlPath:path.resolve(base,'.'+requestPath);
      if(target!==htmlPath&&!target.startsWith(base+path.sep)){res.writeHead(403);res.end();return;}
      const mime={'.css':'text/css','.js':'application/javascript','.woff2':'font/woff2'}[path.extname(target)]||'text/html; charset=utf-8';
      res.setHeader('Content-Type',mime);res.end(await fs.readFile(target));
    }catch(error){res.writeHead(404);res.end();}
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseURL = `http://127.0.0.1:${server.address().port}`;

  for (const protocol of ['http', 'file']) for (const size of [[320,568],[360,640],[390,844],[412,915],[568,320],[768,1024],[1366,768]]) {
    await run(`${protocol} ${size.join('x')} CRUD / move / complete / undo / reload`, async page => {
      await noOverflow(page);
      await tap(page, '[data-add="0"]');
      await tap(page, '#saveTask');
      assert.equal(await page.locator('#taskFooterError').isVisible(), true);
      await page.locator('#taskName').fill('日本語のタスク');
      await tap(page, '#saveTask');
      assert.equal(await row(page, '日本語のタスク').count(), 1);
      await row(page, '日本語のタスク').locator('.task-main').click();
      await page.locator('#taskName').fill('編集したタスク');
      await page.locator('#taskQuad').selectOption('3');
      await tap(page, '#saveTask');
      assert.equal(await page.locator('[data-q="3"] .task-title').textContent(), '編集したタスク');
      await complete(page, '編集したタスク');
      await records(page);
      assert.equal(await page.locator('.archive-item').count(), 1);
      await page.locator('[data-restore]').click();
      assert.equal(await page.locator('.archive-item').count(), 0);
      await tap(page, '#closeRecords');
      await row(page, '編集したタスク').locator('.task-main').click();
      await tap(page, '#deleteTask');
      assert.equal(await row(page, '編集したタスク').count(), 0);
      await tap(page, '#undoButton');
      assert.equal(await row(page, '編集したタスク').count(), 1);
      await page.reload();
      assert.equal(await row(page, '編集したタスク').count(), 1);
      await row(page, '編集したタスク').locator('.task-main').click();
      await tap(page, '#deleteTask');
      await page.reload();
      assert.equal(await page.locator('.task').count(), 0);
    }, { protocol, size });
  }

  for (const lang of ['ja', 'en']) await run(`short keyboard viewport ${lang}: footer touch / scroll / resize`, async page => {
    await tap(page, '#settingsBtn');
    await page.locator(`[data-lang="${lang}"]`).click();
    await tap(page, '#closeSettings');
    await tap(page, '[data-add="0"]');
    await page.locator('#taskName').fill('Keyboard task');
    await page.locator('#taskRepeat').check();
    await page.locator('#advancedFields summary').click();
    await page.setViewportSize({ width: 320, height: 280 });
    await page.waitForFunction(()=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--visible-viewport-height'))===(visualViewport?.height||innerHeight));
    const hit = await page.locator('#saveTask').evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.bottom <= innerHeight && r.top >= 0 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    });
    assert.equal(hit, true, 'Save button visible and unobstructed');
    await tap(page, '#saveTask');
    await page.setViewportSize({ width: 320, height: 568 });
    assert.equal(await row(page, 'Keyboard task').count(), 1);
    await noOverflow(page);
  }, { size: [320,568] });

  await run('Japanese composition Enter / confirmed Enter / duplicate event', async page => {
    await tap(page, '[data-add="0"]');
    await page.locator('#taskName').fill('にほんご');
    await page.locator('#taskName').dispatchEvent('compositionstart');
    await page.locator('#taskName').dispatchEvent('keydown', { key:'Enter', code:'Enter', isComposing:true, keyCode:229 });
    assert.equal(await page.locator('#taskOverlay').isVisible(), true);
    await page.locator('#taskName').dispatchEvent('compositionend');
    await page.locator('#taskName').fill('日本語');
    await page.locator('#taskName').press('Enter');
    await page.locator('#saveTask').dispatchEvent('click');
    assert.equal((await saved(page)).tasks.length, 1);
  });

  await run('due order / no due last / immediate edit resort', async page => {
    assert.deepEqual(await page.locator('.task-title').allTextContents(), ['old','today','future','none']);
    await row(page,'future').locator('.task-main').click();
    await page.locator('#taskDue').fill('2026-10-01');
    await tap(page,'#saveTask');
    assert.deepEqual(await page.locator('.task-title').allTextContents(), ['future','old','today','none']);
  }, { seed:{ tasks:[task('none'),task('future',{due:'2026-12-01'}),task('today',{due:'2026-11-10'}),task('old',{due:'2026-11-01'})] } });

  const cycles = [
    ['daily','2026-11-10','2026-11-10','2026-11-11'],
    ['weekly','2026-11-10','2026-11-10','2026-11-17'],
    ['monthly','2027-01-31','2027-01-31','2027-02-28'],
    ['monthly','2028-01-31','2028-01-31','2028-02-29'],
    ['monthly','2026-12-31','2026-12-31','2027-01-31'],
    ['weekly','2026-11-01','2026-11-10','2026-11-17'],
    ['monthly','2027-01-31','2027-02-10','2027-03-31'],
    ['monthly','2025-01-31','2027-02-10','2027-03-31'],
    ['daily','2026-11-15','2026-11-10','2026-11-16']
  ];
  for (const [freq,due,today,expected] of cycles) await run(`${freq} ${due} completed ${today} -> ${expected}`, async page => {
    await complete(page,'repeat');
    assert.equal((await saved(page)).tasks[0].nextRepeat, expected);
    assert.equal((await saved(page)).completedHistory.length, 1);
    await page.reload();
    assert.equal((await saved(page)).completedHistory.length, 1);
    await atDate(page,expected);
    const state = await saved(page);
    assert.equal(state.tasks[0].done, false);
    assert.equal(state.tasks[0].due, expected);
    assert.equal(state.completedHistory.length, 1);
  }, { now:today+'T12:00:00+09:00',seed:{tasks:[task('repeat',{due,repeatEnabled:true,repeatFrequency:freq,repeatAnchorDay:Number(due.slice(-2))})]} });

  for (const due of ['', '2027-01-31']) await run(`monthly anchor survives February (${due || 'no due'})`, async page => {
    await complete(page,'repeat');
    await atDate(page,'2027-02-28');
    await complete(page,'repeat');
    assert.equal((await saved(page)).tasks[0].nextRepeat,'2027-03-31');
    await atDate(page,'2027-03-31');
    await complete(page,'repeat');
    assert.equal((await saved(page)).tasks[0].nextRepeat,'2027-04-30');
    assert.equal((await saved(page)).completedHistory.length,3);
    await records(page);
    await page.locator('[data-restore]').click();
    assert.equal((await saved(page)).completedHistory.length,2,'Undo removes only the current occurrence');
  },{now:'2027-01-31T12:00:00+09:00',seed:{tasks:[task('repeat',{due,repeatEnabled:true,repeatFrequency:'monthly'})]}});

  await run('editing completed repeat recalculates next date',async page=>{
    await complete(page,'repeat');
    await records(page,'recurring');
    await page.locator('[data-archive-edit]').click();
    await page.locator('#taskDue').fill('2026-11-12');
    await page.locator('#taskRepeatFrequency').selectOption('weekly');
    await tap(page,'#saveTask');
    assert.equal((await saved(page)).tasks[0].nextRepeat,'2026-11-19');
    await records(page,'recurring');
    await page.locator('[data-archive-edit]').click();
    await page.locator('#taskRepeat').uncheck();
    await tap(page,'#saveTask');
    assert.equal((await saved(page)).tasks[0].nextRepeat,'');
    assert.equal((await saved(page)).completedHistory.length,1);
  },{seed:{tasks:[task('repeat',{due:'2026-11-10',repeatEnabled:true})]}});

  await run('several missed cycles reopen once without synthetic history',async page=>{
    await complete(page,'repeat');
    await atDate(page,'2027-03-15');
    const state=await saved(page);
    assert.equal(state.tasks[0].done,false);
    assert.equal(state.tasks[0].due,'2026-11-11','Retain first missed deadline until completed');
    assert.equal(state.completedHistory.length,1);
    await complete(page,'repeat');
    assert.equal((await saved(page)).tasks[0].nextRepeat,'2027-03-16');
    assert.equal((await saved(page)).completedHistory.length,2);
  },{seed:{tasks:[task('repeat',{due:'2026-11-10',repeatEnabled:true})]}});

  await run('daily recurrence across US daylight saving boundary',async page=>{
    await complete(page,'repeat');
    assert.equal((await saved(page)).tasks[0].nextRepeat,'2027-03-14');
  },{timezoneId:'America/New_York',now:'2027-03-13T12:00:00-05:00',seed:{tasks:[task('repeat',{due:'2027-03-06',repeatEnabled:true})]}});

  await run('legacy completion migration / reload idempotence',async page=>{
    assert.equal((await saved(page)).completedHistory.length,1);
    await page.reload(); await page.reload();
    assert.equal((await saved(page)).completedHistory.length,1);
    await records(page);
    await page.locator('[data-restore]').click();
    assert.equal((await saved(page)).completedHistory.length,0);
  },{seed:{tasks:[task('old-done',{done:true})]}});

  await run('missing current history migrated despite older occurrence',async page=>{
    assert.equal((await saved(page)).completedHistory.length,2);
    await page.reload();
    assert.equal((await saved(page)).completedHistory.length,2);
  },{seed:{tasks:[task('repeat',{done:true,completedAt:200})],completedHistory:[{id:'h',taskId:'repeat',title:'repeat',quad:0,at:100}]}});

  await run('delete recurring completed task retains history; undo no duplication',async page=>{
    await complete(page,'repeat');
    await records(page,'recurring');
    await page.locator('[data-archive-edit]').click();
    await tap(page,'#deleteTask');
    assert.equal((await saved(page)).completedHistory.length,1);
    await tap(page,'#undoButton');
    await page.reload();
    assert.equal((await saved(page)).tasks.length,1);
    assert.equal((await saved(page)).completedHistory.length,1);
  },{seed:{tasks:[task('repeat',{repeatEnabled:true})]}});

  for(const mode of ['unavailable','quota','read-denied']) await run(`storage ${mode}: add/edit/delete/undo/settings warnings`,async page=>{
    await add(page,'temporary');
    assert.match(await page.locator('#toastText').textContent(),/一時|未保存|上書き/);
    await row(page,'temporary').locator('.task-main').click();
    await page.locator('#taskName').fill('temporary edited');
    await tap(page,'#saveTask');
    assert.doesNotMatch(await page.locator('#toastText').textContent(),/保存しました/);
    await row(page,'temporary edited').locator('.task-main').click();
    await tap(page,'#deleteTask');
    assert.match(await page.locator('#toastText').textContent(),/一時|未保存|上書き/);
    await tap(page,'#undoButton');
    assert.equal(await row(page,'temporary edited').count(),1);
    assert.equal(await page.locator('#toast').isVisible(),true);
    await tap(page,'#settingsBtn');
    assert.equal(await page.locator('#storageStatus.warning').count(),1);
    await page.locator('#wallpaperEnabled').check();
    assert.match(await page.locator('#toastText').textContent(),/一時|未保存|上書き/,'Wallpaper notice must not conceal save failure');
    await page.reload();
    assert.equal(await row(page,'temporary edited').count(),0);
  },{mode});

  for(const [label,raw] of [
    ['broken JSON','{"broken":'],
    ['null history',JSON.stringify({tasks:[task('a',{done:true})],completedHistory:[null]})],
    ['invalid root',JSON.stringify({tasks:'bad'})],
    ['duplicate ids',JSON.stringify({tasks:[task('a'),task('a')]})],
    ['fractional quadrant',JSON.stringify({tasks:[task('a',{quad:1.5})]})]
  ]) await run(`storage recovery preserves original: ${label}`,async page=>{
    assert.equal(await page.locator('.quad').count(),4);
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw);
    await add(page,'do not overwrite original');
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw);
    assert.match(await page.locator('#toastText').textContent(),/上書き/);
  },{seed:raw});

  await run('invalid preferences fall back safely, retaining tasks',async page=>{
    assert.equal(await row(page,'retained').count(),1);
    assert.equal(await page.locator('html').getAttribute('lang'),'ja');
  },{seed:{tasks:[task('retained')],lang:'invalid',theme:'unknown',bg:'unknown'}});

  await run('stale second tab cannot overwrite newer saved data',async(page,f)=>{
    const second=await f.context.newPage();
    await second.goto(baseURL);
    await add(page,'newer saved');
    await add(second,'stale change');
    const data=await saved(page);
    assert.deepEqual(data.tasks.map(t=>t.title),['newer saved']);
    assert.match(await second.locator('#toastText').textContent(),/別の画面/);
  });

  await run('language / dark / font size / wallpaper setting persist',async page=>{
    await tap(page,'#settingsBtn');
    await page.locator('[data-lang="en"]').click();
    await page.locator('[data-theme="dark"]').click();
    await page.locator('[data-size="large"]').click();
    await page.locator('#wallpaperEnabled').check();
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('lang'),'en');
    assert.equal(await page.locator('body.dark').count(),1);
    await tap(page,'#settingsBtn');
    assert.equal(await page.locator('#settingsTitle').textContent(),'Settings');
    assert.equal(await page.locator('#wallpaperEnabled').isChecked(),true);
    assert.equal((await saved(page)).fontSize,'large');
    await page.locator('[data-lang="ja"]').click();
    await tap(page,'#closeSettings');
    await noOverflow(page);
  },{size:[320,568]});

  for(const protocol of ['http','file']) for(const [bg,rgb] of [['cream',[250,248,242]],['white',[255,255,255]],['lavender',[233,231,252]],['slate',[39,52,72]]]) await run(`${protocol} wallpaper ${bg}: live color / preview / PNG / privacy`,async page=>{
    await page.evaluate(()=>{
      window.drawnText=[];
      const original=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(str,...args){window.drawnText.push(str);return original.call(this,str,...args)};
    });
    await tap(page,'#settingsBtn');
    await page.locator(`[data-bg="${bg}"]`).click();
    await page.waitForFunction(expected=>getComputedStyle(document.getElementById('miniWallpaper')).backgroundColor===expected,`rgb(${rgb.join(', ')})`);
    const mini=await page.locator('#miniWallpaper').evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.equal(mini,`rgb(${rgb.join(', ')})`);
    await tap(page,'#settingsPreview');
    const dims=await page.locator('#previewOverlay .dialog').evaluate(el=>({scroll:el.scrollWidth,width:el.clientWidth}));
    assert.ok(dims.scroll<=dims.width,JSON.stringify(dims));
    const preview=await page.locator('#wallpaperImage').evaluate(el=>el.style.backgroundImage.slice(5,-2));
    const pixels=await page.evaluate(async data=>{
      const img=new Image();img.src=data;await img.decode();
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
      return {width:c.width,height:c.height,pixel:[...ctx.getImageData(0,0,1,1).data]};
    },preview);
    assert.deepEqual(pixels,{width:1080,height:2400,pixel:[...rgb,255]});
    const text=await page.evaluate(()=>window.drawnText);
    assert.ok(text.includes('visible task'));
    assert.ok(!text.includes('PRIVATE SECRET')&&!text.includes('DONE SECRET'));
    const pending=page.waitForEvent('download');
    await tap(page,'#downloadWallpaper');
    const download=await pending;
    assert.equal(download.suggestedFilename(),'TaskQuad-Lock-Screen.png');
    const png=await fs.readFile(await download.path());
    assert.equal(png.toString('base64'),preview.split(',')[1],'Downloaded PNG matches preview exactly');
    assert.equal(png.readUInt32BE(16),1080);assert.equal(png.readUInt32BE(20),2400);
    await page.reload();assert.equal((await saved(page)).bg,bg);
  },{protocol,size:[320,568],seed:{tasks:[task('visible',{title:'visible task'}),task('private',{title:'PRIVATE SECRET',private:true}),task('done',{title:'DONE SECRET',done:true})]}});

  await run('legacy no-due monthly anchor recovered before reopening',async page=>{
    await complete(page,'legacy');
    assert.equal((await saved(page)).tasks[0].nextRepeat,'2027-03-31');
    assert.equal((await saved(page)).completedHistory.length,2);
  },{now:'2027-02-28T12:00:00+09:00',seed:{tasks:[task('legacy',{done:true,repeatEnabled:true,repeatFrequency:'monthly',nextRepeat:'2027-02-28',completedAt:Date.parse('2027-01-31T12:00:00+09:00')})]}});

  await run('real browser quota exhaustion preserves last saved data',async page=>{
    await page.evaluate(()=>{
      let low=0,high=8*1024*1024;
      while(low+1<high){const mid=Math.floor((low+high)/2);try{localStorage.setItem('review-filler','x'.repeat(mid));low=mid}catch(e){if(e.name!=='QuotaExceededError')throw e;high=mid}}
    });
    await add(page,'quota task',{memo:'memo'.repeat(150)});
    assert.match(await page.locator('#toastText').textContent(),/容量/);
    assert.equal((await saved(page)).tasks.length,0);
    assert.equal(await row(page,'quota task').count(),1);
    await page.reload();
    assert.equal(await row(page,'quota task').count(),0);
  });

  await run('desktop drag and drop changes quadrant and persists',async page=>{
    await page.locator('[data-dragid="drag"]').dragTo(page.locator('[data-q="2"]'));
    assert.equal((await saved(page)).tasks[0].quad,2);
    await page.reload();assert.equal(await page.locator('[data-q="2"] .task').count(),1);
  },{size:[1366,768],seed:{tasks:[task('drag')]}});

  await run('100 history entries scroll and oldest completion can be undone',async page=>{
    await records(page);
    assert.equal(await page.locator('.archive-item').count(),100);
    await page.locator('.archive-item').last().locator('[data-restore]').click();
    assert.equal((await saved(page)).completedHistory.length,99);
    assert.equal((await saved(page)).tasks[0].done,false);
  },{size:[320,568],seed:{tasks:Array.from({length:100},(_,i)=>task('done-'+i,{done:true,completedAt:i+1})),completedHistory:Array.from({length:100},(_,i)=>({id:'h'+i,taskId:'done-'+i,title:'done-'+i,quad:0,at:i+1}))}});

  await run('100 tasks scroll independently and last task remains editable',async page=>{
    await noOverflow(page);
    const last=row(page,'task-99');
    await last.locator('.task-main').click();
    await page.locator('#taskName').fill('last edited');
    await tap(page,'#saveTask');
    assert.equal((await saved(page)).tasks[99].title,'last edited');
    const layout=await page.locator('#tasks0').evaluate(el=>({scroll:el.scrollHeight,height:el.clientHeight}));
    assert.ok(layout.scroll>layout.height);
    await tap(page,'[data-add="0"]');await tap(page,'#cancelTask');
    await noOverflow(page);
  },{size:[320,568],seed:{tasks:Array.from({length:100},(_,i)=>task('task-'+i,{created:i}))}});

  await run('XSS title / memo / history remain text',async page=>{
    const attack='"><img src=x onerror="window.xss=1"> <svg/onload=window.xss=1>';
    await add(page,attack,{memo:'<script>window.xss=1</script>'});
    assert.equal(await page.locator('.task-title').textContent(),attack);
    assert.equal(await page.locator('#matrix img,#matrix svg').count(),0);
    await complete(page,attack);
    await records(page);
    assert.equal(await page.locator('.archive-title').textContent(),attack);
    assert.equal(await page.locator('#listView img,#listView svg').count(),0);
    assert.equal(await page.evaluate(()=>window.xss),undefined);
  });

  await run('modal focus trap / Escape / backdrop / cancelled edit',async page=>{
    await add(page,'keep');
    await row(page,'keep').locator('.task-main').click();
    await page.locator('#taskName').fill('cancelled');
    await page.locator('#saveTask').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'closeTask');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'saveTask');
    await page.keyboard.press('Escape');
    assert.equal(await row(page,'keep').count(),1);
    await tap(page,'#settingsBtn');
    await page.locator('#settingsOverlay').click({position:{x:2,y:2}});
    assert.equal(await page.locator('#settingsOverlay').isVisible(),false);
    assert.equal(await page.locator('#app').evaluate(el=>el.inert),false);
  });

  for(const protocol of ['http','file']) for(const lang of ['ja','en']) await run(`completion undo ${protocol} ${lang}: touch / repeat history / reload`,async page=>{
    await complete(page,'undo me');
    assert.equal(await page.locator('#toastText').textContent(),lang==='ja'?'タスクを完了しました':'Task completed');
    assert.equal(await page.locator('#undoButton').isVisible(),true);
    const notice=await page.locator('#toast').boundingBox();
    assert.ok(notice.x>=0&&notice.x+notice.width<=320,'Notification stays inside the mobile viewport');
    assert.ok((await page.locator('#undoButton').boundingBox()).height>=44,'Undo has a tappable target');
    assert.equal((await saved(page)).tasks[0].nextRepeat,'2026-12-10');
    assert.equal((await saved(page)).completedHistory.length,2);
    if(protocol==='http'&&lang==='ja')await page.screenshot({path:path.join(out,'completion-undo-mobile.png')});
    await tap(page,'#undoButton');
    assert.equal(await row(page,'undo me').count(),1);
    assert.equal(await page.locator('#toast').isVisible(),false);
    const data=await saved(page);
    assert.equal(data.tasks[0].done,false);assert.equal(data.tasks[0].nextRepeat,'');
    assert.equal(data.tasks[0].due,'2026-11-10');assert.equal(data.tasks[0].completedAt,null);
    assert.deepEqual(data.completedHistory.map(h=>h.id),['earlier-history']);
    await page.reload();
    assert.equal(await row(page,'undo me').count(),1);
    assert.equal((await saved(page)).completedHistory.length,1);
    await noOverflow(page);
  },{protocol,size:[320,568],seed:{lang,tasks:[task('undo me',{repeatEnabled:true,repeatFrequency:'monthly',due:'2026-11-10',repeatAnchorDay:10})],completedHistory:[{id:'earlier-history',taskId:'undo me',title:'undo me',quad:0,at:1}]}});

  await run('completion undo targets the most recent completion only',async page=>{
    await complete(page,'first');await complete(page,'second');
    assert.equal(await page.locator('#undoButton').isVisible(),true);
    await tap(page,'#undoButton');
    const data=await saved(page);
    assert.equal(data.tasks.find(t=>t.id==='first').done,true);
    assert.equal(data.tasks.find(t=>t.id==='second').done,false);
    assert.deepEqual(data.completedHistory.map(h=>h.taskId),['first']);
  },{seed:{tasks:[task('first'),task('second')]}});

  await run('completion undo and deletion: last deletion restores its task',async page=>{
    await complete(page,'first');
    await row(page,'second').locator('.task-main').click();await tap(page,'#deleteTask');
    await tap(page,'#undoButton');
    const data=await saved(page);
    assert.equal(data.tasks.length,2);
    assert.equal(data.tasks.find(t=>t.id==='first').done,true);
    assert.equal(data.tasks.find(t=>t.id==='second').done,false);
    assert.deepEqual(data.completedHistory.map(h=>h.taskId),['first']);
  },{seed:{tasks:[task('first'),task('second')]}});

  await run('completion undo after deletion does not restore the deleted task',async page=>{
    await row(page,'first').locator('.task-main').click();await tap(page,'#deleteTask');
    await complete(page,'second');
    assert.equal(await page.locator('#undoButton').isVisible(),true);
    await tap(page,'#undoButton');
    const data=await saved(page);
    assert.deepEqual(data.tasks.map(t=>t.id),['second']);
    assert.equal(data.tasks[0].done,false);assert.equal(data.completedHistory.length,0);
  },{seed:{tasks:[task('first'),task('second')]}});

  await run('completion undo works from the recurring list',async page=>{
    await records(page,'recurring');
    await page.locator('[data-archive-check]').click();
    assert.equal(await page.locator('#undoButton').isVisible(),true);
    await tap(page,'#undoButton');
    assert.equal(await page.locator('[data-archive-check]').isChecked(),false);
    assert.equal((await saved(page)).completedHistory.length,0);
  },{seed:{tasks:[task('repeat',{repeatEnabled:true})]}});

  await run('completion undo notification expires without changing completion',async page=>{
    await complete(page,'first');assert.equal(await page.locator('#toast').isVisible(),true);
    await page.clock.runFor(6600);
    assert.equal(await page.locator('#toast').isVisible(),false);
    assert.equal((await saved(page)).tasks[0].done,true);
    assert.equal((await saved(page)).completedHistory.length,1);
  },{seed:{tasks:[task('first')]}});

  await run('completion undo preserves quota warning while restoring temporary task',async page=>{
    await complete(page,'first');
    assert.match(await page.locator('#toastText').textContent(),/容量/);
    assert.equal(await page.locator('#undoButton').isVisible(),true);
    await tap(page,'#undoButton');
    assert.equal(await row(page,'first').count(),1);
    assert.equal(await page.locator('#toast').isVisible(),true);
    assert.match(await page.locator('#toastText').textContent(),/容量/);
    const data=await saved(page);assert.equal(data.tasks[0].done,false);assert.equal(data.completedHistory.length,0);
  },{mode:'quota',seed:{tasks:[task('first')],completedHistory:[]}});

  const summary={ browser:browser.version(), html:path.relative(root,htmlPath), passed:results.filter(r=>r.pass).length, failed:results.filter(r=>!r.pass).length, results };
  await fs.writeFile(path.join(out,process.env.REVIEW_REPORT||'latest.json'),JSON.stringify(summary,null,2));
  console.log(`RESULT ${summary.passed} passed / ${summary.failed} failed`);
  process.exitCode=summary.failed?1:0;
})().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
  if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));
});
