/* Hero globe.
   An orthographic globe drawn from Natural Earth land (data/world.js): coastlines, a grid of land
   dots, a graticule, and one pin per row of the Places list. Drag to rotate; a pin or a list row
   selects a place and the globe turns to face it. */
function initGlobe(cv,ui){
  const RAD=Math.PI/180,W=window.WORLD;
  let ctx=null,S=0,DPR=1,R=0,cx=0,cy=0;
  let lon0=-96,lat0=22;                              // centre of the view, degrees
  let tLon=null,tLat=null;                           // fly-to target
  let dragging=false,moved=0,px=0,py=0,vLon=0,idle=true,visible=true,raf=null,last=0;
  let active=-1,hover=-1,fx=0,fy=0,clock=0;       // fx,fy: where the visible part of the disc is centred, in radii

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

  const places=ui.rows.map(a=>({el:a,name:a.dataset.name,side:a.dataset.side==='l'?-1:1,lon:+a.dataset.lon,lat:+a.dataset.lat,v:vec(+a.dataset.lon,+a.dataset.lat)}));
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
    const g=ctx.createRadialGradient(cx-R*.35,cy-R*.4,R*.2,cx,cy,R);
    g.addColorStop(0,"#fff");g.addColorStop(.75,"#fff");g.addColorStop(1,"#ECECEC");
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.fill();

    ctx.strokeStyle="#E6E6E6";ctx.lineWidth=DPR;ctx.beginPath();grat.forEach(line);ctx.stroke();

    const r=Math.max(.8,Math.min(1.5,R/DPR/300))*DPR;
    ctx.fillStyle="#ABABAB";ctx.beginPath();
    for(let i=0;i<nD;i++){
      proj(dx[i],dy[i],dz[i]);
      if(P[2]>.02){ctx.moveTo(P[0]+r,P[1]);ctx.arc(P[0],P[1],r,0,7);}
    }
    ctx.fill();

    ctx.strokeStyle=INK.fg;ctx.lineWidth=DPR;ctx.lineJoin="round";ctx.beginPath();coast.forEach(line);ctx.stroke();
    ctx.lineWidth=1.5*DPR;ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.stroke();

    ctx.strokeStyle=INK.accent;ctx.lineWidth=DPR;ctx.setLineDash([3*DPR,3*DPR]);ctx.beginPath();arcs.forEach(line);ctx.stroke();ctx.setLineDash([]);

    const sel=hover>=0?hover:active,big=R/DPR>300;
    const mono=(big?11:10)*DPR+"px 'Geist Mono', ui-monospace, monospace";
    ctx.font=mono;ctx.textBaseline="middle";
    places.forEach((p,i)=>{
      proj(p.v[0],p.v[1],p.v[2]);p.z=P[2];p.x=P[0];p.y=P[1];
      if(P[2]<=0)return;
      if(i===sel&&!REDUCED){                         // a slow ring pulses out of the selected pin
        const t=(clock*.7)%1;
        ctx.strokeStyle="rgba(229,72,77,"+(.7*(1-t)).toFixed(3)+")";ctx.lineWidth=1.5*DPR;
        ctx.beginPath();ctx.arc(p.x,p.y,(6+t*18)*DPR,0,7);ctx.stroke();
      }
      ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(p.x,p.y,(i===sel?7.5:5.5)*DPR,0,7);ctx.fill();
      ctx.fillStyle=INK.accent;ctx.beginPath();ctx.arc(p.x,p.y,(i===sel?5.5:3.5)*DPR,0,7);ctx.fill();
    });
    places.forEach((p,i)=>{                          // every pin in view is named; the selected one gets a tag
      if(p.z<=.25||(!big&&i!==sel))return;
      const label=p.name.toUpperCase(),on=i===sel;
      ctx.textAlign=p.side<0?"right":"left";
      const tw=ctx.measureText(label).width,lx=p.x+p.side*(on?16:11)*DPR;
      if(on){
        ctx.fillStyle=INK.fg;ctx.fillRect(p.side<0?lx-tw-7*DPR:lx-7*DPR,p.y-10*DPR,tw+14*DPR,20*DPR);
        ctx.fillStyle="#fff";ctx.fillText(label,lx,p.y+.5*DPR);
      }else{
        ctx.strokeStyle="rgba(255,255,255,.92)";ctx.lineWidth=4*DPR;ctx.lineJoin="round";ctx.strokeText(label,lx,p.y+.5*DPR);
        ctx.fillStyle=INK.fg;ctx.fillText(label,lx,p.y+.5*DPR);
      }
    });
    ctx.textAlign="left";ctx.textBaseline="alphabetic";

    if(ui.pos){
      const lo=((lon0+540)%360)-180;
      ui.pos.textContent=Math.abs(lat0).toFixed(1)+"°"+(lat0>=0?"N":"S")+" "+Math.abs(lo).toFixed(1)+"°"+(lo>=0?"E":"W");
    }
  }

  /* ---------- motion ---------- */
  function tick(t){
    raf=null;
    const dt=Math.min(.05,(t-last)/1000||0);last=t;clock+=dt;
    let again=!REDUCED&&(active>=0||hover>=0);     // keep the pulse alive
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

  // turn so that a place lands in the middle of the part of the disc that is on screen
  function aim(p){
    tLat=Math.max(-60,Math.min(60,p.lat-Math.asin(Math.max(-.8,Math.min(.8,fy)))/RAD));
    tLon=p.lon-Math.asin(Math.max(-.8,Math.min(.8,fx)))/RAD/Math.max(.35,Math.cos(tLat*RAD));
  }

  function select(i,fly){
    active=i;
    places.forEach((p,k)=>p.el.classList.toggle("is-active",k===i));
    if(fly&&i>=0){idle=false;vLon=0;aim(places[i]);}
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
      if(h>=0)select(h,true);
    }
    wake();
  }
  cv.addEventListener("pointerup",release);
  cv.addEventListener("pointercancel",release);
  cv.addEventListener("pointerleave",()=>{if(hover>=0){hover=-1;cv.classList.remove("on-pin");render();}});

  let lockUntil=0;
  places.forEach((p,i)=>{
    p.el.addEventListener("pointerenter",e=>{if(e.pointerType==="mouse"&&performance.now()>lockUntil)select(i,true);});
    p.el.addEventListener("focus",()=>select(i,true));
    // a click or tap turns the globe to the place, bringing the globe on screen first if it is not
    p.el.addEventListener("click",e=>{
      e.preventDefault();select(i,true);lockUntil=performance.now()+1500;   // the page may scroll under the pointer
      const r=cv.parentElement.getBoundingClientRect();
      if(r.top<0||r.top>innerHeight*.5)cv.parentElement.scrollIntoView({behavior:REDUCED?"auto":"smooth",block:"start"});
    });
  });

  function resize(){
    DPR=Math.min(2,devicePixelRatio||1);
    const w=Math.round(cv.getBoundingClientRect().width);
    S=Math.round(w*DPR);cv.width=cv.height=S;ctx=cv.getContext("2d");
    cx=cy=S/2;R=S/2-2*DPR;
    // the hero crops the disc on wide screens: find the centre of what is left showing
    const c=cv.getBoundingClientRect(),b=cv.parentElement.getBoundingClientRect();
    const l=Math.max(c.left,b.left),r=Math.min(c.right,b.right),t=Math.max(c.top,b.top),bt=Math.min(c.bottom,b.bottom);
    fx=((l+r)/2-(c.left+c.width/2))/(c.width/2);fy=-((t+bt)/2-(c.top+c.height/2))/(c.height/2);
    if(Math.abs(fx)<.05)fx=0;
    if(Math.abs(fy)<.05)fy=.14;                      // uncropped: sit the place a little above centre, clear of its label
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
