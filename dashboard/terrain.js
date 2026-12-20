'use strict';
// Native regional samples, approximately 1 km apart. Smooth interpolation is for display only.
// The water layer shows coverage within a cell, never an inferred shoreline.
function buildRelief(grid){
  const step=grid.step,ny=(grid.height.length-1)*step+1,nx=(grid.height[0].length-1)*step+1;
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  function sample(a,x,y){
    x=clamp(x,0,a[0].length-1);y=clamp(y,0,a.length-1);
    const i=Math.floor(y),j=Math.floor(x),v=y-i,u=x-j;
    const row=a[i],next=a[Math.min(i+1,a.length-1)],k=Math.min(j+1,a[0].length-1);
    return (row[j]*(1-u)+row[k]*u)*(1-v)+(next[j]*(1-u)+next[k]*u)*v
  }
  const offset=new Float32Array(ny);
  for(let i=0;i<ny;i++){
    const q=Math.floor(i/step),r=i/step-q;
    offset[i]=grid.offsets[q]*(1-r)+(grid.offsets[q+1]??0)*r
  }
  const z=new Float32Array(nx*ny), layers=['relief','pooling','water'].map(()=>new Uint8ClampedArray(nx*ny*3));
  for(let i=0;i<ny;i++)for(let j=0;j<nx;j++)z[i*nx+j]=sample(grid.height,j/step,i/step);
  // Smooth the cell transitions, preserving the sampled grid as the source of the labels.
  for(let pass=0;pass<4;pass++){
    const old=z.slice();
    for(let i=1;i<ny-1;i++)for(let j=1;j<nx-1;j++){
      const k=i*nx+j;z[k]=(old[k]*4+old[k-1]+old[k+1]+old[k-nx]+old[k+nx])/8
    }
  }
  const mix=(a,b,t)=>a.map((c,k)=>c+(b[k]-c)*t);
  for(let i=0;i<ny;i++)for(let j=0;j<nx;j++){
    const k=i*nx+j,x=j/step,y=i/step;
    const dx=(z[k+(j<nx-1?1:0)]-z[k-(j?1:0)])/105;
    const dy=(z[k+(i<ny-1?nx:0)]-z[k-(i?nx:0)])/105;
    const lum=clamp((.48+dx*.42+dy*.72)/Math.hypot(dx,dy,1),-.46,1);
    const altitude=clamp((z[k]-650)/1720);
    const cold=parseInt(grid.fine.slice(2*k,2*k+2),16)/255;
    const crop=sample(grid.crops,x,y),water=sample(grid.water,x,y);
    const cover=clamp(water/.095);
    const land=altitude<.64?mix([21,57,67],[91,126,106],altitude/.64):mix([91,126,106],[213,201,175],(altitude-.64)/.36);
    const blend=mix(land,[164,160,100],clamp(crop*1.3));
    const shades=[blend,mix([47,62,90],[111,234,248],Math.sqrt(cold)),mix([21,43,58],[117,139,148],altitude)];
    shades.forEach((base,m)=>{
      // A subtle 200 m contour interval, independent of the weather model.
      const line=Math.max(0,1-Math.abs(z[k]/200-Math.round(z[k]/200))*11);
      // The finer pooling grid traces the drainage network within each elevation cell.
      const shade=m===0?1-.26*cold:1;
      const ink=base.map((c,b)=>c*(.68+.64*lum)*shade+line*13+(b===2?7:0));
      const lake=mix([25,118,161],[113,220,245],clamp(water*4.8));
      const rgb=mix(ink,lake,m===2?clamp(cover*1.65):m===1?0:cover);
      for(let b=0;b<3;b++)layers[m][k*3+b]=rgb[b];
    });
  }
  return {nx,ny,step,z,layers,offset}
}

