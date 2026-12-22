// 将经典脚本移到 body 末尾，让单文件版和分目录版保持相同的加载顺序。
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const scripts = [];
const html = read('index.html')
  .replace('<!doctype html>', () => `<!doctype html>\n<!-- Three.js r160\n${read('vendor/three/LICENSE')}-->`)
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}\n</style>`)
  .replace(/art\/[a-z]+\.(jpg|mp3)/g, (name, ext) => {
    const type = ext === 'mp3' ? 'audio/mpeg' : 'image/jpeg';
    return `data:${type};base64,${fs.readFileSync(path.join(__dirname, name)).toString('base64')}`;
  })
  .replace(/<script defer src="([^"]+)"><\/script>/g, (_, name) => {
    scripts.push(`<script>\n${read(name).replace(/<\/script/gi, '<\\/script')}\n</script>`);
    return '';
  })
  .replace('</body>', () => `${scripts.join('\n')}\n</body>`);
const preview = process.argv.includes('--thunder');
const dest = path.join(__dirname, preview ? '剑渡云关-紫霄天罚道-V4.html' : '剑渡云关.html');
const output = preview ? html.replace('<body>', '<body data-preview="thunder">')
  .replace('剑渡云关 · 七境飞升</title>', '剑渡云关 · 紫霄天罚道 V4</title>') : html;
fs.writeFileSync(dest, output);
console.log(`${dest} · ${scripts.length} scripts · ${Buffer.byteLength(output)} bytes`);
