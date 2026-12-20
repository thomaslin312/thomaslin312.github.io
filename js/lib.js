/* Shared helpers. Plain globals, no modules, so the page still works from file://. */
"use strict";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const COARSE = matchMedia("(pointer: coarse)").matches;
const $ = id => document.getElementById(id);

const INK = { fg: "#111111", accent: "#E5484D" };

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
