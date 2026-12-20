/* GeoRange IO panel.
   A tile grid. Drag a route: red is the tile block a bounding-box read pulls,
   grey is the tiles the corridor actually touches. */
function initTiles(cv,ui){
  const MB=.5;
  let ctx=null,W=0,H=0,cols=0,rows=0,path=[],drawing=false,TS=26,DPR=1,ox=0,oy=0;

  function resize(){
    const w=cv.getBoundingClientRect().width;
    const hadPath=path.length>1,sx=W,sy=H;
    const f=fitRaster(cv,Math.max(220,Math.min(380,Math.round(w*(w<520?.7:.42)))));
    ctx=f.ctx;W=f.W;H=f.H;DPR=f.dpr;
    TS=Math.round((w<520?20:24)*DPR);
    cols=Math.floor((W-DPR)/TS);rows=Math.floor((H-DPR)/TS);
    ox=Math.floor((W-cols*TS)/2);oy=Math.floor((H-rows*TS)/2);   // whole tiles only, centred
    if(hadPath&&sx&&sy)path=path.map(p=>({x:p.x*W/sx,y:p.y*H/sy}));
    render();
  }

  function corridor(){
    const set=new Set();
    for(const p of path){
      const c=Math.floor(p.x/TS),r=Math.floor(p.y/TS);
      for(let dc=-1;dc<=1;dc++)for(let dr=-1;dr<=1;dr++){
        const cc=c+dc,rr=r+dr;
        if(cc<0||rr<0||cc>=cols||rr>=rows)continue;
        if(Math.abs(p.x-(cc+.5)*TS)<TS*.82&&Math.abs(p.y-(rr+.5)*TS)<TS*.82)set.add(rr*cols+cc);
      }
    }
    return set;
  }

  function render(){
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,W,H);
    ctx.translate(ox,oy);
    const gw=cols*TS,gh=rows*TS;
    ctx.strokeStyle=INK.line;ctx.lineWidth=DPR;ctx.beginPath();
    for(let c=0;c<=cols;c++){ctx.moveTo(c*TS+.5,0);ctx.lineTo(c*TS+.5,gh);}
    for(let r=0;r<=rows;r++){ctx.moveTo(0,r*TS+.5);ctx.lineTo(gw,r*TS+.5);}
    ctx.stroke();
    if(path.length>1){
      let mnx=1e9,mny=1e9,mxx=-1e9,mxy=-1e9;
      for(const p of path){mnx=Math.min(mnx,p.x);mxx=Math.max(mxx,p.x);mny=Math.min(mny,p.y);mxy=Math.max(mxy,p.y);}
      const c0=Math.max(0,Math.floor(mnx/TS)),c1=Math.min(cols-1,Math.floor(mxx/TS));
      const r0=Math.max(0,Math.floor(mny/TS)),r1=Math.min(rows-1,Math.floor(mxy/TS));
      ctx.fillStyle="rgba(229,72,77,.09)";
      ctx.fillRect(c0*TS,r0*TS,(c1-c0+1)*TS,(r1-r0+1)*TS);
      ctx.strokeStyle=INK.accent;ctx.lineWidth=DPR;ctx.setLineDash([3*DPR,3*DPR]);
      ctx.strokeRect(c0*TS+.5,r0*TS+.5,(c1-c0+1)*TS,(r1-r0+1)*TS);
      ctx.setLineDash([]);
      const set=corridor();
      ctx.fillStyle="#D9D9D9";
      set.forEach(k=>{const c=k%cols,r=(k-c)/cols;ctx.fillRect(c*TS+1,r*TS+1,TS-1,TS-1);});
      ctx.strokeStyle=INK.fg;ctx.lineWidth=1.6*DPR;ctx.lineJoin="round";ctx.lineCap="round";
      ctx.beginPath();ctx.moveTo(path[0].x,path[0].y);
      for(let i=1;i<path.length;i++)ctx.lineTo(path[i].x,path[i].y);
      ctx.stroke();
      const bt=(c1-c0+1)*(r1-r0+1),ct=set.size;
      ui.bbox.textContent=(bt*MB).toFixed(1);
      ui.corr.textContent=(ct*MB).toFixed(1);
      ui.saved.textContent=Math.round(100*(1-ct/bt))+"%";
      ui.readout.classList.remove("is-empty");
    }else{
      const label="Drag to trace a route";
      ctx.font=(13*DPR)+"px "+FONT;ctx.textAlign="center";ctx.textBaseline="middle";
      const tw=ctx.measureText(label).width+24*DPR;
      ctx.fillStyle="#fff";ctx.fillRect(gw/2-tw/2,gh/2-14*DPR,tw,28*DPR);
      ctx.fillStyle=INK.dim;ctx.fillText(label,gw/2,gh/2);
      ctx.textAlign="left";ctx.textBaseline="alphabetic";
      ui.readout.classList.add("is-empty");
    }
  }
  const queue=frameThrottle(render);

  const pos=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)*(W/r.width)-ox,y:(e.clientY-r.top)*(H/r.height)-oy};};
  cv.addEventListener("pointerdown",e=>{cv.setPointerCapture(e.pointerId);drawing=true;path=[pos(e)];queue();});
  cv.addEventListener("pointermove",e=>{
    if(!drawing)return;
    const p=pos(e),l=path[path.length-1];
    if(!l||Math.hypot(p.x-l.x,p.y-l.y)>4*DPR){path.push(p);queue();}
  });
  cv.addEventListener("pointerup",()=>{drawing=false;});
  cv.addEventListener("pointercancel",()=>{drawing=false;});

  function river(){
    path=[];
    const gw=cols*TS,gh=rows*TS;
    for(let x=10;x<gw-10;x+=4*DPR){const u=x/gw;path.push({x,y:gh*(.5+.30*Math.sin(u*4.1)+.09*Math.sin(u*9.7))});}
    render();
  }
  ui.demo.addEventListener("click",river);
  ui.reset.addEventListener("click",()=>{path=[];render();});

  onWidthResize(resize,200);
  resize();
  afterFonts(render);
  if(COARSE)river();                              // no hover on touch: start with a route drawn
}