// Draw a shaded relief into a depth buffer. Interpolate light across the triangles
// instead of outlining each face, so the topography stays readable when rotating.
function renderRelief(mesh,W,H,angle,pitch,mode,zoom){
  const {nx,ny,step,z,layers}=mesh,ink=layers[mode];
  const cos=Math.cos(angle),sin=Math.sin(angle),aa=Math.abs(cos),bb=Math.abs(sin);
  const spanX=(nx-1)/step,spanY=(ny-1)/step;
  const k=zoom*Math.min(.94*W/(spanX*aa+spanY*bb),.91*H/((spanX*bb+spanY*aa)*pitch+8.4));
  const elev=.0043,depth=new Float32Array(W*H).fill(-Infinity);
  const pixels=new Uint8ClampedArray(W*H*4);
  const hits=new Uint16Array(W*H);
  const N=nx*ny,X=new Float32Array(N*2),Y=new Float32Array(N*2),D=new Float32Array(N*2);
  for(let i=0;i<ny;i++)for(let j=0;j<nx;j++){
    const idx=i*nx+j,x=j/step-spanX/2+mesh.offset[i],y=i/step-spanY/2,d=x*sin+y*cos;
    X[idx]=X[idx+N]=W*.5+(x*cos-y*sin)*k;
    Y[idx]=H*.47+(d*pitch-(z[idx]-1500)*elev)*k;
    Y[idx+N]=H*.47+(d*pitch+4.4)*k;
    D[idx]=D[idx+N]=d
  }
  function triangle(a,b,c,wall){
    const ax=X[a],ay=Y[a],bx=X[b],by=Y[b],cx=X[c],cy=Y[c];
    const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.ceil(Math.max(ax,bx,cx)));
    const y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.ceil(Math.max(ay,by,cy)));
    const denom=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
    if(Math.abs(denom)<1e-5)return;
    const du=(by-cy)/denom,dv=(cy-ay)/denom,eu=(cx-bx)/denom,ev=(ax-cx)/denom;
    for(let y=y0;y<=y1;y++){
      let u=(x0-cx)*du+(y-cy)*eu,v=(x0-cx)*dv+(y-cy)*ev;
      for(let x=x0;x<=x1;x++,u+=du,v+=dv){
        const w=1-u-v;
        if(u<-.0001||v<-.0001||w<-.0001)continue;
        const index=y*W+x,d=u*D[a]+v*D[b]+w*D[c];
        if(depth[index]>d)continue;
        depth[index]=d;
        const j=index*4;
        if(wall){
          hits[index]=0;
          const t=(a<N?u:0)+(b<N?v:0)+(c<N?w:0);
          pixels[j]=9+19*t;pixels[j+1]=20+34*t;pixels[j+2]=34+33*t;
        }else{
          hits[index]=1+(u>v&&u>w?a:v>w?b:c);
          for(let q=0;q<3;q++)pixels[j+q]=u*ink[3*a+q]+v*ink[3*b+q]+w*ink[3*c+q]
        }
        pixels[j+3]=255
      }
    }
  }
  function edge(a,b){triangle(a,b,b+N,true);triangle(a,b+N,a+N,true)}
  for(let i=0;i<ny-1;i++)for(let j=0;j<nx-1;j++){
    const a=i*nx+j,b=a+1,c=b+nx,d=a+nx;
    triangle(a,b,c,false);triangle(a,c,d,false);
    if(!i)edge(a,b);if(!j)edge(a,d);
    if(i===ny-2)edge(c,d);if(j===nx-2)edge(b,c)
  }
  function pick(x,y){
    if(x<0||x>=W||y<0||y>=H)return null;
    const n=hits[Math.floor(y)*W+Math.floor(x)]-1;
    return n<0?null:[Math.round(Math.floor(n/nx)/step),Math.round(n%nx/step)]
  }
  return {pixels,pick,position:([i,j])=>{const n=(i*nx+j)*step;return [X[n],Y[n]]}}
}
let reliefCache;
function mountTerrain(canvas, data, active){
  const ctx=canvas.getContext('2d'),mesh=reliefCache??=buildRelief(data);
  const id=name=>document.getElementById(name);
  const resting=-.22;
  const heights=data.height.flat(),coverage=Math.round(Math.max(...data.water.flat())*100);
  const range=[Math.min(...heights),Math.max(...heights)].map(n=>n.toLocaleString('en-IN')).join('–');
  let angle=resting,pitch=.54,mode=0,down=null,anim=0,quality=0,zoom=1,disposed=false;
  let probe=null;
  const hint='Tap the terrain for elevation, water and pooling';
  function inspect(e){
    if(!probe)return;
    const cell=probe(e.offsetX,e.offsetY);
    const readout=id('sample');
    if(!cell){readout.textContent=hint;return}
    const [i,j]=cell;
    readout.textContent=data.height[i][j].toLocaleString('en-IN')+' m   ·   '+
      (data.water[i][j]*100).toFixed(1)+'% water   ·   '+data.cold[i][j].toFixed(2)+' pooling index'
  }
  function draw(moving=false){
    if(disposed)return;
    const W=canvas.clientWidth,H=canvas.clientHeight;
    if(!W||!H)return;
    const scale=Math.min(moving?.8:1.65,devicePixelRatio||1,(moving?690:1380)/W);
    const w=Math.round(W*scale),h=Math.round(H*scale);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    const map=renderRelief(mesh,w,h,angle,pitch,mode,zoom);
    probe=(x,y)=>map.pick(x*scale,y*scale);
    const img=ctx.createImageData(w,h);
    img.data.set(map.pixels);ctx.putImageData(img,0,0);
    ctx.setTransform(scale,0,0,scale,0,0);
    function label(pos,title,offset,top,colour){
      const [x,y]=map.position(pos).map(v=>v/scale),X=Math.max(47,Math.min(W-47,x+offset)),Y=Math.max(22,Math.min(H-22,y+top));
      ctx.strokeStyle=ctx.fillStyle=colour;ctx.lineWidth=1.45;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,3.6,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#071829ee';ctx.beginPath();ctx.roundRect(X-41,Y-14,82,28,8);ctx.fill();ctx.stroke();
      ctx.fillStyle=colour;ctx.font='600 12px Manrope, sans-serif';ctx.textAlign='center';ctx.fillText(title,X,Y+4)
    }
    if(mode===2){
      // Anchor the callout to the strongest measured cell, without drawing a fake shoreline.
      let best=[0,0];
      data.water.forEach((row,i)=>row.forEach((v,j)=>{if(v>data.water[best[0]][best[1]])best=[i,j]}));
      label(best,Math.round(data.water[best[0]][best[1]]*100)+'% water',-64,41,'#8edbff')
    }
    data.fields.forEach((pos,n)=>label(pos,n?'Hillside':'Valley',(n?-1:1)*Math.min(86,W*.22),n?-91:-50,active===n?'#ffdb9e':'#e7fcff'));
    id('bearing').style.transform='rotate('+angle+'rad)'
  }
  function quick(){
    cancelAnimationFrame(anim);clearTimeout(quality);
    if(document.body.classList.contains('still')){draw();return}
    anim=requestAnimationFrame(()=>draw(true));quality=setTimeout(()=>draw(),130)
  }
  function layers(m){
    mode=m;
    ['land','pool','lakes'].forEach((key,n)=>id(key).setAttribute('aria-pressed',String(n===m)));
    id('legend').textContent=['Elevation · '+range+' m','Cold-air pooling · low to high','Water coverage · 0–'+coverage+'% per cell'][m];
    id('layerKey').dataset.mode=m;
    draw()
  }
  function camera(a,p,z){
    id('sample').textContent=hint;
    angle=a;pitch=Math.max(.28,Math.min(.88,p));zoom=Math.min(1.35,Math.max(.76,z));quick()
  }
  canvas.onpointerdown=e=>{cancelAnimationFrame(anim);down=[e.clientX,e.clientY,angle,pitch];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{
    if(!down){if(e.pointerType==='mouse')inspect(e);return}
    const dx=e.clientX-down[0],dy=e.clientY-down[1];
    if(Math.hypot(dx,dy)>3||down[4]){
      down[4]=true;camera(down[2]+dx*.008,down[3]+dy*.003,zoom)
    }
  };
  canvas.onpointerup=e=>{if(down&&!down[4])inspect(e)};
  canvas.onpointerleave=e=>{if(e.pointerType==='mouse')id('sample').textContent=hint};
  canvas.onlostpointercapture=()=>{
    down=null;cancelAnimationFrame(anim);clearTimeout(quality);draw()
  };
  canvas.onkeydown=e=>{
    const amount={ArrowLeft:[-.16,0],ArrowRight:[.16,0],ArrowDown:[0,.06],ArrowUp:[0,-.06]}[e.key];
    if(amount){e.preventDefault();camera(angle+amount[0],pitch+amount[1],zoom)}
  };
  id('center').onclick=()=>{camera(resting,.54,1);draw()};
  id('closer').onclick=()=>camera(angle,pitch,zoom+.12);
  id('farther').onclick=()=>camera(angle,pitch,zoom-.12);
  ['land','pool','lakes'].forEach((key,n)=>id(key).onclick=()=>layers(n));
  const observer=new ResizeObserver(()=>draw());observer.observe(canvas);
  id('sample').textContent=hint;
  layers(0);
  canvas.chooseField=next=>{active=next;draw()};
  return ()=>{disposed=true;observer.disconnect();cancelAnimationFrame(anim);clearTimeout(quality)}
}
