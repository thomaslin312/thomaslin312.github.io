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

/* Listening line: the latest track from Last.fm (which mirrors Spotify). Until a username and
   read-only API key are filled in, or if the lookup fails, the text in the page stays as it is. */
(function(){
  const LASTFM={user:"",key:""};
  const row=$("listening");if(!row||!LASTFM.user||!LASTFM.key)return;
  const url="https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&limit=1&format=json&user="+
    encodeURIComponent(LASTFM.user)+"&api_key="+encodeURIComponent(LASTFM.key);
  const load=()=>fetch(url).then(r=>r.ok?r.json():null).then(j=>{
    let t=j&&j.recenttracks&&j.recenttracks.track;if(Array.isArray(t))t=t[0];
    const name=t&&t.name,artist=t&&t.artist&&t.artist["#text"];if(!name)return;
    const live=!!(t["@attr"]&&t["@attr"].nowplaying==="true");
    row.querySelector("dt").textContent=live?"Currently listening to":"Last listened to";
    const dd=row.querySelector("dd"),sm=document.createElement("small");
    dd.textContent=name;if(artist){sm.textContent=artist;dd.appendChild(sm);}
  }).catch(()=>{});
  load();setInterval(()=>{if(!document.hidden)load();},60000);
})();
