// Orthographic, depth-sorted mesh. Vertical relief is exaggerated for readability.
function mountTerrain(canvas, data, active){
  let angle=-.49, pitch=.58, down=null;
  const ctx=canvas.getContext('2d'), ny=data.height.length, nx=data.height[0].length;
  function draw(){
    const W=canvas.clientWidth,H=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
    canvas.width=W*dpr;canvas.height=H*dpr;ctx.scale(dpr,dpr);
    const sin=Math.sin(angle),cos=Math.cos(angle);
    const k=Math.min(W/(nx*Math.abs(cos)+ny*Math.abs(sin)+1),H/((nx*Math.abs(sin)+ny*Math.abs(cos))*pitch+11));
    function project(i,j,z){
      const x=j-(nx-1)/2,y=i-(ny-1)/2,depth=x*sin+y*cos;
      return [W/2+(x*cos-y*sin)*k,H*.49+(depth*pitch-(z-1500)/260)*k,depth]
    }
    let pts=data.height.map((r,i)=>r.map((z,j)=>project(i,j,z)));
    let faces=[];
    function face(ps,c){
      faces.push({p:ps,c,order:ps.reduce((n,p)=>n+p[2],0)/ps.length});
    }
    for(let i=0;i<ny-1;i++){
      for(let j=0;j<nx-1;j++){
        const a=pts[i][j],b=pts[i][j+1],c=pts[i+1][j+1],d=pts[i+1][j];
        const cool=data.cold[i][j],shade=Math.min(15,Math.max(-15,(data.height[i][j]-data.height[i+1][j+1])/28));
        const color=n=>'hsl('+(238-100*cool)+' 69% '+(32+62*cool+shade+n)+'%)';
        face([a,b,c],color(3));face([a,c,d],color(-1));
        if(i===0)face([a,b,project(i,j+1,240),project(i,j,240)],'#1b3561');
        if(i===ny-2)face([d,c,project(i+1,j+1,240),project(i+1,j,240)],'#1e3b65');
        if(j===0)face([a,d,project(i+1,j,240),project(i,j,240)],'#172e53');
        if(j===nx-2)face([b,c,project(i+1,j+1,240),project(i,j+1,240)],'#193558');
      }
    }
    for(let {p,c} of faces.sort((a,b)=>a.order-b.order)){
      ctx.beginPath();p.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath();ctx.fillStyle=c;ctx.fill();ctx.lineWidth=.75;ctx.strokeStyle=c;ctx.stroke();
      ctx.strokeStyle='rgba(200,230,255,.17)';ctx.lineWidth=.45;ctx.stroke()
    }
    data.fields.forEach(([i,j],n)=>{
      const [x,y]=pts[i][j], X=x+(n?-1:1)*Math.min(W*.24,104),Y=Math.max(24,y-60-n*34);
      ctx.strokeStyle=ctx.fillStyle=active===n?'#ffcd9a':'#d6fcff';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y+13);ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#06122f';ctx.beginPath();ctx.roundRect(X-40,Y-15,80,30,10);ctx.fill();ctx.stroke();
      ctx.fillStyle=ctx.strokeStyle;ctx.font='bold 13px Manrope, sans-serif';ctx.textAlign='center';ctx.fillText(n?'Hillside':'Valley',X,Y+4);
    });
  }
  canvas.onpointerdown=e=>{down=[e.clientX,e.clientY,angle,pitch];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(down){angle=down[2]+(e.clientX-down[0])*.009;pitch=Math.max(.29,Math.min(.85,down[3]+(e.clientY-down[1])*.003));draw()}};
  canvas.onlostpointercapture=()=>down=null;
  canvas.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();angle+=e.key==='ArrowLeft'?-.18:.18;draw()}};
  document.getElementById('center').onclick=()=>{angle=-.49;pitch=.58;draw()};
  let observer=new ResizeObserver(draw);observer.observe(canvas);draw();return ()=>observer.disconnect()
}
