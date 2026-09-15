"use strict";
(function(){
  const cue=$("cue");
  const heroType=document.querySelector(".hero-type"),field=$("field");
  initField(field,{
    onTouch:()=>{if(cue)cue.classList.add("gone");},
    clearance:()=>heroType.getBoundingClientRect().bottom-field.getBoundingClientRect().top,
  });

  initFlood($("floodCanvas"),$("stage"),
    {mult:$("multVal"),q:$("qVal"),area:$("areaVal"),bld:$("bldVal"),loss:$("lossVal")},
    {data:"data/floodline/data.js",terrain:"data/floodline/terrain.webp"});

  initTiles($("tileCanvas"),{
    readout:$("tileReadout"),bbox:$("bboxBytes"),corr:$("corrBytes"),saved:$("savedPct"),
    demo:$("tileDemo"),reset:$("tileReset"),
  });

  initChart($("tailCanvas"),
    {model:$("modelVal"),crps:$("crpsVal"),rmse:$("rmseVal"),buttons:[$("modelStd"),$("modelTail")]});

  /* Scroll reveals: elements that enter together rise in a short stagger. */
  const items=document.querySelectorAll("[data-reveal]");
  if(REDUCED||!("IntersectionObserver" in window)){
    items.forEach(el=>el.classList.add("in"));
    return;
  }
  const io=new IntersectionObserver(entries=>{
    entries.filter(en=>en.isIntersecting).forEach((en,k)=>{
      en.target.style.setProperty("--i",k);
      en.target.classList.add("in");
      io.unobserve(en.target);
    });
  },{rootMargin:"0px 0px -8% 0px",threshold:.08});
  items.forEach(el=>io.observe(el));
})();
