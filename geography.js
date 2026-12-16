function regionIndex(data) {
  const shapes = [];
  for (const [name, polys] of data)
    for (const rings of polys) {
      let west = 180,
        east = -180,
        south = 90,
        north = -90;
      for(const ring of rings) for(let i=0;i<ring.length;i+=2){
 const x=ring[i]/1000,y=ring[i+1]/1000;
 west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);
 }
      shapes.push({ name, rings, west, east, south, north });
    }
  function inside(r, x, y) {
    let hit = false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if (
        r[i + 1] > y !== r[j + 1] > y &&
        x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]
      )
        hit = !hit;
    }
    return hit;
  }
  function at(x, y) {
    for (const s of shapes)
      if (
        x >= s.west &&
        x <= s.east &&
        y >= s.south &&
        y <= s.north &&
        inside(s.rings[0], x * 1000, y * 1000) &&
        !s.rings.slice(1).some((r) => inside(r, x * 1000, y * 1000))
      )
        return s.name;
    return "";
  }

  // Rasterise the land once. The hidden source rings remain available for exact lookups.
  function surface(){
    const texture=document.createElement("canvas"),width=texture.width=4096,height=texture.height=2048;
    const brush=texture.getContext("2d");
    for(const {rings} of shapes){
      brush.beginPath();
      for(const ring of rings){
        for(let i=0;i<ring.length;i+=2){
          const x=(ring[i]/360000+.5)*width,y=(.5-ring[i+1]/180000)*height;
          if(i===0)brush.moveTo(x,y);else brush.lineTo(x,y);
        }
        brush.closePath();
      }
      brush.fill("evenodd");
    }
    const pixels=brush.getImageData(0,0,width,height).data;
    const mask=new Uint8Array(width*height);
    for(let i=0;i<mask.length;i++) mask[i]=pixels[i*4+3]>96;
    const layer=document.createElement("canvas"),paint=layer.getContext("2d");
    let key,lookup,output;
    return (ctx,R,cx,cy,lng,lat,map,w,h)=>{
      const scale=Math.min(1.45,Math.sqrt(900000/(w*h)));
      const left=map?0:Math.max(0,cx-R),top=map?0:Math.max(0,cy-R);
      const right=map?w:Math.min(w,cx+R),bottom=map?h:Math.min(h,cy+R);
      const cols=Math.ceil((right-left)*scale),rows=Math.ceil((bottom-top)*scale);
      const view=[R,cx,cy,lat,map,cols,rows].join("/");
      if(view!==key){
        key=view;layer.width=cols;layer.height=rows;
        output=paint.createImageData(cols,rows);lookup=new Int32Array(cols*rows).fill(-1);
        const angle=lat*Math.PI/180,cb=Math.cos(angle),sb=Math.sin(angle);
        for(let y=0,i=0;y<rows;y++)for(let x=0;x<cols;x++,i++){
          const u=(left+(x+.5)/scale-cx)/R,v=(cy-top-(y+.5)/scale)/R;
          if(!map&&u*u+v*v>1)continue;
          const z=Math.sqrt(Math.max(0,1-u*u-v*v));
          const a=map?u:Math.atan2(u,z*cb-v*sb),b=map?angle+v:Math.asin(Math.min(1,Math.max(-1,v*cb+z*sb)));
          if(Math.abs(b)>Math.PI/2)continue;
          lookup[i]=Math.min(height-1,Math.floor((.5-b/Math.PI)*height))*width+(Math.floor((.5+a/(2*Math.PI))*width)&4095);
          const light=map?.65:.52*z+.24*v-.16*u;
          output.data.set([94+57*light,157+58*light,174+42*light,255],4*i);
        }
      }
      const shift=Math.round(lng*width/360);
      for(let i=0;i<lookup.length;i++){
        const p=lookup[i];if(p>=0)output.data[4*i+3]=mask[(p&~4095)+((p+shift)&4095)]*255;
      }
      paint.putImageData(output,0,0);ctx.drawImage(layer,left,top,cols/scale,rows/scale);
    };
  }
  return { at, surface };
}
if (typeof module !== "undefined") module.exports = regionIndex;
