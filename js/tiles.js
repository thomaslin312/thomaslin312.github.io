/* GeoRange IO panel.
   Terrain under a tile grid. Drag a route: amber is the tile block a bounding-box read pulls,
   white is the tiles the corridor actually touches. */
function initTiles(cv,ui){
  const MB=.5;
  let ctx=null,W=0,H=0,cols=0,rows=0,bg=null,path=[],drawing=false,TS=26,DPR=1;
  const land=[[0,12,17,18],[.38,32,42,40],[.66,62,72,64],[.88,98,106,92],[1,146,152,134]];

  function resize(){
    const w=cv.getBoundingClientRect().width;
    const hadPath=path.length>1,sx=W,sy=H;
    const f=fitRaster(cv,Math.max(240,Math.min(460,Math.round(w*(w<520?.74:.44)))));
    ctx=f.ctx;W=f.W;H=f.H;DPR=f.dpr;
    TS=Math.round((w<520?22:26)*DPR);
    cols=Math.ceil(W/TS);rows=Math.ceil(H/TS);
    const h=buildField(W,H,{seed:88,scale:4,oct:5}),g=gradients(h,W,H);
    bg=shade(ctx,h,g,W,H,land,{z:30,x:.5,y:-.6,c:.62},s=>.34+.82*Math.max(0,s));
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
    ctx.putImageData(bg,0,0);
    ctx.fillStyle="rgba(0,0,0,.18)";ctx.fillRect(0,0,W,H);
    ctx.strokeStyle="rgba(242,242,240,.13)";ctx.lineWidth=DPR;ctx.beginPath();
    for(let c=0;c<=cols;c++){ctx.moveTo(c*TS+.5,0);ctx.lineTo(c*TS+.5,H);}
    for(let r=0;r<=rows;r++){ctx.moveTo(0,r*TS+.5);ctx.lineTo(W,r*TS+.5);}
    ctx.stroke();
    if(path.length>1){
      let mnx=1e9,mny=1e9,mxx=-1e9,mxy=-1e9;
      for(const p of path){mnx=Math.min(mnx,p.x);mxx=Math.max(mxx,p.x);mny=Math.min(mny,p.y);mxy=Math.max(mxy,p.y);}
      const c0=Math.max(0,Math.floor(mnx/TS)),c1=Math.min(cols-1,Math.floor(mxx/TS));
      const r0=Math.max(0,Math.floor(mny/TS)),r1=Math.min(rows-1,Math.floor(mxy/TS));
      ctx.fillStyle="rgba(217,154,43,.22)";
      ctx.fillRect(c0*TS,r0*TS,(c1-c0+1)*TS,(r1-r0+1)*TS);
      ctx.strokeStyle="rgba(217,154,43,.9)";ctx.lineWidth=DPR;ctx.setLineDash([3*DPR,3*DPR]);
      ctx.strokeRect(c0*TS+.5,r0*TS+.5,(c1-c0+1)*TS,(r1-r0+1)*TS);
      ctx.setLineDash([]);
      const set=corridor();
      ctx.fillStyle="rgba(242,242,240,.30)";
      set.forEach(k=>{const c=k%cols,r=(k-c)/cols;ctx.fillRect(c*TS+1,r*TS+1,TS-2,TS-2);});
      ctx.strokeStyle="#FFFFFF";ctx.lineWidth=1.8*DPR;ctx.lineJoin="round";ctx.lineCap="round";
      ctx.beginPath();ctx.moveTo(path[0].x,path[0].y);
      for(let i=1;i<path.length;i++)ctx.lineTo(path[i].x,path[i].y);
      ctx.stroke();
      const bt=(c1-c0+1)*(r1-r0+1),ct=set.size;
      ui.bbox.textContent=(bt*MB).toFixed(1);
      ui.corr.textContent=(ct*MB).toFixed(1);
      ui.saved.textContent=Math.round(100*(1-ct/bt))+"%";
      ui.readout.classList.remove("is-empty");
    }else{
      ctx.fillStyle="rgba(242,242,240,.7)";
      ctx.font=(10*DPR)+"px "+FONT.mono;
      ctx.fillText("DRAG TO TRACE A ROUTE",Math.round(W*.05)+16*DPR,Math.round(H*.07)+24*DPR);   // clear of the edge fade
      ui.readout.classList.add("is-empty");
    }
  }
  const queue=frameThrottle(render);

  const pos=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)*(W/r.width),y:(e.clientY-r.top)*(H/r.height)};};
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
    for(let x=10;x<W-10;x+=4*DPR){const u=x/W;path.push({x,y:H*(.5+.30*Math.sin(u*4.1)+.09*Math.sin(u*9.7))});}
    render();
  }
  ui.demo.addEventListener("click",river);
  ui.reset.addEventListener("click",()=>{path=[];render();});

  onWidthResize(resize,200);
  resize();
  afterFonts(render);
  if(COARSE)river();                              // no hover on touch: start with a route drawn
}
