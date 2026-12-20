/* Shared helpers. Plain globals, no modules, so the page still works from file://. */
"use strict";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const COARSE = matchMedia("(pointer: coarse)").matches;
const $ = id => document.getElementById(id);

const FONT = "Geist, system-ui, sans-serif";
const INK = { fg: "#111111", dim: "#8A8A8A", line: "#EAEAEA", accent: "#E5484D" };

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
