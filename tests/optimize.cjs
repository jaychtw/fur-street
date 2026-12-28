const {chromium}=require('playwright-core');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
  try{
    const page=await browser.newPage();
    await page.goto(pathToFileURL(resolve('Fur-Street.html')).href);
    console.log(await page.evaluate(async()=>{
      const arts=['#scenery','.face'].map(sel=>getComputedStyle(document.querySelector(sel),sel==='.face'?'::before':null).backgroundImage);
      return Promise.all(arts.map(async x=>{
        const im=new Image();
        im.src=x.slice(5,-2);
        let state='ok';try{await im.decode()}catch(e){state=e.message;}
        return [x.length,x.slice(0,70),x.slice(-30),im.width,state];
      }));
    }));
    await page.goto(pathToFileURL(resolve('index.html')).href);
    for(const name of ['vendors','square']) {
      const uri=await page.evaluate(async bytes=>{
        const im=new Image();
        im.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(bytes),ch=>ch.charCodeAt(0))],{type:'image/png'}));
        await im.decode();
        const c=document.createElement('canvas');
        c.width=im.width;c.height=im.height;
        c.getContext('2d').drawImage(im,0,0);
        return c.toDataURL('image/webp',.91);
      },require('node:fs').readFileSync('assets/'+name+'.png','base64'));
      console.log('Size',name,uri.length);
      for(const part of uri.split(',')[1].match(/.{1,6750}/g))console.log('WebP-'+name,part);
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
