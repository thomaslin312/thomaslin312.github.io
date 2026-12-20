/* Hero globe.
   An orthographic globe drawn from Natural Earth land (data/world.js): coastlines, a grid of land
   dots, a graticule, and one pin per row of the Places list. Drag to rotate; a pin or a list row
   selects a place and the globe turns to face it. */
function initGlobe(cv,ui){
  const RAD=Math.PI/180,W=window.WORLD;
  let ctx=null,S=0,DPR=1,R=0,cx=0,cy=0;
  let lon0=-84,lat0=30;                              // centre of the view, degrees
  let tLon=null,tLat=null;                           // fly-to target
  let dragging=false,moved=0,px=0,py=0,vLon=0,idle=true,visible=true,raf=null,last=0;
  let active=-1,hover=-1;

  // land dots as unit vectors
  const nD=W.dots.length/2,dx=new Float32Array(nD),dy=new Float32Array(nD),dz=new Float32Array(nD);
  for(let i=0;i<nD;i++){
    const l=W.dots[2*i]/10*RAD,p=W.dots[2*i+1]/10*RAD;
    dx[i]=Math.cos(p)*Math.sin(l);dy[i]=Math.sin(p);dz[i]=Math.cos(p)*Math.cos(l);
  }
  const vec=(lon,lat)=>{const l=lon*RAD,p=lat*RAD;return [Math.cos(p)*Math.sin(l),Math.sin(p),Math.cos(p)*Math.cos(l)];};
  const coast=W.coast.map(r=>{const a=new Float32Array(r.length/2*3);for(let i=0;i<r.length/2;i++){const v=vec(r[2*i]/10,r[2*i+1]/10);a.set(v,i*3);}return a;});

  // graticule: meridians and parallels every 20 degrees
  const grat=[];
  for(let lon=-180;lon<180;lon+=20){const a=[];for(let lat=-80;lat<=80;lat+=4)a.push(...vec(lon,lat));grat.push(new Float32Array(a));}
  for(let lat=-60;lat<=60;lat+=20){const a=[];for(let lon=-180;lon<=180;lon+=4)a.push(...vec(lon,lat));grat.push(new Float32Array(a));}

  const places=ui.rows.map(a=>({el:a,name:a.dataset.name,lon:+a.dataset.lon,lat:+a.dataset.lat,v:vec(+a.dataset.lon,+a.dataset.lat)}));
  const home=places[0];
  // great-circle arcs from the first place to each of the others
  const arcs=places.slice(1).map(p=>{
    const a=home.v,b=p.v,w=Math.acos(Math.max(-1,Math.min(1,a[0]*b[0]+a[1]*b[1]+a[2]*b[2]))),n=Math.max(8,Math.ceil(w/RAD/3)),out=new Float32Array((n+1)*3);
    for(let i=0;i<=n;i++){const t=i/n,k0=Math.sin((1-t)*w)/Math.sin(w),k1=Math.sin(t*w)/Math.sin(w);
      out[i*3]=k0*a[0]+k1*b[0];out[i*3+1]=k0*a[1]+k1*b[1];out[i*3+2]=k0*a[2]+k1*b[2];}
    return out;
  });

  // rotation: world vector -> view (x right, y up, z toward the eye)
  let cl=1,sl=0,cp=1,sp=0;
  function setRot(){cl=Math.cos(lon0*RAD);sl=Math.sin(lon0*RAD);cp=Math.cos(lat0*RAD);sp=Math.sin(lat0*RAD);}
  const P=[0,0,0];
  function proj(x,y,z){
    const x1=x*cl-z*sl,z1=x*sl+z*cl;
    P[0]=cx+R*x1;P[1]=cy-R*(y*cp-z1*sp);P[2]=y*sp+z1*cp;
  }

  function line(a){                                  // stroke the front-facing part of a polyline
    let pen=false;
    for(let i=0;i<a.length;i+=3){
      proj(a[i],a[i+1],a[i+2]);
      if(P[2]>0){if(pen)ctx.lineTo(P[0],P[1]);else{ctx.moveTo(P[0],P[1]);pen=true;}}
      else pen=false;
    }
  }

  function render(){
    if(!ctx)return;
    setRot();
    ctx.clearRect(0,0,S,S);
    ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.fill();

    ctx.strokeStyle="#E6E6E6";ctx.lineWidth=DPR;ctx.beginPath();grat.forEach(line);ctx.stroke();

    const r=Math.max(.9,R/230)*DPR*.72;
    ctx.fillStyle="#ABABAB";ctx.beginPath();
    for(let i=0;i<nD;i++){
      proj(dx[i],dy[i],dz[i]);
      if(P[2]>.02){ctx.moveTo(P[0]+r,P[1]);ctx.arc(P[0],P[1],r,0,7);}
    }
    ctx.fill();

    ctx.strokeStyle=INK.fg;ctx.lineWidth=DPR;ctx.lineJoin="round";ctx.beginPath();coast.forEach(line);ctx.stroke();
    ctx.lineWidth=1.5*DPR;ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.stroke();

    ctx.strokeStyle=INK.accent;ctx.lineWidth=DPR;ctx.setLineDash([3*DPR,3*DPR]);ctx.beginPath();arcs.forEach(line);ctx.stroke();ctx.setLineDash([]);

    const sel=hover>=0?hover:active;
    places.forEach((p,i)=>{
      proj(p.v[0],p.v[1],p.v[2]);p.z=P[2];p.x=P[0];p.y=P[1];
      if(P[2]<=0)return;
      ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(p.x,p.y,(i===sel?7.5:5.5)*DPR,0,7);ctx.fill();
      ctx.fillStyle=INK.accent;ctx.beginPath();ctx.arc(p.x,p.y,(i===sel?5.5:3.5)*DPR,0,7);ctx.fill();
    });
    const p=places[sel];
    if(p&&p.z>0){
      const label=p.name.toUpperCase(),right=p.x>cx+R*.35;
      ctx.font=(11*DPR)+"px 'Geist Mono', ui-monospace, monospace";ctx.textBaseline="middle";ctx.textAlign=right?"right":"left";
      const tw=ctx.measureText(label).width,lx=p.x+(right?-14:14)*DPR;
      ctx.fillStyle=INK.fg;ctx.fillRect(right?lx-tw-7*DPR:lx-7*DPR,p.y-10*DPR,tw+14*DPR,20*DPR);
      ctx.fillStyle="#fff";ctx.fillText(label,lx,p.y+.5*DPR);
      ctx.textAlign="left";ctx.textBaseline="alphabetic";
    }

    if(ui.pos){
      const lo=((lon0+540)%360)-180;
      ui.pos.textContent=Math.abs(lat0).toFixed(1)+"°"+(lat0>=0?"N":"S")+" "+Math.abs(lo).toFixed(1)+"°"+(lo>=0?"E":"W");
    }
  }

  /* ---------- motion ---------- */
  function tick(t){
    raf=null;
    const dt=Math.min(.05,(t-last)/1000||0);last=t;
    let again=false;
    if(tLon!==null){
      const dl=((tLon-lon0+540)%360)-180,dp=tLat-lat0,k=1-Math.exp(-dt*5);
      lon0+=dl*k;lat0+=dp*k;
      if(Math.abs(dl)<.05&&Math.abs(dp)<.05){tLon=tLat=null;}
      again=true;
    }else if(!dragging&&Math.abs(vLon)>.5){
      lon0+=vLon*dt;vLon*=Math.exp(-dt*3);again=true;
    }else if(!dragging&&idle&&!REDUCED){
      lon0+=5*dt;again=true;                         // slow drift until someone takes hold
    }
    render();
    if(again&&visible)raf=requestAnimationFrame(tick);
  }
  function wake(){if(!raf&&visible){last=performance.now();raf=requestAnimationFrame(tick);}}

  function select(i,fly){
    active=i;
    places.forEach((p,k)=>p.el.classList.toggle("is-active",k===i));
    if(fly&&i>=0){idle=false;vLon=0;tLon=places[i].lon;tLat=Math.max(-55,Math.min(55,places[i].lat-8));}
    wake();if(!visible)render();
  }

  function hit(e){
    const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)*DPR,y=(e.clientY-r.top)*DPR;
    let best=-1,bd=(COARSE?22:14)*DPR;
    places.forEach((p,i)=>{if(p.z>0){const d=Math.hypot(p.x-x,p.y-y);if(d<bd){bd=d;best=i;}}});
    return best;
  }

  cv.addEventListener("pointerdown",e=>{
    dragging=true;moved=0;px=e.clientX;py=e.clientY;idle=false;tLon=tLat=null;vLon=0;
    cv.setPointerCapture(e.pointerId);cv.classList.add("is-dragging");
  });
  cv.addEventListener("pointermove",e=>{
    if(dragging){
      const ddx=e.clientX-px,ddy=e.clientY-py;px=e.clientX;py=e.clientY;moved+=Math.abs(ddx)+Math.abs(ddy);
      const k=DPR/R/RAD;
      lon0-=ddx*k;vLon=-ddx*k*60;
      if(e.pointerType==="mouse")lat0=Math.max(-70,Math.min(70,lat0+ddy*k));   // touch leaves vertical drags to the page
      wake();
    }else if(e.pointerType==="mouse"){
      const h=hit(e);
      if(h!==hover){hover=h;cv.classList.toggle("on-pin",h>=0);render();}
    }
  });
  function release(e){
    if(!dragging)return;
    dragging=false;cv.classList.remove("is-dragging");
    if(moved<6){
      const h=hit(e);
      if(h>=0){
        select(h,true);
        const target=document.querySelector(places[h].el.getAttribute("href"));
        if(target&&e.type==="pointerup")setTimeout(()=>target.scrollIntoView({behavior:REDUCED?"auto":"smooth"}),450);
      }
    }
    wake();
  }
  cv.addEventListener("pointerup",release);
  cv.addEventListener("pointercancel",release);
  cv.addEventListener("pointerleave",()=>{if(hover>=0){hover=-1;cv.classList.remove("on-pin");render();}});

  places.forEach((p,i)=>{
    p.el.addEventListener("pointerenter",e=>{if(e.pointerType==="mouse")select(i,true);});
    p.el.addEventListener("focus",()=>select(i,true));
  });

  function resize(){
    DPR=Math.min(2,devicePixelRatio||1);
    const w=Math.round(cv.getBoundingClientRect().width);
    S=Math.round(w*DPR);cv.width=cv.height=S;ctx=cv.getContext("2d");
    cx=cy=S/2;R=S/2-2*DPR;
    render();
  }
  if("IntersectionObserver" in window){
    new IntersectionObserver(es=>es.forEach(en=>{visible=en.isIntersecting;if(visible)wake();})).observe(cv);
  }
  onWidthResize(resize,150);
  resize();
  afterFonts(render);
  wake();
}
