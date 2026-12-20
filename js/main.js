"use strict";
(function(){
  initGlobe($("globe"),{rows:[...document.querySelectorAll("#places a")],pos:$("globePos")});

  initTiles($("tileCanvas"),{
    readout:$("tileReadout"),bbox:$("bboxBytes"),corr:$("corrBytes"),saved:$("savedPct"),
    demo:$("tileDemo"),reset:$("tileReset"),
  });

  initFlood($("floodCanvas"),$("stage"),
    {mult:$("multVal"),q:$("qVal"),area:$("areaVal"),bld:$("bldVal"),loss:$("lossVal")},
    {data:"data/floodline/data.js",terrain:"data/floodline/terrain.webp"});

  initChart($("tailCanvas"),
    {model:$("modelVal"),crps:$("crpsVal"),rmse:$("rmseVal"),buttons:[$("modelStd"),$("modelTail")]});
})();
