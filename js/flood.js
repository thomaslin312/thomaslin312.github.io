/* floodline panel.
   Real model output, baked by scripts/bake_floodline.py: Whiteoak Bayou, Houston, on 3DEP 10 m
   lidar. Discharge at USGS 08074500 is set as a multiple of the Hurricane Harvey peak; each reach
   turns it into a stage through its own rating curve, and a cell floods where that stage exceeds
   its height above nearest drainage. Structures turn red when water is above their floor. */
function initFlood(cv,sl,out,opts){
  const MAX=3;                                     // slider spans 0–3× the Harvey peak
  let D=null,terrain=null,ctx=null,W=0,H=0,DPR=1;
  let water=null,wctx=null,wimg=null,bcv=null,bctx=null,bimg=null;
  let handM=null,reach=null,cells=null,bIdx=null,bThr=null,stages=null,nR=0;
  let loaded=false,loading=false,lastM=-1,streams=null;

  const mOf=()=>+sl.value/100;
  const ladderAt=(arr,m)=>{
    const steps=D.meta.steps,k=Math.min(steps.length-2,Math.floor(m/(steps[1]-steps[0])));
    const t=Math.max(0,Math.min(1,(m-steps[k])/(steps[k+1]-steps[k])));
    return arr[k]+(arr[k+1]-arr[k])*t;
  };

  /* ---------- data ---------- */
  function b64(s){const bin=atob(s),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u;}
  async function inflate(s){
    const stream=new Blob([b64(s)]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function undelta(a,w){                            // rows were differenced left to right
    for(let r=0;r<a.length;r+=w)for(let i=r+1;i<r+w;i++)a[i]=a[i]+a[i-1];
    return a;
  }
  function loadScript(src){
    return new Promise((res,rej)=>{const s=document.createElement("script");s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s);});
  }
  function loadImage(src){
    return new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=src;});
  }

  async function load(){
    if(loading)return;loading=true;
    try{
      const [img]=await Promise.all([loadImage(opts.terrain),window.FLOODLINE_DATA?0:loadScript(opts.data)]);
      terrain=img;D=window.FLOODLINE_DATA;
      const {w,h,buildScale}=D.meta;
      const [hb,rb,sb,stb,bb]=await Promise.all(["hand","reach","streams","stages","buildings"].map(k=>inflate(D[k])));
      const hq=undelta(hb,w);
      reach=undelta(new Uint16Array(rb.buffer,rb.byteOffset,rb.byteLength/2),w);
      streams=sb;
      stages=new Float32Array(stb.buffer.slice(stb.byteOffset,stb.byteOffset+stb.byteLength));
      nR=D.meta.reaches;

      // only cells with data, as [index, height in m]
      let n=0;for(let i=0;i<hq.length;i++)if(hq[i]!==255)n++;
      cells=new Uint32Array(n);handM=new Float32Array(n);
      for(let i=0,k=0;i<hq.length;i++)if(hq[i]!==255){cells[k]=i;handM[k++]=hq[i]/10;}

      // only footprint pixels, as [index, multiplier at which the floor gets wet]
      const bq=undelta(bb,w*buildScale);
      let nb=0;for(let i=0;i<bq.length;i++)if(bq[i])nb++;
      bIdx=new Uint32Array(nb);bThr=new Float32Array(nb);
      for(let i=0,k=0;i<bq.length;i++)if(bq[i]){bIdx[k]=i;bThr[k++]=bq[i]===255?Infinity:(bq[i]-1)/253*3;}

      water=document.createElement("canvas");water.width=w;water.height=h;
      wctx=water.getContext("2d");wimg=wctx.createImageData(w,h);
      bcv=document.createElement("canvas");bcv.width=w*buildScale;bcv.height=h*buildScale;
      bctx=bcv.getContext("2d");bimg=bctx.createImageData(bcv.width,bcv.height);
      loaded=true;lastM=-1;
      if(opts.onReady)opts.onReady(D.meta);
      render();
    }catch(err){
      console.error("floodline data failed to load",err);
      if(opts.onError)opts.onError();
    }
  }

  /* ---------- layers ---------- */
  // depth ramp, in centimetres: deep water reads darker against the pale terrain
  const LUT=new Uint8ClampedArray(801*4);
  (function(){
    const st=[[0,176,212,245,170],[.5,140,190,240,200],[1.5,92,152,230,220],[3.5,48,108,210,235],[8,24,64,160,245]];
    for(let c=0;c<=800;c++){
      const d=c/100;let k=0;while(k<st.length-2&&d>st[k+1][0])k++;
      const a=st[k],b=st[k+1],t=Math.max(0,Math.min(1,(d-a[0])/(b[0]-a[0])));
      for(let j=0;j<4;j++)LUT[c*4+j]=a[j+1]+(b[j+1]-a[j+1])*t;
    }
  })();

  function paintWater(m){
    const steps=D.meta.steps,step=steps[1]-steps[0],R=steps.length;
    const k=Math.min(R-2,Math.floor(m/step)),t=Math.max(0,Math.min(1,(m-steps[k])/step));
    const s=new Float32Array(nR);
    for(let r=0;r<nR;r++){const a=stages[k*nR+r],b=stages[(k+1)*nR+r];s[r]=a+(b-a)*t;}
    const d=wimg.data,min=D.meta.minDepth;
    d.fill(0);
    let wet=0;
    for(let q=0;q<cells.length;q++){
      const i=cells[q],r=reach[i];
      if(r===65535)continue;
      const depth=s[r]-handM[q];
      if(depth>min){
        const c=Math.min(800,(depth*100)|0)*4,j=i*4;
        d[j]=LUT[c];d[j+1]=LUT[c+1];d[j+2]=LUT[c+2];d[j+3]=LUT[c+3];wet++;
      }else if(streams[i]){
        const j=i*4;d[j]=110;d[j+1]=160;d[j+2]=220;d[j+3]=150;
      }
    }
    wctx.putImageData(wimg,0,0);
    return wet;
  }

  function paintBuildings(m){
    const d=bimg.data;d.fill(0);
    let n=0;
    for(let q=0;q<bIdx.length;q++){
      const j=bIdx[q]*4;
      if(m>=bThr[q]){d[j]=229;d[j+1]=72;d[j+2]=77;d[j+3]=255;n++;}
      else{d[j]=60;d[j+1]=60;d[j+2]=60;d[j+3]=46;}
    }
    bctx.putImageData(bimg,0,0);
    return n;
  }

  /* ---------- frame ---------- */
  // cover-fit the baked window into the panel, anchored on the main stem
  function sourceRect(){
    const {w,h}=D.meta,aspect=W/H;
    if(aspect>=w/h){const sh=w/aspect;return {sx:0,sy:(h-sh)/2,sw:w,sh};}
    const sw=h*aspect,fx=opts.focusX==null?.62:opts.focusX;
    return {sx:Math.max(0,Math.min(w-sw,w*fx-sw/2)),sy:0,sw,sh:h};
  }

  function render(){
    if(!ctx)return;
    ctx.fillStyle="#F4F4F4";ctx.fillRect(0,0,W,H);
    if(!loaded){
      ctx.fillStyle=INK.dim;ctx.font=(13*DPR)+"px "+FONT;ctx.textAlign="center";
      ctx.fillText("Loading lidar…",W/2,H/2);ctx.textAlign="left";
      return;
    }
    const m=mOf();
    if(m!==lastM){paintWater(m);paintBuildings(m);lastM=m;}
    const {sx,sy,sw,sh}=sourceRect(),bs=D.meta.buildScale,scale=W/sw;
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    ctx.drawImage(terrain,sx*2,sy*2,sw*2,sh*2,0,0,W,H);
    ctx.drawImage(water,sx,sy,sw,sh,0,0,W,H);
    ctx.drawImage(bcv,sx*bs,sy*bs,sw*bs,sh*bs,0,0,W,H);

    // gauge
    const g=D.meta.gauge;
    if(g){
      const gx=(g.x-sx)*scale,gy=(g.y-sy)*scale;
      if(gx>0&&gx<W&&gy>0&&gy<H){
        ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(gx,gy,5*DPR,0,7);ctx.fill();
        ctx.strokeStyle=INK.fg;ctx.lineWidth=1.5*DPR;
        ctx.beginPath();ctx.arc(gx,gy,4.5*DPR,0,7);ctx.stroke();
        ctx.fillStyle=INK.fg;ctx.beginPath();ctx.arc(gx,gy,1.6*DPR,0,7);ctx.fill();
        ctx.font="500 "+(11*DPR)+"px "+FONT;ctx.textAlign=gx>W*.7?"right":"left";
        const label="USGS "+D.meta.gaugeSite,lx=gx+(gx>W*.7?-10:10)*DPR,ly=gy-8*DPR;
        ctx.strokeStyle="rgba(255,255,255,.9)";ctx.lineWidth=3*DPR;ctx.lineJoin="round";
        ctx.strokeText(label,lx,ly);
        ctx.fillStyle=INK.fg;ctx.fillText(label,lx,ly);
        ctx.textAlign="left";
      }
    }

    // scale bar
    const kmPx=100*scale,bar=kmPx*(kmPx<60*DPR?2:1),x0=14*DPR,y0=H-14*DPR;
    ctx.fillStyle=INK.fg;ctx.fillRect(x0,y0,bar,1.5*DPR);
    ctx.fillRect(x0,y0-4*DPR,1.5*DPR,5.5*DPR);ctx.fillRect(x0+bar-1.5*DPR,y0-4*DPR,1.5*DPR,5.5*DPR);
    ctx.font="500 "+(11*DPR)+"px "+FONT;
    ctx.strokeStyle="rgba(255,255,255,.9)";ctx.lineWidth=3*DPR;ctx.lineJoin="round";
    ctx.strokeText((kmPx<60*DPR?"2":"1")+" km",x0+bar+8*DPR,y0+3*DPR);
    ctx.fillText((kmPx<60*DPR?"2":"1")+" km",x0+bar+8*DPR,y0+3*DPR);

    const L=D.meta.ladder;
    out.mult.textContent=m.toFixed(2)+"×";
    out.q.textContent=Math.round(ladderAt(L.discharge,m)).toLocaleString("en-US");
    out.area.textContent=Math.round(ladderAt(L.flooded_km2,m)).toLocaleString("en-US");
    out.bld.textContent=Math.round(ladderAt(L.structures,m)).toLocaleString("en-US");
    const dmg=ladderAt(L.damage,m);
    out.loss.textContent=dmg>=1e9?"$"+(dmg/1e9).toFixed(1)+"B":"$"+Math.round(dmg/1e6)+"M";
  }
  const queue=frameThrottle(render);

  function resize(){
    const w=cv.getBoundingClientRect().width;
    const f=fitRaster(cv,Math.round(w<520?w*.9:Math.min(520,w*630/1500)));
    ctx=f.ctx;W=f.W;H=f.H;DPR=f.dpr;
    render();
  }

  cv.addEventListener("pointermove",e=>{
    if(e.pointerType!=="mouse")return;             // touch uses the slider
    const r=cv.getBoundingClientRect();
    const t=1-(e.clientY-r.top)/r.height;
    sl.value=Math.max(0,Math.min(MAX*100,Math.round(t*MAX*100)));
    queue();
  });
  sl.addEventListener("input",()=>{stopAuto();queue();});
  cv.addEventListener("pointerdown",stopAuto);

  // touch devices have no hover, so discharge breathes until the panel is touched
  let auto=COARSE&&!REDUCED,seen=false,araf=null,t0=0,lastT=0;
  function stopAuto(){auto=false;if(araf){cancelAnimationFrame(araf);araf=null;}}
  function autoLoop(t){
    if(!auto||!seen||!loaded){araf=null;return;}
    if(!t0)t0=t;
    if(t-lastT>70){                                // ~14fps is plenty and saves battery
      lastT=t;
      sl.value=Math.round(100*(1.15+1.0*Math.sin((t-t0)/1000*.34-Math.PI/2)));
      render();
    }
    araf=requestAnimationFrame(autoLoop);
  }

  // fetch the lidar only when the panel is on its way into view
  if("IntersectionObserver" in window){
    new IntersectionObserver(es=>es.forEach(en=>{if(en.isIntersecting)load();}),{rootMargin:"900px 0px"}).observe(cv);
    new IntersectionObserver(es=>es.forEach(en=>{
      seen=en.isIntersecting;
      if(seen&&auto&&!araf)araf=requestAnimationFrame(autoLoop);
    }),{threshold:.25}).observe(cv);
  }else load();
  const prevReady=opts.onReady;
  opts.onReady=meta=>{if(prevReady)prevReady(meta);if(seen&&auto&&!araf)araf=requestAnimationFrame(autoLoop);};

  onWidthResize(resize,200);
  resize();
  afterFonts(render);
}
