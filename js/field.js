/* Hero contour field.
   Rows of 1D value-noise polylines. The cursor raises a Gaussian ridge; each row closes to the
   canvas bottom and fills black before stroking, so nearer rows hide farther ones. */
function initField(cv,opts){
  opts=opts||{};
  const ctx=cv.getContext("2d");
  const noise=makeNoise(23);
  let W=0,H=0,rows=[],ROWS=0,COLS=0;
  let mx=-1e4,my=-1e4,tx=-1e4,ty=-1e4,amp=0,tamp=0,raf=null,touched=false,clear=0;

  // the stack starts below the wordmark block (opts.clearance, px from the canvas top)
  function layout(){
    const narrow=W<760,bottom=narrow?.94:.93;
    const top=Math.max(narrow?.34:.28,Math.min(.55,(clear+(narrow?40:56))/H));
    return {top,span:bottom-top};
  }

  function resize(){
    const dpr=Math.min(2,devicePixelRatio||1);
    const b=cv.getBoundingClientRect();         // not innerWidth: a scrollbar would stretch the bitmap
    W=Math.max(2,Math.round(b.width));H=Math.max(2,Math.round(b.height));
    cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    clear=opts.clearance?opts.clearance():0;
    const L=layout();
    ROWS=Math.max(16,Math.min(52,Math.round(H*L.span/11)));
    COLS=Math.max(40,Math.min(180,Math.round(W/8)));
    rows=[];
    for(let r=0;r<ROWS;r++){
      const base=new Float32Array(COLS+1);
      for(let c=0;c<=COLS;c++)base[c]=(noise(c/COLS*3.1,r/ROWS*2.6,4)-.5)*26;
      rows.push(base);
    }
    draw();
  }

  function draw(){
    ctx.clearRect(0,0,W,H);
    const narrow=W<760,L=layout();
    const top=H*L.top,span=H*L.span,gap=span/(ROWS-1);
    const R=Math.min(W,H)*(narrow?.42:.30);
    for(let r=0;r<ROWS;r++){
      const y0=top+r*gap,depth=r/(ROWS-1);
      ctx.beginPath();
      let peak=0;
      for(let c=0;c<=COLS;c++){
        const x=c/COLS*W;
        let y=y0+rows[r][c]*(.35+depth*.9);
        const dx=x-mx,dy=y0-my,d2=(dx*dx+dy*dy)/(R*R);
        const lift=amp*Math.exp(-d2*2.4)*R*.55;
        if(lift>peak)peak=lift;
        y-=lift;
        c?ctx.lineTo(x,y):ctx.moveTo(x,y);
      }
      ctx.lineTo(W,H);ctx.lineTo(0,H);ctx.closePath();
      ctx.fillStyle="#000";ctx.fill();
      const a=.10+depth*.34+Math.min(.5,peak/(R*.45)*.5);
      ctx.strokeStyle="rgba(242,242,240,"+a.toFixed(3)+")";
      ctx.lineWidth=1;ctx.stroke();
    }
  }

  function loop(){
    mx+=(tx-mx)*.12;my+=(ty-my)*.12;amp+=(tamp-amp)*.10;
    draw();
    if(Math.abs(tx-mx)>.5||Math.abs(ty-my)>.5||Math.abs(tamp-amp)>.002)raf=requestAnimationFrame(loop);
    else raf=null;
  }
  const kick=()=>{if(!raf)raf=requestAnimationFrame(loop);};

  addEventListener("pointermove",e=>{
    const r=cv.getBoundingClientRect();
    if(e.clientY>r.bottom||e.clientY<r.top){tamp=0;kick();return;}
    tx=e.clientX;ty=e.clientY-r.top;
    if(!touched){mx=tx;my=ty;touched=true;}
    tamp=1;kick();
    if(opts.onTouch)opts.onTouch();
  },{passive:true});

  let rt=null;
  addEventListener("resize",()=>{clearTimeout(rt);rt=setTimeout(resize,160);});
  resize();
  afterFonts(resize);                              // the wordmark's height changes when the serif lands

  // before first contact the ridge drifts on its own; it stops for good once touched
  if(!REDUCED){
    let t0=null;
    (function idle(t){
      if(touched)return;
      if(!t0)t0=t||1;
      const k=((t||1)-t0)/1000,L=layout();
      tx=mx=W*(.5+.28*Math.sin(k*.42));
      ty=my=H*(L.top+L.span*.48+L.span*.226*Math.sin(k*.31));
      amp=tamp=.55;draw();
      requestAnimationFrame(idle);
    })(0);
  }
}
