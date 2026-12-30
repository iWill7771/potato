// გაშვება: node server.js   (დამოკიდებულებები არ სჭირდება)
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const PORT=process.env.PORT||3000,DB=path.join(__dirname,'ratings.json'),TCS=[60,180,300,600],rooms={};
let pl={};try{pl=JSON.parse(fs.readFileSync(DB,'utf8'))}catch{}
const save=()=>{try{fs.writeFileSync(DB,JSON.stringify(pl))}catch(e){console.log('ratings.json ვერ ჩაიწერა:',e.message)}};
const send=(res,o,c=200)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
const uid=()=>Math.random().toString(36).slice(2,10);
const PK=x=>'p'+String(x||uid()).replace(/\W/g,'').slice(0,40);
const touch=(pid,n)=>{const k=PK(pid),nn=String(n||'').replace(/[<>&"]/g,'').trim().slice(0,16)||'მოთამაშე';
 (pl[k]=pl[k]||{n:nn,r:1000,g:0}).n=nn;save();return k};
const info=(r,c)=>r[c]?{n:pl[r[c+'p']].n,r:pl[r[c+'p']].r}:null;
const state=r=>({moves:r.moves,joined:!!(r.w&&r.b),over:r.over,tc:r.tc,now:Date.now(),p:{w:info(r,'w'),b:info(r,'b')},rd:r.rd||null});
const push=r=>{const d='data: '+JSON.stringify(state(r))+'\n\n';r.cl.forEach(c=>c.write(d))};

// საათი: პირველი ორი სვლა (თითო-თითო) დროში არ ითვლება, შემდეგ მუშაობს მიმდინარე მოთამაშის საათი
function clock(r){const c={w:r.tc*1e3,b:r.tc*1e3},m=r.moves,n=m.length;
 for(let i=2;i<n;i++)c[i%2?'b':'w']-=m[i].ts-m[i-1].ts;
 if(n>=2&&!r.over)c[n%2?'b':'w']-=Date.now()-m[n-1].ts;return c}
function arm(r){clearTimeout(r.tm);const n=r.moves.length;if(r.over||n<2)return;
 r.tm=setTimeout(()=>timeout(r),Math.max(0,clock(r)[n%2?'b':'w'])+30)}
function timeout(r){if(r.over)return;const t=r.moves.length%2?'b':'w';if(clock(r)[t]>0)return arm(r);
 finish(r,t==='w'?'b':'w','დრო ამოიწურა — '+(t==='w'?'შავმა':'თეთრმა')+' გაიმარჯვა')}
// თამაშის დასრულება + Elo რეიტინგი (K=32). იგივე pid-ით ორივე მხარე = ურეიტინგო (ტესტისთვის)
function finish(r,res,msg){if(r.over)return;clearTimeout(r.tm);r.over=msg;
 if(r.w&&r.b&&r.wp!==r.bp&&r.v.k!=='custom'){const a=pl[r.wp],b=pl[r.bp],ea=1/(1+Math.pow(10,(b.r-a.r)/400)),
  sa=res==='w'?1:res==='b'?0:.5,d=Math.round(32*(sa-ea));a.r+=d;b.r-=d;a.g++;b.g++;r.rd={w:d,b:-d};save()}
 push(r)}

function variant(v){if(!v||![v.w,v.h].every(n=>Number.isInteger(n)&&n>=4&&n<=16)||typeof v.s!=='string'||v.s.length!==v.w*v.h||!/^[KQRBNPkqrbnp.]+$/.test(v.s)||v.s.split('K').length!==2||v.s.split('k').length!==2)return null;
 return{k:['classic','mini'].includes(v.k)?v.k:'custom',n:String(v.n||'').replace(/[<>&"]/g,'').slice(0,24),w:v.w,h:v.h,s:v.s}}

// ---------- 4 კაციანი ----------
const {F}=require('./four.js'),q4={};
const state4=r=>({...r.S,started:r.started,seats:r.seats.map(s=>s&&{n:s.n,bot:s.bot})});
const push4=r=>{const d='data: '+JSON.stringify(state4(r))+'\n\n';r.cl.forEach((id,c)=>c.write(d))};
function run4(r){clearTimeout(r.tm);if(!r.started||r.S.over||!r.seats[r.S.turn].bot)return;
 r.tm=setTimeout(()=>{F.apply(r.S,F.bot(r.S));push4(r);run4(r)},700)}
function api4(p,b,res){
 const name=String(b.name||'').replace(/[<>&"]/g,'').trim().slice(0,16)||'მოთამაშე';let code=b.code,r=q4[code];
 if(p==='create'){do code=Math.random().toString(36).slice(2,6).toUpperCase();while(q4[code]||code.length<4);
  r=q4[code]={S:F.init(),seats:[null,null,null,null],cl:new Map(),started:false,t:Date.now()}}
 if(!r)return send(res,{err:'ოთახი ვერ მოიძებნა'});
 const i=r.seats.findIndex(s=>s&&s.id===b.id);
 if(p==='create'||p==='join'){const k=r.seats.indexOf(null);if(r.started||k<0)return send(res,{err:'ოთახი სავსეა ან თამაში დაწყებულია'});
  const id=uid();r.seats[k]={id,n:name};push4(r);return send(res,{code,id,seat:k})}
 if(i<0)return send(res,{err:'?'});
 if(p==='start'&&i===0&&!r.started){r.seats=r.seats.map(s=>s||{n:'ბოტი',bot:true});r.started=true}
 else if(p==='move'&&r.started&&!r.S.over&&r.S.turn===i&&!r.seats[i].bot){
  const m=F.legal(r.S,i).find(m=>m.f===b.f&&m.t===b.t);if(!m)return send(res,{err:'არასწორი სვლა'});F.apply(r.S,m)}
 else if(p==='leave')gone4(r,code,i);
 push4(r);run4(r);send(res,{ok:1});
}
// გასული მოთამაშე: დაწყებამდე ადგილი თავისუფლდება, თამაშში ბოტი ანაცვლებს
function gone4(r,code,i){const s=r.seats[i];if(!s)return;
 if(r.started)s.bot=true;else if(i===0){clearTimeout(r.tm);delete q4[code]}else r.seats[i]=null}

function api(p,b,res){
 if(p==='/api/create'){
  const v=variant(b.v);if(!v)return send(res,{err:'არასწორი შაბლონი'});
  let code;do code=Math.random().toString(36).slice(2,6).toUpperCase();while(rooms[code]||code.length<4);
  const col=b.color==='w'||b.color==='b'?b.color:Math.random()<.5?'w':'b',id=uid(),tc=TCS.includes(+b.tc)?+b.tc:300;
  rooms[code]={moves:[],cl:new Set(),w:null,b:null,wp:null,bp:null,over:null,rd:null,tm:null,v,tc,t:Date.now()};
  rooms[code][col]=id;rooms[code][col+'p']=touch(b.pid,b.name);
  return send(res,{code,id,color:col,tc,v});
 }
 const r=rooms[b.code];if(!r)return send(res,{err:'ოთახი ვერ მოიძებნა'});
 if(p==='/api/join'){
  const col=!r.w?'w':!r.b?'b':null;if(!col)return send(res,{err:'ოთახი სავსეა'});
  const id=uid();r[col]=id;r[col+'p']=touch(b.pid,b.name);push(r);return send(res,{code:b.code,id,color:col,tc:r.tc,v:r.v});
 }
 if(p==='/api/move'){
  const turn=r.moves.length%2?'b':'w';
  if(r[turn]!==b.id||r.over||!(r.w&&r.b))return send(res,{err:'არასწორი სვლა'});
  if(r.moves.length>=2&&clock(r)[turn]<=0){timeout(r);return send(res,{err:'დრო ამოიწურა'})}
  r.moves.push({f:b.f,t:b.t,pr:b.pr||'',ts:Date.now()});arm(r);push(r);return send(res,{ok:1});
 }
 if(p==='/api/resign'){
  const col=r.w===b.id?'w':r.b===b.id?'b':null;
  if(col&&!r.over)finish(r,col==='w'?'b':'w',(col==='w'?'თეთრმა დანებდა — შავმა':'შავმა დანებდა — თეთრმა')+' გაიმარჯვა');
  return send(res,{ok:1});
 }
 // მატი / პატი / ფრე — ამას კლიენტი (ჭადრაკის ძრავი) აფიქსირებს
 if(p==='/api/end'){
  if((r.w===b.id||r.b===b.id)&&r.w&&r.b&&['w','b','d'].includes(b.res))finish(r,b.res,String(b.msg||'').slice(0,80));
  return send(res,{ok:1});
 }
 send(res,{err:'?'},404);
}

http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/api/events4'){
  const code=u.searchParams.get('code'),id=u.searchParams.get('id'),r=q4[code],s=r&&r.seats.find(s=>s&&s.id===id);
  if(!s){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
  s.bot=false;r.cl.set(res,id);push4(r);run4(r);const hb=setInterval(()=>res.write(':\n\n'),20000);
  req.on('close',()=>{r.cl.delete(res);clearInterval(hb);setTimeout(()=>{const i=r.seats.indexOf(s);
   if(i>=0&&![...r.cl.values()].includes(id)){gone4(r,code,i);push4(r);run4(r)}
   if(!r.cl.size){clearTimeout(r.tm);delete q4[code]}},15000)});
  return;
 }
 const f={'/review.js':['review.js','text/javascript'],'/stockfish.js':['stockfish.js','text/javascript'],'/stockfish.wasm':['stockfish.wasm','application/wasm'],'/four':['four.html','text/html'],'/four.js':['four.js','text/javascript']}[u.pathname];
 if(f){if(!fs.existsSync(path.join(__dirname,f[0]))){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':f[1]==='application/wasm'?f[1]:f[1]+'; charset=utf-8'});return res.end(fs.readFileSync(path.join(__dirname,f[0])))}
 const open4=Object.entries(q4).filter(([k,r])=>!r.started&&r.seats.includes(null)).map(([code,r])=>({four:1,code,n:r.seats[0].n,cnt:r.seats.filter(x=>x).length}));
 if(req.method==='GET'&&u.pathname==='/api/rooms')return send(res,open4.concat(Object.entries(rooms).filter(([k,r])=>!(r.w&&r.b)&&!r.over).map(([k,r])=>{const c=r.w?'w':'b',p=pl[r[c+'p']];return{code:k,color:c,tc:r.tc,vn:r.v.n,n:p.n,r:p.r}})));
 if(req.method==='GET'&&u.pathname==='/api/player'){const p=pl[PK(u.searchParams.get('pid'))];return send(res,{r:p?p.r:1000,g:p?p.g:0})}
 if(req.method==='GET'&&u.pathname==='/api/events'){
  const r=rooms[u.searchParams.get('code')];if(!r){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});
  r.cl.add(res);res.write('data: '+JSON.stringify(state(r))+'\n\n');
  const hb=setInterval(()=>res.write(':\n\n'),20000);
  const k=u.searchParams.get('code');
  req.on('close',()=>{r.cl.delete(res);clearInterval(hb);setTimeout(()=>{if(!r.cl.size&&!(r.w&&r.b)&&rooms[k]===r)delete rooms[k]},10000)});
  return;
 }
 if(req.method==='POST'){
  let body='';req.on('data',d=>body+=d);
  req.on('end',()=>{let b={};try{b=JSON.parse(body)||{}}catch{}u.pathname.startsWith('/api4/')?api4(u.pathname.slice(6),b,res):api(u.pathname,b,res)});
  return;
 }
 fs.readFile(path.join(__dirname,'index.html'),(e,d)=>{
  if(e){res.writeHead(500);return res.end('index.html not found')}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(d);
 });
}).listen(PORT,'0.0.0.0',()=>{
 console.log('http://localhost:'+PORT);
 for(const l of Object.values(os.networkInterfaces()))for(const i of l)if(i.family==='IPv4'&&!i.internal)console.log('LAN: http://'+i.address+':'+PORT);
});
setInterval(()=>{for(const k in rooms)if(Date.now()-rooms[k].t>6*36e5&&!rooms[k].cl.size){clearTimeout(rooms[k].tm);delete rooms[k]}},36e5);
