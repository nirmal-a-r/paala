// Orthographic, depth-sorted mesh. Vertical relief is exaggerated for readability.
function mountTerrain(canvas, data, active){
  const resting=-.57;
  let angle=resting, pitch=.48, down=null, anim=0;
  // Bilinear subdivision softens block edges. Source resolution remains 1 km.
  const factor=2,rows=data.height.length,cols=data.height[0].length;
  function subdivide(values){
    return Array.from({length:(rows-1)*factor+1},(_,i)=>Array.from({length:(cols-1)*factor+1},(_,j)=>{
      const y=i/factor,x=j/factor,r=Math.floor(y),c=Math.floor(x);
      const r1=Math.min(rows-1,r+1),c1=Math.min(cols-1,c+1);
      const sample=k=>values[k][c]+(x-c)*(values[k][c1]-values[k][c]);
      return sample(r)+(y-r)*(sample(r1)-sample(r))
    }))
  }
  data={height:subdivide(data.height),cold:subdivide(data.cold),fields:data.fields.map(pair=>pair.map(v=>v*factor))};
  const ctx=canvas.getContext('2d'), ny=data.height.length, nx=data.height[0].length;
  function draw(){
    const W=canvas.clientWidth,H=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){
      canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr)
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
    const shadow=ctx.createRadialGradient(W/2,H*.62,0,W/2,H*.62,W*.41);
    shadow.addColorStop(0,'#47ceff47');shadow.addColorStop(.65,'#3694f520');shadow.addColorStop(1,'#55dfff00');
    ctx.fillStyle=shadow;ctx.fillRect(0,0,W,H);
    const sin=Math.sin(angle),cos=Math.cos(angle);
    const k=Math.min(W/(nx*Math.abs(cos)+ny*Math.abs(sin)+1),H/((nx*Math.abs(sin)+ny*Math.abs(cos))*pitch+17));
    function project(i,j,z){
      const x=j-(nx-1)/2,y=i-(ny-1)/2,depth=x*sin+y*cos;
      return [W/2+(x*cos-y*sin)*k,H*.49+(depth*pitch-(z-1500)/128)*k,depth,z]
    }
    let pts=data.height.map((r,i)=>r.map((z,j)=>project(i,j,z)));
    let faces=[];
    function face(ps,c){
      faces.push({p:ps,c,order:ps.reduce((n,p)=>n+p[2],0)/ps.length});
    }
    const side=ctx.createLinearGradient(0,H*.40,0,H*.97);
    side.addColorStop(0,'#3f859d');side.addColorStop(.45,'#184366');side.addColorStop(1,'#081e3d');
    for(let i=0;i<ny-1;i++){
      for(let j=0;j<nx-1;j++){
        const a=pts[i][j],b=pts[i][j+1],c=pts[i+1][j+1],d=pts[i+1][j];
        const cool=(data.cold[i][j]+data.cold[i+1][j+1])/2;
        const shade=Math.min(19,Math.max(-18,(a[3]-c[3])/13));
        const altitude=Math.max(0,(a[3]+c[3]-3300)/65);
        const color=n=>'hsl('+(221-86*cool)+' 69% '+(29+68*cool+shade+n+altitude)+'%)';
        face([a,b,c],color(3));face([a,c,d],color(-1));
        if(i===0)face([a,b,project(i,j+1,390),project(i,j,390)],side);
        if(i===ny-2)face([d,c,project(i+1,j+1,390),project(i+1,j,390)],side);
        if(j===0)face([a,d,project(i+1,j,390),project(i,j,390)],side);
        if(j===nx-2)face([b,c,project(i+1,j+1,390),project(i,j+1,390)],side);
      }
    }
    for(let {p,c} of faces.sort((a,b)=>a.order-b.order)){
      ctx.beginPath();p.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath();ctx.fillStyle=c;ctx.fill();ctx.lineWidth=.75;ctx.strokeStyle=c;ctx.stroke();
      if(p.length===3){
        // Intersect each triangular face with 200 m horizontal planes.
        const top=Math.max(...p.map(v=>v[3])),bottom=Math.min(...p.map(v=>v[3]));
        for(let level=Math.ceil(bottom/200)*200;level<top;level+=200){
          const line=[];
          for(let j=0;j<3;j++){
            const a=p[j],b=p[(j+1)%3];
            if((a[3]>level)===(b[3]>level))continue;
            const q=(level-a[3])/(b[3]-a[3]);
            line.push([a[0]+q*(b[0]-a[0]),a[1]+q*(b[1]-a[1])])
          }
          if(line.length===2){
            ctx.beginPath();ctx.moveTo(...line[0]);ctx.lineTo(...line[1]);ctx.strokeStyle='#e6faff66';ctx.lineWidth=.7;ctx.stroke()
          }
        }
      }else{
        ctx.beginPath();ctx.moveTo(...p[2].slice(0,2));ctx.lineTo(...p[3].slice(0,2));ctx.strokeStyle='#9bfbff80';ctx.lineWidth=1.15;ctx.stroke()
      }
    }
    data.fields.forEach(([i,j],n)=>{
      const [x,y]=pts[i][j], X=x+(n?-1:1)*Math.min(W*.24,104),Y=Math.max(24,y-60-n*34);
      ctx.strokeStyle=ctx.fillStyle=active===n?'#ffcd9a':'#d6fcff';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y+13);ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
      if(n===active){ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.stroke()}
      ctx.fillStyle='#06122f';ctx.beginPath();ctx.roundRect(X-40,Y-15,80,30,10);ctx.fill();ctx.stroke();
      ctx.fillStyle=ctx.strokeStyle;ctx.font='bold 13px Manrope, sans-serif';ctx.textAlign='center';ctx.fillText(n?'Hillside':'Valley',X,Y+4);
    });
  }
  canvas.onpointerdown=e=>{cancelAnimationFrame(anim);down=[e.clientX,e.clientY,angle,pitch];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(down){angle=down[2]+(e.clientX-down[0])*.009;pitch=Math.max(.29,Math.min(.85,down[3]+(e.clientY-down[1])*.003));draw()}};
  canvas.onlostpointercapture=()=>down=null;
  canvas.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();cancelAnimationFrame(anim);angle+=e.key==='ArrowLeft'?-.18:.18;draw()}};
  document.getElementById('center').onclick=()=>{cancelAnimationFrame(anim);angle=resting;pitch=.48;draw()};
  const observer=new ResizeObserver(draw);observer.observe(canvas);draw();
  if(!document.body.classList.contains('still')){
    const start=performance.now();
    function sweep(t){
      const u=Math.min(1,(t-start)/1150);
      angle=resting-.38*(1-u)**3;draw();
      if(u<1&&!document.body.classList.contains('still'))anim=requestAnimationFrame(sweep)
    }
    anim=requestAnimationFrame(sweep)
  }
  return ()=>{observer.disconnect();cancelAnimationFrame(anim)}
}
