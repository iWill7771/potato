// 4 კაციანი ჭადრაკის ძრავი (სერვერიც იყენებს და ბრაუზერიც). 0 წითელი, 1 ლურჯი, 2 ყვითელი, 3 მწვანე
(x=>{const N=14,ok=(r,c)=>r>=0&&c>=0&&r<N&&c<N&&!((r<3||r>10)&&(c<3||c>10));
const rot=(r,c,k)=>{while(k--)[r,c]=[c,N-1-r];return[r,c]};
const FW=[[-1,0],[0,1],[1,0],[0,-1]],D=[[-1,-1],[-1,1],[1,-1],[1,1]],O=[[-1,0],[1,0],[0,-1],[0,1]];
const J=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]],VAL={P:1,N:3,B:3,R:5,Q:9,K:0};
function init(){const B=Array(196).fill(null);for(let p=0;p<4;p++)[...'RNBQKBNR'].forEach((t,i)=>{
 for(const[r,u]of[[13,t],[12,'P']]){const[a,b]=rot(r,i+3,p);B[a*N+b]=p+u}});return{B,turn:0,alive:[1,1,1,1],over:null,last:null,n:0}}
function pseudo(B,p){const M=[];for(let s=0;s<196;s++){const x=B[s];if(!x||+x[0]!==p)continue;const t=x[1],r=s/N|0,c=s%N;
 const add=(a,b)=>{if(!ok(a,b))return false;const y=B[a*N+b];if(!y||+y[0]!==p)M.push({f:s,t:a*N+b});return !y};
 if(t==='P'){const[dr,dc]=FW[p],e=(a,b)=>ok(a,b)&&!B[a*N+b];
  if(e(r+dr,c+dc)){M.push({f:s,t:(r+dr)*N+c+dc});if([r===12,c===1,r===1,c===12][p]&&e(r+2*dr,c+2*dc))M.push({f:s,t:(r+2*dr)*N+c+2*dc})}
  for(const k of[-1,1]){const a=r+dr+(dc?k:0),b=c+dc+(dr?k:0),y=ok(a,b)&&B[a*N+b];if(y&&+y[0]!==p)M.push({f:s,t:a*N+b})}}
 else if(t==='N'||t==='K')for(const[a,b]of t==='N'?J:D.concat(O))add(r+a,c+b);
 else for(const[a,b]of t==='B'?D:t==='R'?O:D.concat(O))for(let i=1;add(r+a*i,c+b*i);i++);}
 return M}
const hit=(S,s,p)=>[0,1,2,3].some(q=>q!==p&&S.alive[q]&&pseudo(S.B,q).some(m=>m.t===s));
function legal(S,p){return pseudo(S.B,p).filter(m=>{const y=S.B[m.t];if(y&&y[1]==='K')return false;
 const a=S.B[m.f];S.B[m.t]=a;S.B[m.f]=null;const bad=hit(S,S.B.indexOf(p+'K'),p);S.B[m.f]=a;S.B[m.t]=y;return !bad})}
function apply(S,m){const p=S.turn,a=S.B[m.f],r=m.t/N|0,c=m.t%N;
 S.B[m.t]=a[1]==='P'&&[r<=6,c>=7,r>=7,c<=6][p]?p+'Q':a;S.B[m.f]=null;S.last=m;S.n++;
 for(let i=1;i<=4;i++){const q=(p+i)%4;if(!S.alive[q])continue;
  if(legal(S,q).length){S.turn=q;break}
  S.alive[q]=0;S.B=S.B.map(y=>y&&+y[0]===q?null:y)} // მატი ან პატი: მოთამაშე ვარდება
 const left=[0,1,2,3].filter(q=>S.alive[q]);
 if(left.length===1)S.over={win:left[0]};else if(S.n>=800||S.B.every(y=>!y||y[1]==='K'))S.over={win:-1}}
// ბოტი: ჭამს ძვირფასს, ერიდება დარტყმას, პაიკს წინ სწევს
function bot(S){const p=S.turn;let best,bv=-1e9;for(const m of legal(S,p)){const a=S.B[m.f],y=S.B[m.t];
 const was=hit(S,m.f,p);S.B[m.t]=a;S.B[m.f]=null;
 let v=(y?VAL[y[1]]*10:0)+(was?VAL[a[1]]*7:0)-(hit(S,m.t,p)?VAL[a[1]]*9:0)+(a[1]==='P'?2:0)+Math.random()*4;
 for(let q=0;q<4;q++)if(q!==p&&S.alive[q]&&hit(S,S.B.indexOf(q+'K'),q))v+=3;
 S.B[m.f]=a;S.B[m.t]=y;if(v>bv){bv=v;best=m}}return best}
x.F={N,ok,rot,init,legal,apply,bot}})(typeof module==='object'?module.exports:window);
