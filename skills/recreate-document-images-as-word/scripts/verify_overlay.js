const {PNG}=require('pngjs'),fs=require('fs');
const [,,photo,render,out]=process.argv;
const a=PNG.sync.read(fs.readFileSync(photo)),b=PNG.sync.read(fs.readFileSync(render));
const o=new PNG({width:a.width,height:a.height});
for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){const i=(y*a.width+x)*4;
 const g=(a.data[i]+a.data[i+1]+a.data[i+2])/3; const yy=Math.min(y,b.height-1),xx=Math.min(x,b.width-1),j=(yy*b.width+xx)*4;
 const r=(b.data[j]+b.data[j+1]+b.data[j+2])/3; const ink=1-r/255;
 const base=180+ (g/255)*75; // lightened photo
 o.data[i]=Math.round(base*(1-ink)+255*ink); o.data[i+1]=Math.round(base*(1-ink)); o.data[i+2]=Math.round(base*(1-ink)); o.data[i+3]=255;
 if(g<110){o.data[i]=Math.round(o.data[i]*0.3);o.data[i+1]=Math.round(o.data[i+1]*0.3);o.data[i+2]=Math.round(o.data[i+2]*0.3+140);} }
fs.writeFileSync(out,PNG.sync.write(o));
