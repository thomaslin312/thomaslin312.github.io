/* Tail-weight comparison.
   Two measured models, nothing interpolated between them: standard diffusion (λ=0) and the
   tail-weighted loss (λ=5, k=5). Black is CRPS on the hottest 5% of cells (falls), red dashed
   is RMSE over all cells (rises), each on its own axis. Hovering a side selects that model. */
function initChart(cv,ui){
  const MODELS=[
    {name:"Standard diffusion",lam:0,crps:.8576,rmse:1.305},     // eval_standard_1946155
    {name:"Tail-weighted",lam:5,crps:.7986,rmse:1.476},          // eval_tail_1946154
  ];
  let ctx=null,W=0,H=0,sel=1;

  function resize(){
    const w=cv.getBoundingClientRect().width;
    const f=fitVector(cv,Math.max(260,Math.min(340,Math.round(w*(w<520?.78:.42)))));
    ctx=f.ctx;W=f.W;H=f.H;render();
  }

  function render(){
    const narrow=W<520;
    const pad={l:narrow?40:48,r:narrow?40:48,t:40,b:36},iw=W-pad.l-pad.r,ih=H-pad.t-pad.b;
    ctx.clearRect(0,0,W,H);
    const X=i=>pad.l+iw*(narrow?.18+.64*i:.22+.56*i);
    const Yc=v=>pad.t+ih*(1-(v-.78)/.10);          // CRPS axis, 0.78–0.88
    const Yr=v=>pad.t+ih*(1-(v-1.25)/.25);         // RMSE axis, 1.25–1.50 K

    ctx.strokeStyle=INK.line;ctx.lineWidth=1;ctx.beginPath();
    for(let i=0;i<=4;i++){const y=Math.round(pad.t+ih*i/4)+.5;ctx.moveTo(pad.l,y);ctx.lineTo(pad.l+iw,y);}
    ctx.stroke();

    ctx.font="11px "+FONT;ctx.fillStyle=INK.dim;
    ctx.textAlign="right";
    for(let i=0;i<=4;i++)ctx.fillText((.88-.025*i).toFixed(3),pad.l-10,pad.t+ih*i/4+3);
    ctx.textAlign="left";
    for(let i=0;i<=4;i++)ctx.fillText((1.5-.0625*i).toFixed(2),pad.l+iw+10,pad.t+ih*i/4+3);

    // model columns
    MODELS.forEach((m,i)=>{
      const x=Math.round(X(i))+.5;
      ctx.strokeStyle=i===sel?"#BDBDBD":"#DCDCDC";
      ctx.setLineDash(i===sel?[]:[2,4]);
      ctx.beginPath();ctx.moveTo(x,pad.t);ctx.lineTo(x,pad.t+ih);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle=i===sel?INK.fg:INK.dim;ctx.textAlign="center";ctx.font=(i===sel?"500 ":"")+"12px "+FONT;
      ctx.fillText((narrow?"λ = "+m.lam:m.name+", λ = "+m.lam),X(i),H-12);
    });

    function slope(key,Y,col,dash){
      ctx.setLineDash(dash||[]);ctx.strokeStyle=col;ctx.lineWidth=1.6;ctx.beginPath();
      ctx.moveTo(X(0),Y(MODELS[0][key]));ctx.lineTo(X(1),Y(MODELS[1][key]));ctx.stroke();ctx.setLineDash([]);
      MODELS.forEach((m,i)=>{
        ctx.fillStyle=col;ctx.beginPath();ctx.arc(X(i),Y(m[key]),i===sel?4:3,0,7);ctx.fill();
      });
    }
    slope("rmse",Yr,INK.accent,[4,4]);
    slope("crps",Yc,INK.fg);

    ctx.font="500 12px "+FONT;ctx.textAlign="left";
    ctx.fillStyle=INK.fg;ctx.fillText("Extreme CRPS",0,pad.t-20);
    ctx.textAlign="right";ctx.fillStyle=INK.accent;ctx.fillText("Overall RMSE (K)",W,pad.t-20);

    const m=MODELS[sel];
    ui.model.textContent=m.name.toLowerCase();
    ui.crps.textContent=m.crps.toFixed(3);
    ui.rmse.textContent=m.rmse.toFixed(2);
    ui.buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===sel)));
  }

  function pick(i){if(i!==sel){sel=i;render();}}
  function fromPointer(e){const r=cv.getBoundingClientRect();pick(e.clientX-r.left<r.width/2?0:1);}
  cv.addEventListener("pointermove",fromPointer);
  cv.addEventListener("pointerdown",fromPointer);  // a tap picks a side on touch
  ui.buttons.forEach((b,i)=>b.addEventListener("click",()=>pick(i)));

  onWidthResize(resize,200);
  resize();
  afterFonts(render);
}
