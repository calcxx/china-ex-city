const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./name-BxAiX-My.css"])))=>i.map(i=>d[i]);
import{C as e,E as t,O as n,T as r,h as i,k as a,m as o,p as s,w as c,x as l,y as u}from"./index-An5Y4Lmo.js";import{FONT as d,rasterize as f}from"./export-ClIzIWkb.js";var p=1080,m=1440,h=64,g=2,_=`#222`,v=`#6b665c`,y=`#f3efe6`,b=`#fbf9f4`,x=`460300`,S={x:h,y:330,w:952,h:900},C={w:84,h:200},w=250,T=Object.fromEntries(n.map(e=>[e.value,e.value?e.color:`#fff`])),E=e=>{let[t,n,r,i]=e.bbox,a=r-t,o=i-n,s=Math.min(S.w*.86/a,S.h*.86/o),c=S.w/s,l=S.h/s;return{bw:a,bh:o,k:s,vw:c,vh:l,vx:t+a/2-c/2,vy:n+o/2-l/2}},D=(e,t)=>{let n=c(e).filter(e=>e.d),r=E(l.get(e)),i=Math.max(22,Math.min(34,Math.sqrt(r.bw*r.bh*r.k*r.k/n.length)*.16));return{view:r,...o({units:n,pathOf:e=>t.units[e],view:r,base:i,bounds:{x0:8,y0:8,x1:S.w-8,y1:S.h-8}})}},O=(r,o,u)=>{let f=l.get(r),g=c(r),E=g.filter(e=>e.d),O=a(o,g),k=O.visited===O.total,A=Math.round(O.visited/O.total*100),{view:{k:j,vw:M,vh:N,vx:P,vy:F},labels:I}=D(r,u),L=e.filter(e=>e.province!==r&&e.d),R=`
<svg x="${S.x}" y="${S.y}" width="${S.w}" height="${S.h}" viewBox="${P} ${F} ${M} ${N}">
  <g fill="#f5f2eb" stroke="#e7e2d7" stroke-width="${1/j}">${L.map(e=>`<path d="${u.units[e.code]}"/>`).join(``)}</g>
  <g transform="translate(${4/j} ${6/j})" fill="rgba(0,0,0,.13)">${E.map(e=>`<path d="${u.units[e.code]}"/>`).join(``)}</g>
  <g stroke="#cfc8b8" stroke-width="${1.4/j}" stroke-linejoin="round">
    ${E.map(e=>`<path d="${u.units[e.code]}" fill="${T[o[e.code]??0]}"/>`).join(``)}
  </g>
  <path d="${u.lines.province}" fill="none" stroke="${_}" stroke-width="${2.4/j}" stroke-linejoin="round"/>
  <path d="${u.lines.country}" fill="none" stroke="${_}" stroke-width="${3.2/j}" stroke-linejoin="round"/>
</svg>`,z=I.filter(e=>e.leader).map(e=>{let[t,n]=e.leader,[r,a]=i(e);return`<line x1="${S.x+t}" y1="${S.y+n}" x2="${S.x+r}" y2="${S.y+a}" stroke="${_}" stroke-width="2"/>
<circle cx="${S.x+t}" cy="${S.y+n}" r="5" fill="#fff" stroke="${_}" stroke-width="2.5"/>`}).join(``)+I.map(({u:e,x:t,y:n,s:r})=>`<text x="${S.x+t}" y="${S.y+n}" font-size="${r}" text-anchor="middle" dominant-baseline="central"
  stroke="rgba(255,255,255,.85)" stroke-width="${r*.22}" stroke-linejoin="round" paint-order="stroke">${s(e.short)}</text>`).join(``),B=`
<g id="mini">
  <svg id="mini-svg" height="${w}" viewBox="0 0 1000 1300" overflow="visible">
    <path d="${t.outline}" fill="#fff" stroke="${_}" stroke-width="10" stroke-linejoin="round"/>
    ${E.map(e=>`<path d="${e.d}" fill="${_}" stroke="${_}" stroke-width="4"/>`).join(``)}
    <path d="${t.jd}" fill="${_}" stroke="${_}" stroke-width="14" stroke-linecap="round"/>
  </svg>
</g>`,V=`
<rect x="${h}" y="${h}" width="132" height="44" rx="10" fill="${_}"/>
<text x="130" y="87" font-size="26" fill="#fff" text-anchor="middle" dominant-baseline="central">城市制霸</text>
<text id="title" x="60" y="214" font-size="92">${s(f.short)}制霸</text>
<text id="stats" x="${h}" y="286" font-size="38" fill="${v}"><tspan fill="${_}" font-size="46">${O.visited}</tspan> / ${O.total} 城 · ${O.score} 分 · 点亮 <tspan fill="${_}" font-size="46">${A}%</tspan></text>`,H=k?`
<g id="stamp">
  <rect x="${-C.w/2}" y="${-C.h/2}" width="${C.w}" height="${C.h}" rx="12" fill="#FF7E7E" stroke="${_}" stroke-width="6"/>
  <rect x="${-C.w/2+9}" y="${-C.h/2+9}" width="${C.w-18}" height="${C.h-18}" rx="6" fill="none" stroke="${_}" stroke-width="2.5" stroke-dasharray="6 7"/>
  ${[`全`,`制`,`霸`].map((e,t)=>`<text y="${(t-1)*52}" font-size="48" text-anchor="middle" dominant-baseline="central">${e}</text>`).join(``)}
</g>`:``,U=``;if(g.some(e=>e.code===x)){let[e,n,r,i]=t.inset.box,a=190*i/r,s=S.x+S.w-190-24,c=S.y+S.h-a-24,l=T[o[x]??0];U=`
<g transform="translate(${s} ${c})">
  <clipPath id="sansha-clip"><rect width="190" height="${a}" rx="14"/></clipPath>
  <rect width="190" height="${a}" rx="14" fill="${b}"/>
  <g clip-path="url(#sansha-clip)"><svg width="190" height="${a}" viewBox="${e} ${n} ${r} ${i}">
    ${t.inset.units.map(e=>e.code===x?`<path d="${e.d}" fill="${l}" stroke="${_}" stroke-width="1.2"/>`:`<path d="${e.d}" fill="#f5f2eb" stroke="#e7e2d7" stroke-width="0.4"/>`).join(``)}
    <path d="${t.inset.jd}" fill="${_}" stroke="${_}" stroke-width="0.6"/>
  </svg></g>
  <rect width="190" height="${a}" rx="14" fill="none" stroke="${_}" stroke-width="3"/>
  <rect x="59" y="${a*.52}" width="72" height="34" rx="8" fill="${l}" stroke="${_}" stroke-width="2.5"/>
  <text x="95" y="${a*.52+17}" font-size="24" text-anchor="middle" dominant-baseline="central">三沙</text>
  <text x="180" y="${a-10}" font-size="16" text-anchor="end" fill="${v}">南海诸岛</text>
</g>`}let W=n.filter(e=>e.value),G=952/W.length,K=W.map((e,t)=>`
<g transform="translate(${h+t*G} ${S.y+S.h+58})">
  <rect width="34" height="34" rx="8" fill="${e.color}" stroke="${_}" stroke-width="3"/>
  <text x="46" y="18" font-size="30" dominant-baseline="central">${s(e.name)} ${O.counts[e.value]}</text>
</g>`).join(``);return`<svg xmlns="http://www.w3.org/2000/svg" width="${p}" height="${m}" viewBox="0 0 ${p} ${m}" fill="${_}">
  <style>text{font-family:${d}}</style>
  <rect width="${p}" height="${m}" fill="${y}"/>
  ${V}
  ${B}
  <clipPath id="card"><rect x="${S.x}" y="${S.y}" width="${S.w}" height="${S.h}" rx="26"/></clipPath>
  <rect x="${S.x}" y="${S.y}" width="${S.w}" height="${S.h}" rx="26" fill="${b}"/>
  <g clip-path="url(#card)">${R}${z}</g>
  <rect x="${S.x}" y="${S.y}" width="${S.w}" height="${S.h}" rx="26" fill="none" stroke="${_}" stroke-width="5"/>
  ${U}
  ${H}
  ${K}
</svg>`},k=e=>{let t=document.createElement(`div`);t.style.cssText=`position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none`,t.innerHTML=e,document.body.append(t);try{let e=t.firstElementChild,n=t=>e.querySelector(`#${t}`),r=n(`stamp`);if(r){let e=e=>{let t=n(e).getBBox();return t.x+t.width},t=Math.max(e(`title`),e(`stats`))+C.w/2+36;r.setAttribute(`transform`,`translate(${t} 194) rotate(-8)`)}let i=n(`mini-svg`),a=i.getBBox();i.setAttribute(`viewBox`,`${a.x-12} ${a.y-12} ${a.width+24} ${a.height+24}`);let o=w*(a.width+24)/(a.height+24);return i.setAttribute(`width`,o),n(`mini`).setAttribute(`transform`,`translate(${1016-o} 56)`),e.outerHTML}finally{t.remove()}},A=async(e,t)=>{let n=await u(),i=l.get(e),a=c(e).map(e=>e.short).join(``);await r(()=>Promise.resolve({}),__vite__mapDeps([0]),import.meta.url).catch(()=>{}),await Promise.all([document.fonts.load(`92px 'CityEx Sans'`,`${i.short}制霸全${a}`),document.fonts.load(`30px 'CityEx Name'`,`${i.short}制霸全${a}`)]);let o=k(O(e,t,n));return f(o,p,m,g,`城市制霸-${i.short}.png`)};export{A as exportProvinceImage};