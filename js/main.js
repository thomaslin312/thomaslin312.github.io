"use strict";
initGlobe($("globe"),{rows:[...document.querySelectorAll("#places a")],pos:$("globePos")});

/* Competitions strip: drifts sideways in an endless loop; still scrolls by hand. */
(function(){
  const ul=$("results");if(!ul)return;
  const n=ul.children.length;
  for(let i=0;i<n;i++){const c=ul.children[i].cloneNode(true);c.setAttribute("aria-hidden","true");ul.appendChild(c);}
  const span=()=>ul.children[n].offsetLeft-ul.children[0].offsetLeft;
  let pos=0,paused=false,last=0,timer=null;
  const wrap=()=>{const w=span();if(w<=0)return;if(ul.scrollLeft>=w)ul.scrollLeft-=w;else if(ul.scrollLeft<=0)ul.scrollLeft+=w;};
  const hold=()=>{paused=true;clearTimeout(timer);};
  const release=()=>{clearTimeout(timer);timer=setTimeout(()=>{pos=ul.scrollLeft;paused=false;},1200);};
  ul.addEventListener("scroll",()=>{if(paused)wrap();},{passive:true});
  ul.addEventListener("pointerenter",hold);ul.addEventListener("pointerleave",release);
  ul.addEventListener("touchstart",hold,{passive:true});ul.addEventListener("touchend",release,{passive:true});
  ul.addEventListener("wheel",()=>{hold();release();},{passive:true});
  ul.scrollLeft=pos=1;
  if(REDUCED)return;
  requestAnimationFrame(function step(t){
    const dt=Math.min(50,t-(last||t));last=t;
    if(!paused){const w=span();pos+=dt*.03;if(w>0&&pos>=w)pos-=w;ul.scrollLeft=pos;}
    requestAnimationFrame(step);
  });
})();
