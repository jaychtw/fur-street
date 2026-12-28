// Usage: node build.cjs [output-file]. No server or build dependency required.
const fs = require('node:fs');
const path = require('node:path');
function bundle(read, base64) {
  const css = read('street.css').replace(/url\("(assets\/[^"]+)"\)/g, (_, asset) => {
    const mime = asset.endsWith('.ttf') ? 'font/ttf' : 'image/webp';
    return 'url("data:' + mime + ';base64,' + base64(asset) + '")';
  });
  const notices = ['fraunces','nunito'].map(n => read('assets/'+n+'-OFL.txt')).join('\n');
  return read('index.html')
    .replace(/<link rel="stylesheet" href="street\.css(?:\?v=[a-f0-9]+)?">/, () => '<style>\n'+css+'\n</style>')
    .replace(/<script src="([^"?]+)(?:\?v=[a-f0-9]+)?"><\/script>/g, (_, file) => '<script>\n'+read(file)+'\n</script>')
    .replace('</body>', () => '<template id="font-licenses">'+notices.replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</template>\n</body>');
}
if (require.main===module) {
  const file = p => path.join(__dirname,p);
  const html=bundle(p=>fs.readFileSync(file(p),'utf8'),p=>fs.readFileSync(file(p),'base64'));
  fs.writeFileSync(process.argv[2]||file('Fur-Street.html'), html);
}
module.exports=bundle;
