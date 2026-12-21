"use strict";
initGlobe($("globe"),{rows:[...document.querySelectorAll("#places a")],pos:$("globePos")});

/* Competitions strip: an endless loop. It drifts on its own, and can be dragged, swiped or
   wheeled in either direction; the cards are duplicated so the join is never visible. */
(function(){
  const ul=$("results");if(!ul)return;
  const n=ul.children.length;
  for(let i=0;i<n;i++){const c=ul.children[i].cloneNode(true);c.setAttribute("aria-hidden","true");ul.appendChild(c);}
  const span=()=>ul.children[n].offsetLeft-ul.children[0].offsetLeft;
  const DRIFT=REDUCED?0:.03;                       // px per ms
  let pos=0,vel=DRIFT,drag=false,hover=false,px=0,pt=0,last=0,wheelUntil=0;
  const draw=()=>{const w=span();if(w>0)pos=((pos%w)+w)%w;ul.style.transform="translate3d("+(-pos).toFixed(2)+"px,0,0)";};
  ul.addEventListener("pointerdown",e=>{
    if(e.pointerType==="mouse"&&e.button!==0)return;
    drag=true;px=e.clientX;pt=e.timeStamp;vel=0;ul.setPointerCapture(e.pointerId);ul.classList.add("is-dragging");
  });
  ul.addEventListener("pointermove",e=>{
    if(!drag)return;
    const dx=e.clientX-px,dt=Math.max(1,e.timeStamp-pt);px=e.clientX;pt=e.timeStamp;
    pos-=dx;vel=.8*(-dx/dt)+.2*vel;draw();
  });
  const end=()=>{if(!drag)return;drag=false;ul.classList.remove("is-dragging");};
  ul.addEventListener("pointerup",end);ul.addEventListener("pointercancel",end);
  ul.addEventListener("pointerenter",e=>{if(e.pointerType==="mouse")hover=true;});
  ul.addEventListener("pointerleave",()=>{hover=false;});
  ul.addEventListener("wheel",e=>{
    if(Math.abs(e.deltaX)<=Math.abs(e.deltaY))return;       // leave vertical scrolling to the page
    e.preventDefault();pos+=e.deltaX;vel=0;wheelUntil=performance.now()+900;draw();
  },{passive:false});
  addEventListener("resize",draw);
  requestAnimationFrame(function step(t){
    const dt=Math.min(50,t-(last||t));last=t;
    if(!drag&&t>wheelUntil){
      const target=hover?0:DRIFT;
      vel+=(target-vel)*Math.min(1,dt*.004);                // ease from a flick back to the drift
      if(Math.abs(vel)>.0005){pos+=vel*dt;draw();}
    }
    requestAnimationFrame(step);
  });
  draw();
})();

/* Listening line: the latest track from ListenBrainz (which mirrors Spotify; public, no key).
   Until a username is filled in, or if the lookup fails, the text in the page stays as it is. */
(function(){
  const USER="thomaslin312";
  const row=$("listening");if(!row||!USER)return;
  const base="https://api.listenbrainz.org/1/user/"+encodeURIComponent(USER)+"/";
  const first=u=>fetch(base+u).then(r=>r.ok?r.json():null).then(j=>{
    const l=j&&j.payload&&j.payload.listens;return l&&l[0]&&l[0].track_metadata||null;});
  const show=(t,live)=>{
    if(!t||!t.track_name)return;
    row.querySelector("dt").textContent=live?"Currently listening to":"Last listened to";
    const dd=row.querySelector("dd"),sm=document.createElement("small");
    dd.textContent=t.track_name;if(t.artist_name){sm.textContent=t.artist_name;dd.appendChild(sm);}
  };
  const load=()=>first("playing-now").then(t=>t?show(t,true):first("listens?count=1").then(t=>show(t,false))).catch(()=>{});
  load();setInterval(()=>{if(!document.hidden)load();},60000);
})();
