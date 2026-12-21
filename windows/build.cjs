const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const edition = process.argv[2] ?? '最终版';
const output = path.join(root, `剑渡云关-${edition}`);
const launcher = path.join(__dirname, 'Launcher.cs');
const csc = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe';

// 只复制逐项列出的文件，不遍历项目、运行时目录或已有排行榜。
const assets = [
  'index.html', 'style.css', 'app.js', 'actors.js', 'lan.js', 'view.js', 'trial.js',
  'team.cjs', 'server.cjs', 'socket.cjs', 'scores.cjs',
  'vendor/three/build/three.min.js', 'vendor/three/LICENSE',
  'art/peaks.jpg', 'art/altar.jpg', 'art/title.jpg', 'art/ascent.mp3',
];
const copies = [
  ...assets.map(name => [path.join(root, name), `游戏数据/${name}`]),
  [process.execPath, '游戏数据/node.exe'],
  [path.join(path.dirname(process.execPath), 'LICENSE'), '游戏数据/Node-LICENSE.txt'],
  [path.join(root, '联机说明.txt'), '玩法说明.txt'],
];

function compile(name, options) {
  execFileSync(csc, [
    '/noconfig', '/nologo', '/langversion:5', '/codepage:65001', '/platform:x64',
    '/optimize+', '/reference:System.dll', ...options, `/out:${path.join(output, name)}`, launcher,
  ], { cwd: __dirname, stdio: 'inherit', windowsHide: true });
}

function build() {
  if (process.argv.length > 3 || !/^[\p{L}\p{N}_-]{1,32}$/u.test(edition)) {
    throw new Error('版本名限 1–32 个文字、数字、下划线或短横线，请勿传入路径。');
  }
  if (process.platform !== 'win32' || process.arch !== 'x64' || !process.version.startsWith('v24.') ||
      process.release.name !== 'node' || process.versions.electron || path.basename(process.execPath).toLowerCase() !== 'node.exe') {
    throw new Error('请使用官方 Windows x64 Node.js 24 的 node.exe 执行构包。');
  }
  if (fs.existsSync(output)) throw new Error(`输出已存在，请换用其他版本名：${output}`);
  for (const file of [csc, launcher, ...copies.map(([source]) => source)]) {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size) throw new Error(`缺少非空普通文件：${file}`);
  }

  // 顶层必须是本次新建的目录，即使并发构包也不能接管已有目录。
  fs.mkdirSync(output);
  compile('剑渡云关.exe', ['/target:winexe', '/reference:System.Core.dll', '/reference:System.Net.Http.dll', '/reference:System.Windows.Forms.dll']);
  compile('启动联机服务器.exe', ['/target:exe', '/define:SERVER']);
  for (const [source, name] of copies) {
    const dest = path.join(output, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
  }
  console.log(`构包完成：${output}`);
}

try {
  build();
} catch (error) {
  console.error(`构包失败：${error.message}`);
  process.exitCode = 1;
}
