// პარტიის ანალიზი: eval bar, სვლების კლასიფიკაცია, სიზუსტე
(()=>{
const CL={brilliant:['!!','#1baca6','ბრილიანტი'],great:['!','#5c8bb0','შესანიშნავი (Great)'],best:['★','#81b64c','საუკეთესო'],excellent:['👍','#81b64c','ძალიან კარგი'],good:['✓','#95a96a','კარგი'],book:['📖','#a88865','თეორია'],forced:['→','#8b8987','იძულებითი'],inacc:['?!','#f7c045','უზუსტობა'],mistake:['?','#e6912c','შეცდომა'],miss:['✗','#ff7769','გაშვებული შანსი'],blunder:['??','#fa412d','უხეში შეცდომა']};
const SVG={best:'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z',excellent:'M3 10h4v10H3zM9 20V10l4-7c2 0 2.6 1.600 2 3.500L14 9h5c1.500 0 2.300 1.200 2 2.500l-2 7c-.300 1-1 1.500-2 1.500z',book:'M3 5c3-1.500 6-1 8 .800V20c-2-1.500-5-2-8-.800zM21 5c-3-1.500-6-1-8 .800V20c2-1.500 5-2 8-.800z'};
const badge=(k,cls='ic')=>`<span class="${cls}" style="background:${CL[k][1]}">${SVG[k]?`<svg viewBox="0 0 24 24"><path fill="#fff" d="${SVG[k]}"/></svg>`:CL[k][0]}</span>`;
const BOOK=`e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7|ესპანური
e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6|იტალიური
e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3|ორი მხედრის დაცვა
e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4|შოტლანდიური
e2e4 e7e5 g1f3 g8f6 f3e5 d7d6|პეტროვის დაცვა
e2e4 e7e5 b1c3 g8f6|ვენის პარტია
e2e4 e7e5 f2f4 e5f4|მეფის გამბიტი
e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6|სიცილიური, ნაიდორფი
e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4|სიცილიური დაცვა
e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4|სიცილიური დაცვა
e2e4 c7c5 b1c3 b8c6|დახურული სიცილიური
e2e4 e7e6 d2d4 d7d5 b1c3 g8f6|ფრანგული დაცვა
e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4|კარო-კანი
e2e4 d7d5 e4d5 d8d5 b1c3|სკანდინავიური
e2e4 d7d6 d2d4 g8f6 b1c3 g7g6|პირცის დაცვა
d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7|ლაზიერის გამბიტი
d2d4 d7d5 c2c4 c7c6 g1f3 g8f6|სლავური დაცვა
d2d4 d7d5 c2c4 d5c4 g1f3 g8f6|მიღებული ლაზიერის გამბიტი
d2d4 d7d5 g1f3 g8f6 c1f4|ლონდონის სისტემა
d2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6|ძველინდური
d2d4 g8f6 c2c4 g7g6 b1c3 d7d5|გრიუნფელდი
d2d4 g8f6 c2c4 e7e6 b1c3 f8b4|ნიმცოვიჩის დაცვა
d2d4 g8f6 c2c4 e7e6 g1f3 b7b6|ლაზიერის ინდური
c2c4 e7e5 b1c3 g8f6|ინგლისური
g1f3 d7d5 g2g3 g8f6|რეტის დებიუტი`.split('\n').map(l=>l.split('|'));
const css=document.createElement('style');css.textContent=`#bwrap{display:flex;gap:6px;justify-content:center;align-items:center}#bdw{position:relative;display:flex}
#eval{display:none;width:20px;align-self:stretch;background:#403d39;border-radius:4px;position:relative;overflow:hidden}#eval i{position:absolute;left:0;right:0;background:#f4f4f4;transition:height .3s}#eval b{position:absolute;left:0;right:0;z-index:1;font:700 8px system-ui;text-align:center}
body.rv{--bs:min(calc(94vw - 26px),calc(100vh - 240px),640px)}body.rv #bw{width:calc(var(--bs) + 26px)}body.rv #eval{display:block}body.rv #st{display:none}body.rv #side{height:auto}body.rv #mv{max-height:130px;flex:none}
@media(min-width:900px){body.rv{--bs:min(calc(100vh - 170px),640px,calc(100vw - 410px))}body.rv #side{width:340px;height:calc(var(--bs) + 72px);overflow-y:auto}}
body.rv #side>*{flex:none}body.rv #side>.bt:has(select),body.rv #cc,body.rv #rs{display:none!important}
.ic,.mi{display:inline-flex;flex:none;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;color:#fff;font:800 12px/1 system-ui;letter-spacing:-.5px}.mi{width:17px;height:17px;font-size:9px}
.ic svg,.mi svg,.bdg svg{width:68%;height:68%}body.rv #mv span[data-i]{display:flex;align-items:center;justify-content:space-between;min-height:22px}
.acc{display:grid;grid-template-columns:1fr 1fr;gap:8px;text-align:center}.acc div{border-radius:8px;padding:8px;background:#f1f1f1;color:#222}.acc div+div{background:#1f1d1b;color:#fff}.acc b{display:block;font-size:26px}.acc small{opacity:.7}
.coach{background:#ffffff0f;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px;min-height:72px}.coach>div:first-child{display:flex;align-items:center;gap:8px}.coach em{margin-left:auto;font-style:normal;font-weight:700;background:#0005;border-radius:5px;padding:3px 7px}
.cnt{background:#00000026;border-radius:8px;padding:4px 0}.cnt>div{display:grid;grid-template-columns:56px 1fr 56px;align-items:center;min-height:30px;text-align:center;font-weight:700}.cnt p{margin:0;display:flex;align-items:center;gap:8px;justify-content:flex-start;width:190px;justify-self:center;text-align:left;font-weight:500}.cnt .z{opacity:.3}
#arr{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5}
.sq span.bdg{position:absolute;top:1px;right:1px;width:42%;border:2px solid #fff;box-shadow:0 2px 5px #0008;aspect-ratio:1;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font:800 calc(var(--bs)/var(--n,8)*.2) system-ui;z-index:6}
#rvp{display:none;flex-direction:column;gap:8px;font-size:14px}#rvp table{width:100%;border-collapse:collapse;text-align:center}#rvp td:nth-child(2){text-align:left}#rvp svg.gr{width:100%;height:70px;background:#403d39;border-radius:6px;cursor:pointer}`;document.head.append(css);
const bd=$('bd'),wrap=document.createElement('div');wrap.id='bwrap';bd.before(wrap);
wrap.innerHTML='<div id="eval"><i></i><b></b></div><div id="bdw"></div>';wrap.lastChild.append(bd);
$('mv').insertAdjacentHTML('beforebegin','<div id="rvp"></div>');
$('nv').insertAdjacentHTML('afterend','<div class="bt"><button id="rvb" class="pr" onclick="RV.start()">📊 პარტიის ანალიზი</button></div>');

const uci=m=>sqn(m.f)+sqn(m.t)+(m.pr||'').toLowerCase();
const clone=Q=>({b:Q.b.slice(),t:Q.t,cr:Q.cr,ep:Q.ep,u:[]});
const winp=s=>s.mate!=null?(s.mate>0?1:0):1/(1+Math.exp(-.00368208*s.cp));
const label=(e)=>e.end||(e.mate!=null?'M'+Math.abs(e.mate):(e.cp>0?'+':'')+(e.cp/100).toFixed(1));
function sanOf(Q,m){const a=P,b=legalM;P=clone(Q);legalM=legal(P);const s=san(m);P=a;legalM=b;return s}
function fen(Q,half,n){let r=[];for(let i=0;i<8;i++){let s='',e=0;for(const c of Q.b.slice(i*8,i*8+8)){if(!c){e++;continue}s+=(e||'')+c;e=0}r.push(s+(e||''))}
 return `${r.join('/')} ${Q.t} ${['K','Q','k','q'].filter((_,i)=>Q.cr&1<<i).join('')||'-'} ${Q.ep<0?'-':sqn(Q.ep)} ${half} ${(n>>1)+1}`}

// ძრავი: Stockfish (კლასიკა), სხვა შემთხვევაში ჩაშენებული ძრავი Worker-ში
function stockfish(depth){return new Promise((ok,no)=>{let w,done,L=[];try{w=new Worker('stockfish.js')}catch(e){return no(e)}
 const t=setTimeout(()=>{w.terminate();no()},30000);w.onerror=()=>{clearTimeout(t);w.terminate();no()};
 w.onmessage=e=>{const s=String(e.data);
  if(s==='uciok'){clearTimeout(t);w.postMessage('setoption name MultiPV value 2');ok({name:'Stockfish 17.1 lite',stop:()=>w.terminate(),run:q=>new Promise(r=>{done=r;L=[];w.postMessage('position fen '+q.fen);w.postMessage('go depth '+depth+' movetime 4000')})})}
  const m=s.match(/multipv (\d+) score (cp|mate) (-?\d+)(?!.*bound).* pv (.+)/);
  if(m)L[m[1]-1]={[m[2]]:+m[3],move:m[4].split(' ')[0]};
  if(s.startsWith('bestmove')&&done)done(L)};
 w.postMessage('uci')})}
function builtin(){const src=[...document.scripts].map(s=>s.textContent).find(s=>s.includes('//ENGINE')).split('//ENGINE')[1].split('//END')[0];
 const code=src+`;onmessage=e=>{const{v,pos,ms}=e.data,Q=parse(v);Object.assign(Q,pos);const M=legal(Q);let out=[];nodes=0;deadline=Date.now()+ms;
 try{for(let d=1;d<=7;d++){const R=[];let a=-1e9,b2=-1e9,b1=-1e9;for(const m of M){make(Q,m);const s=-nm(Q,d-1,-1e9,-b2,1);unmake(Q);m.v=s;R.push({s,m});if(s>b1){b2=b1;b1=s}else if(s>b2)b2=s}
  R.sort((x,y)=>y.s-x.s);M.sort((x,y)=>y.v-x.v);out=R.slice(0,2);if(d===1)deadline=Date.now()+ms}}catch(x){}
 postMessage(out)}`;
 const w=new Worker(URL.createObjectURL(new Blob([code],{type:'text/javascript'})));
 return{name:'ჩაშენებული ძრავი (ნაკლებად ზუსტი)',stop:()=>w.terminate(),run:q=>new Promise(r=>{w.onmessage=e=>r(e.data.map(({s,m})=>Math.abs(s)>29000?{mate:(s>0?1:-1)*Math.ceil((30000-Math.abs(s))/2),move:uci(m)}:{cp:s,move:uci(m)}));w.postMessage({v:q.v,pos:q.pos,ms:900})})}}

// რამდენ მასალას იგებს სვლის მქონე მხარე s უჯრაზე გაცვლებით
function see(Q,s){if(!Q.b[s])return 0;const c=legal(Q).filter(m=>m.t===s).sort((a,b)=>(V[Q.b[a.f].toUpperCase()]||0)-(V[Q.b[b.f].toUpperCase()]||0));
 if(!c.length)return 0;const val=V[Q.b[s].toUpperCase()];make(Q,c[0]);const g=Math.max(0,val-see(Q,s));unmake(Q);return g}
function isSac(Q,m){const got=V[(Q.b[m.t]||'.').toUpperCase()]||0,A=clone(Q);make(A,m);
 return A.b.some((c,s)=>{if(!c||col(c)!==Q.t||'PKpk'.includes(c)||see(A,s)-got<170)return false;
  if(s===m.t)return true;const B=clone(Q);B.t=opp(Q.t);B.ep=-1;if(!see(B,s))return true;
  return legal(Q).some(x=>{if(x.f!==s)return false;const C=clone(Q);make(C,x);return !see(C,x.t)})})}

function classify(i,R){const x=R.mv[i],E=R.ev,w=x.Q.t==='w',side=e=>w?e:1-e,L=x.lines,sc=s=>winp(s);
 const best=L[0]?sc(L[0]):side(E[i+1].w),after=side(E[i+1].w),isBest=L[0]&&L[0].move===uci(x.m),loss=isBest?0:Math.max(0,best-after);
 x.loss=loss;x.acc=Math.max(0,Math.min(100,103.1668*Math.exp(-4.354*loss)-3.1669));
 if(x.n===1)return'forced';
 if(x.book&&loss<.05)return'book';
 const second=L[1]?sc(L[1]):null;
 if(loss<=.02&&after>=.45&&(second===null||(isBest?second:best)<.95)&&isSac(x.Q,x.m))return'brilliant';
 const recap=i&&R.mv[i-1].cap&&R.mv[i-1].m.t===x.m.t;
 if(isBest&&second!==null&&best-second>=.1&&best>=.4&&second<.9&&!recap&&!(x.cap&&see(clone(x.Q),x.m.t)>=300))return'great';
 if(isBest)return'best';
 if(loss>.02&&L[0]&&L[0].mate>0&&E[i+1].mate==null)return'miss';
 if(loss>=.1&&i&&R.mv[i-1].loss>=.1&&after>=side(E[i-1].w)-.05)return'miss';
 return loss<=.02?'excellent':loss<=.05?'good':loss<=.1?'inacc':loss<=.2?'mistake':'blunder'}

async function start(){const g=G;if(!g||!g.over||!hist.length)return;g.rv=true;g.vi=0;
 if(g.rev){render();return}if(g.busyRv){render();return}g.busyRv=true;g.prog='ძრავი იტვირთება…';render();
 const Q=parse(g.v),mv=[],played=[];let half=0,opening='';
 for(let i=0;i<g.lm.length;i++){const{f,t}=g.lm[i],p=Q.b[f].toUpperCase(),a=g.sn[i+1][t].toUpperCase(),pr=p==='P'&&a!=='P'?a:'',all=legal(Q),m=all.find(q=>q.f===f&&q.t===t&&(q.pr||'')===pr);
  const x={Q:clone(Q),m,n:all.length,half,cap:!!Q.b[t]||m.ex==='ep'};played.push(uci(m));
  if(g.v.k==='classic'){const hit=BOOK.find(([l])=>(l+' ').startsWith(played.join(' ')+' '));if(hit){x.book=true;opening=hit[1]}}
  half=p==='P'||x.cap?0:half+1;make(Q,m);mv.push(x)}
 const last={Q:clone(Q),half};let eng;
 try{eng=g.v.k==='classic'?await stockfish(15):builtin()}catch(e){eng=builtin()}
 const R={mv,ev:[],name:eng.name,opening};
 for(let i=0;i<=mv.length;i++){if(g!==G){eng.stop();return}
  g.prog=`ანალიზი: ${i} / ${mv.length} · ${eng.name}`;paint();
  const x=mv[i]||last,q=x.Q,w=q.t==='w';let e;
  if(!legal(clone(q)).length){const m=att(q,ksq(q),opp(q.t));e={w:m?(w?0:1):.5,end:m?(w?'0-1':'1-0'):'½'}}
  else if(i===mv.length&&g.er&&g.er.res==='d')e={w:.5,end:'½'};
  else{const L=await eng.run({fen:g.v.k==='classic'?fen(q,x.half,i):'',v:g.v,pos:{b:q.b,t:q.t,cr:q.cr,ep:q.ep}});x.lines=L;
   const s=L[0],k=w?1:-1;e={w:w?winp(s):1-winp(s),cp:s.cp!=null?s.cp*k:null,mate:s.mate!=null?s.mate*k:null}}
  x.lines=x.lines||[];R.ev.push(e)}
 eng.stop();mv.forEach((x,i)=>x.c=classify(i,R));
 for(const s of['w','b']){const a=mv.filter(x=>x.Q.t===s).map(x=>x.acc);R['acc'+s]=a.length?((a.reduce((p,q)=>p+q,0)/a.length+a.length/a.reduce((p,q)=>p+1/Math.max(q,1),0))/2).toFixed(1):'—'}
 g.rev=R;if(g===G)render()}

const next=()=>{const v=G.vi<0?hist.length:G.vi,i=G.rev.mv.findIndex((x,i)=>i>=v&&['brilliant','great','inacc','mistake','miss','blunder'].includes(x.c));navTo(i<0?hist.length:i+1)};
function paint(){const g=G,on=!!(g&&g.rv),p=$('rvp');document.body.classList.toggle('rv',on);p.style.display=on?'flex':'none';
 $('rvb').style.display=g&&g.over&&hist.length&&!on?'':'none';$('arr')&&$('arr').remove();if(!on)return;
 const R=g.rev;if(!R){p.textContent=g.prog;return}
 const v=g.vi<0?hist.length:g.vi,e=R.ev[v],x=R.mv[v-1],bar=$('eval').children;
 bar[0].style.height=e.w*100+'%';bar[0].style[flip?'top':'bottom']='0';bar[0].style[flip?'bottom':'top']='auto';
 const low=(e.w>=.5)!==flip;bar[1].textContent=label(e);bar[1].style.cssText=low?'bottom:3px':'top:3px';bar[1].style.color=e.w>=.5?'#222':'#fff';
 let h='';
 if(x){const[,c,n]=CL[x.c],el=bd.querySelector(`[data-s="${x.m.t}"]`);
  if(el){el.style.backgroundImage=`linear-gradient(${c}88,${c}88)`;el.insertAdjacentHTML('beforeend',badge(x.c,'bdg'))}
  h+=`<div class="coach"><div>${badge(x.c)}<b style="color:${c}">${hist[v-1]} · ${n}</b><em>${label(e)}</em></div>`;
  const b=x.lines[0];if(b&&b.move!==uci(x.m)){const m=legal(clone(x.Q)).find(m=>uci(m)===b.move);
   if(m){h+=`<div>საუკეთესო იყო <b style="color:#96bc4b">${sanOf(x.Q,m)}</b></div>`;const xy=s=>{let c=s%W,r=s/W|0;if(flip){c=W-1-c;r=H-1-r}return[c+.5,r+.5]},[a,b1]=xy(m.f),[c1,d]=xy(m.t);
    $('bdw').insertAdjacentHTML('beforeend',`<svg id="arr" viewBox="0 0 ${W} ${H}" style="width:${bd.offsetWidth}px;height:${bd.offsetHeight}px"><marker id="ah" viewBox="0 0 4 4" refX="2" refY="2" markerWidth="2.6" markerHeight="2.6" orient="auto"><path d="M0 0L4 2L0 4z" fill="#96bc4b"/></marker><line x1="${a}" y1="${b1}" x2="${c1}" y2="${d}" stroke="#96bc4b" stroke-width=".18" opacity=".9" marker-end="url(#ah)"/></svg>`)}}
  h+='</div>'}
 else h+='<div class="coach"><div><b>პარტიის მიმოხილვა</b></div><div>დაათვალიერე სვლები ისრებით ან დააჭირე გრაფიკს.</div></div>';
 const n=R.ev.length-1;
 h+=`<svg class="gr" viewBox="0 0 ${n} 100" preserveAspectRatio="none"><path fill="#f4f4f4" d="M0 100 ${R.ev.map((e,i)=>`L${i} ${100-e.w*100}`).join(' ')}L${n} 100z"/><path stroke="#81b64c" stroke-width="2" vector-effect="non-scaling-stroke" d="M${v} 0V100"/>${R.mv.map((m,i)=>['brilliant','great','mistake','miss','blunder'].includes(m.c)?`<path stroke="${CL[m.c][1]}" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke" d="M${i+1} ${100-R.ev[i+1].w*100}h.001"/>`:'').join('')}</svg>
 <button class="pr" id="rvn">შემდეგი საკვანძო სვლა</button>${R.opening?`<div>📖 ${R.opening}</div>`:''}
 <div class="acc"><div><small>თეთრის სიზუსტე</small><b>${R.accw}</b></div><div><small>შავის სიზუსტე</small><b>${R.accb}</b></div></div>
 <div class="cnt">${Object.keys(CL).map(k=>{const[,c,nm]=CL[k],num=t=>{const q=R.mv.filter(m=>m.c===k&&m.Q.t===t).length;return`<span class="${q?'':'z'}" style="color:${c}">${q}</span>`};return`<div>${num('w')}<p>${badge(k)}${nm}</p>${num('b')}</div>`}).join('')}</div><small style="color:var(--mu);text-align:center">${R.name}</small>`;
 p.innerHTML=h;$('rvn').onclick=next;
 p.querySelector('.gr').onclick=ev=>{const r=ev.currentTarget.getBoundingClientRect();navTo(Math.round((ev.clientX-r.left)/r.width*n))};
 $('mv').querySelectorAll('[data-i]').forEach(s=>{s.insertAdjacentHTML('beforeend',badge(R.mv[+s.dataset.i].c,'mi'))})}
window.RV={start,paint,fen};
})();
