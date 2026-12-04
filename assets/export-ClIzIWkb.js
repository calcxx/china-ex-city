const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./name-BxAiX-My.css"])))=>i.map(i=>d[i]);
import{C as e,O as t,S as n,T as r,_ as i,b as a,c as o,g as s,k as c,l,p as u,v as d}from"./index-An5Y4Lmo.js";var f=`/*
 * 地图的卡片效果：和 UI 卡片同款的硬投影（偏移 3px/5px、不模糊）。页面与导出图共用（export.js 以 ?raw 引入）。
 * 偏移写成「屏幕像素 × --k」，--k 为当前视图每像素对应的 viewBox 单位（map.js 的 setScale 维护），
 * 这样无论放大多少倍，投影在屏幕上都保持同样的距离。
 */
svg { --k: 1; }
.map-shadow, .inset-shadow {
  fill: rgba(0, 0, 0, .12); stroke: none; pointer-events: none;
  transform: translate(calc(var(--k) * 3px), calc(var(--k) * 5px));
}
`,p=2,m=`'CityEx Sans','CityEx Name','CityEx Fallback','PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans CJK SC',sans-serif`,h=`#f3efe6`,g={outer:`#fff`,ink:`#222`,shadow:`rgba(0,0,0,.13)`,margin:22,radius:22,border:4,dx:5,dy:7},_=`
.sea{fill:${h}}
.unit{fill:#fff;stroke:#fff;stroke-width:.35;stroke-linejoin:round}
${t.filter(e=>e.value).map(e=>`.unit[data-level="${e.value}"]{fill:${e.color};stroke:${e.color}}`).join(``)}
.line-province{fill:none;stroke:#222;stroke-width:.55;stroke-linejoin:round}
.line-country{fill:none;stroke:#222;stroke-width:1.1;stroke-linejoin:round}
.inset-bg{fill:#fbf9f4}
.inset-frame{fill:none;stroke:#222;stroke-width:1.1}
.inset-title{font-size:10px;text-anchor:end;fill:#6b665c}
.inset .unit{stroke-width:.2}
.inset .line-province{stroke-width:.35}
.inset .line-country{stroke-width:.55}
.inset .sansha{stroke:#222;stroke-width:.7}
.jd{fill:#222;stroke:#222;stroke-width:1.2;stroke-linecap:round}
text{font-family:${m};fill:#222}
`,v=e=>{let t=document.createElement(`div`);t.style.cssText=`position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none`,t.innerHTML=e,document.body.append(t);try{let e=t.firstElementChild,n=[];for(let t of e.querySelectorAll(`text`)){let e=getComputedStyle(t);if(e.display===`none`)continue;let r=t.getCTM(),i=e=>{let t=getComputedStyle(e);return{size:parseFloat(t.fontSize),family:t.fontFamily,weight:t.fontWeight,fill:t.fill}},a=[...t.childNodes].map(e=>({text:e.textContent,...e.nodeType===1?i(e):i(t)})).filter(e=>e.text);n.push({m:[r.a,r.b,r.c,r.d,r.e,r.f],x:t.x.baseVal[0]?.value??0,y:t.y.baseVal[0]?.value??0,anchor:e.textAnchor,central:e.dominantBaseline===`central`||e.dominantBaseline===`middle`,stroke:e.stroke===`none`?null:e.stroke,strokeWidth:parseFloat(e.strokeWidth)||0,runs:a}),t.remove()}return{svg:e.outerHTML,ops:n,chars:n.flatMap(e=>e.runs.map(e=>e.text)).join(``)}}finally{t.remove()}},y=(e,t,n,r=0,i=0)=>{let a=e=>e&&e!==`none`?e:`#222`;for(let o of t){let[t,s,c,l,u,d]=o.m;e.setTransform(t*n,s*n,c*n,l*n,u*n+r,d*n+i),e.textBaseline=o.central?`middle`:`alphabetic`,e.textAlign=`left`;let f=e=>`${e.weight} ${e.size}px ${e.family}`,p=o.runs.map(t=>(e.font=f(t),e.measureText(t.text).width)),m=p.reduce((e,t)=>e+t,0),h=o.x-(o.anchor===`middle`?m/2:o.anchor===`end`?m:0),g=p.map(e=>{let t=h;return h+=e,t});o.stroke&&o.strokeWidth&&(e.lineJoin=`round`,e.lineWidth=o.strokeWidth,e.strokeStyle=o.stroke,o.runs.forEach((t,n)=>{e.font=f(t),e.strokeText(t.text,g[n],o.y)})),o.runs.forEach((t,n)=>{e.font=f(t),e.fillStyle=a(t.fill),e.fillText(t.text,g[n],o.y)})}e.setTransform(1,0,0,1,0,0)},b=(e,t,n,r,i,a)=>{e.beginPath(),e.moveTo(t+a,n),e.arcTo(t+r,n,t+r,n+i,a),e.arcTo(t+r,n+i,t,n+i,a),e.arcTo(t,n+i,t,n,a),e.arcTo(t,n,t+r,n,a),e.closePath()},x=async(e,t,n,i,a,{padding:s=0}={})=>{let{svg:c,ops:u,chars:d}=v(e);await r(()=>Promise.resolve({}),__vite__mapDeps([0]),import.meta.url).catch(()=>{}),await Promise.all([document.fonts.load(`16px 'CityEx Sans'`,d),document.fonts.load(`16px 'CityEx Name'`,d)]);let f=new Image,p=URL.createObjectURL(new Blob([c],{type:`image/svg+xml`}));await new Promise((e,t)=>{f.onload=e,f.onerror=t,f.src=p});let m=document.createElement(`canvas`),_=m.width=t*i,x=m.height=n*i,S=m.getContext(`2d`),[C,w,T,E,D]=[g.margin,g.radius,g.dx,g.dy,s].map(e=>e*i),O=_-C*2-T,k=x-C*2-E,A=Math.min((O-D*2)/_,(k-D*2)/x),j=C+(O-_*A)/2,M=C+(k-x*A)/2;S.fillStyle=g.outer,S.fillRect(0,0,_,x),S.fillStyle=g.shadow,b(S,C+T,C+E,O,k,w),S.fill(),S.save(),b(S,C,C,O,k,w),S.clip(),S.fillStyle=h,S.fillRect(C,C,O,k),S.drawImage(f,j,M,_*A,x*A),y(S,u,i*A,j,M),S.restore(),S.lineWidth=g.border*i,S.strokeStyle=g.ink,b(S,C,C,O,k,w),S.stroke(),URL.revokeObjectURL(p);let N=await new Promise(e=>m.toBlob(e,`image/png`)),P=URL.createObjectURL(N);return o()&&l(P,a),P},S=async r=>{let o=document.createElementNS(`http://www.w3.org/2000/svg`,`svg`);i(o,{withLabels:!1}),d()&&n(o,`fine`);for(let[e,t]of Object.entries(r))a(o,e,t);let{counts:l,score:m,visited:h}=c(r,e),[,,g,v]=s,y=`<text x="28" y="62" font-size="44" font-weight="bold">城市制霸</text>
<text x="30" y="98" font-size="20">${h} / ${e.length} 城 · ${m} 分</text>`;return t.filter(e=>e.value).forEach((e,n)=>{let r=v-30-(t.length-2-n)*26;y+=`<rect x="30" y="${r-15}" width="30" height="18" rx="3" fill="${e.color}" stroke="#222" stroke-width="1"/>
<text x="70" y="${r}" font-size="17">${u(e.name)}  ${l[e.value]}</text>`}),x(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${s.join(` `)}" width="${g}" height="${v}" style="--k:${1/p}"><style>${_}${f}</style>${o.innerHTML}${y}</svg>`,g,v,p,`城市制霸.png`,{padding:16})};export{m as FONT,S as exportImage,x as rasterize};