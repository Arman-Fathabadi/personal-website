const pw=require('@playwright/test');(async()=>{const [,,name,w,h]=process.argv;const phone=+w<500;const b=await pw[name].launch();
const c=await b.newContext(phone?{...pw.devices['iPhone 15'],defaultBrowserType:undefined}:{viewport:{width:+w,height:+h}});const p=await c.newPage();
p.on('console',m=>['error','warning'].includes(m.type())&&console.log(m.type(),m.text().slice(0,300)));p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://localhost:4180/');const t=Date.now();const ok=await p.waitForSelector('[class*=Film_ready]',{state:'attached',timeout:60000}).then(()=>1,()=>0);
console.log(name,w,'ready',ok,Date.now()-t,'ms','gpu',await p.evaluate(()=>[!!navigator.gpu,document.createElement('canvas').getContext('webgl2')?.getParameter(37446)].join(' ')));
for(const s of [0,1,2,3,4,5,6,7]){await p.evaluate(s=>scrollTo(0,document.querySelector(`[data-stop="${s}"]`).offsetTop+(s===6?600:0)),s);await p.waitForTimeout(2500);await p.waitForFunction(()=>!document.querySelector('[data-late]'),null,{timeout:20000}).catch(()=>console.log('late',s));await p.waitForTimeout(1200);await p.screenshot({path:`look/${name}-${w}-${s}.png`,scale:'css'})}
await p.goto('http://localhost:4180/projects/preptime/');await p.waitForTimeout(4000);await p.screenshot({path:`look/${name}-${w}-p.png`,scale:'css'});
await b.close()})()
