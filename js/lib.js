/* Shared helpers. Plain globals, no modules, so the page still works from file://. */
"use strict";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const COARSE = matchMedia("(pointer: coarse)").matches;
const $ = id => document.getElementById(id);

const FONT = {
  sans: "Geist, system-ui, sans-serif",
  mono: "'Geist Mono', ui-monospace, monospace",
};
const INK = { fg: "#F2F2F0", dim: "#7A7A76", faint: "#4A4A47", amber: "#D99A2B" };

function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}

function makeNoise(seed){
  const rnd=mulberry32(seed),P=256,g=new Float32Array(P*P);
  for(let i=0;i<P*P;i++)g[i]=rnd();
  function v(x,y){
    const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi;
    const u=xf*xf*(3-2*xf),w=yf*yf*(3-2*yf);
    const i0=xi&255,i1=(xi+1)&255,j0=yi&255,j1=(yi+1)&255;
    const a=g[j0*P+i0],b=g[j0*P+i1],c=g[j1*P+i0],d=g[j1*P+i1];
    return (a*(1-u)+b*u)*(1-w)+(c*(1-u)+d*u)*w;
  }
  return function(x,y,oct){
    oct=oct||4;let amp=.5,f=1,s=0,n=0;
    for(let o=0;o<oct;o++){s+=amp*v(x*f,y*f);n+=amp;amp*=.5;f*=2;}
    return s/n;
  };
}

function buildField(W,H,o){
  o=o||{};const n=makeNoise(o.seed||7),sc=o.scale||6,h=new Float32Array(W*H);
  let mn=1e9,mx=-1e9;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const u=x/W,v=y/H;
    let e=n(u*sc,v*sc*(H/W)*1.2,o.oct||5);
    if(o.valley){
      const cy=.52+.16*Math.sin(u*5.4)+.05*Math.sin(u*11.3),d=Math.abs(v-cy);
      e-=.42*Math.exp(-(d*d)/.0052);
      e+=.18*Math.pow(Math.max(0,d-.18),1.4);
    }
    h[y*W+x]=e;if(e<mn)mn=e;if(e>mx)mx=e;
  }
  const inv=1/(mx-mn);
  for(let i=0;i<W*H;i++)h[i]=(h[i]-mn)*inv;
  return h;
}

function gradients(h,W,H){
  const gx=new Float32Array(W*H),gy=new Float32Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const xl=x>0?x-1:x,xr=x<W-1?x+1:x,yu=y>0?y-1:y,yd=y<H-1?y+1:y;
    gx[y*W+x]=(h[y*W+xr]-h[y*W+xl])*.5;
    gy[y*W+x]=(h[yd*W+x]-h[yu*W+x])*.5;
  }
  return {gx,gy};
}

const lerp=(a,b,t)=>a+(b-a)*t;

function ramp(st,t){
  t=Math.max(0,Math.min(1,t));
  for(let i=0;i<st.length-1;i++){
    const a=st[i],b=st[i+1];
    if(t<=b[0]||i===st.length-2){
      const k=Math.max(0,Math.min(1,(t-a[0])/((b[0]-a[0])||1)));
      return [lerp(a[1],b[1],k),lerp(a[2],b[2],k),lerp(a[3],b[3],k)];
    }
  }
  return [0,0,0];
}

/* Raster canvases render at devicePixelRatio (capped at 2); retina is mush otherwise. */
function fitRaster(cv,cssH){
  const dpr=Math.min(2,devicePixelRatio||1);
  const cssW=Math.max(2,Math.round(cv.getBoundingClientRect().width));
  cv.style.height=cssH+"px";
  const W=Math.round(cssW*dpr),H=Math.round(cssH*dpr);
  cv.width=W;cv.height=H;
  return {ctx:cv.getContext("2d"),W,H,dpr};
}

function fitVector(cv,h){
  const dpr=Math.min(2,devicePixelRatio||1);
  const w=cv.getBoundingClientRect().width;
  cv.style.height=h+"px";
  cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);
  const ctx=cv.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);
  return {ctx,W:w,H:h};
}

/* Hillshade a height field into an ImageData with a colour ramp. */
function shade(ctx,h,g,W,H,land,k,lift){
  const im=ctx.createImageData(W,H),d=im.data;
  for(let i=0;i<W*H;i++){
    const nx=-g.gx[i]*k.z,ny=-g.gy[i]*k.z,len=Math.sqrt(nx*nx+ny*ny+1);
    let s=(nx*k.x+ny*k.y+k.c)/len;s=lift(s);
    const c=ramp(land,h[i]),j=i*4;
    d[j]=c[0]*s;d[j+1]=c[1]*s;d[j+2]=c[2]*s;d[j+3]=255;
  }
  return im;
}

/* Coalesce renders to one per frame. */
function frameThrottle(fn){
  let queued=false;
  return function(){
    if(queued)return;queued=true;
    requestAnimationFrame(()=>{queued=false;fn();});
  };
}

/* Debounced resize that ignores height-only changes (mobile URL bar). */
function onWidthResize(fn,delay){
  let t=null,w=innerWidth;
  addEventListener("resize",()=>{
    clearTimeout(t);
    t=setTimeout(()=>{if(innerWidth!==w){w=innerWidth;fn();}},delay||200);
  });
}

/* Canvas text draws with whatever font is loaded at the time; redraw once the real one lands. */
function afterFonts(fn){
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fn);
}
