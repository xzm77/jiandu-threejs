(() => {
  'use strict';

  const T = globalThis.THREE;
  const sides = [-1, 1];
  const ink = 0x141629, hair = 0x25243c, sheen = 0x40405d;
  const white = 0xfff9e9, pearl = 0xc3dbe2, skin = 0xffd3a4;
  const bronze = 0x9c502b, gold = 0xffb938, gilt = 0xffe79b;
  const wine = 0x811a35, red = 0xd92029, scarlet = 0xff4932;
  const night = 0x211d34, iron = 0x393752, plum = 0x552746;
  const bright = hex => new T.Color(hex).multiplyScalar(2.3);
  const ember = bright(0xff4615), sun = bright(0xffc632), ice = bright(0xbfffff);
  const robes = {
    sword:   { dark: 0x094658, silk: 0x079491, light: 0x57efda, stone: bright(0x37ffdd) },
    fire:    { dark: 0x781c32, silk: 0xe13221, light: 0xff941e, stone: ember },
    thunder: { dark: 0x382063, silk: 0x7d42ce, light: 0xc58dff, stone: bright(0xc285ff) }
  };

  // 共用一组不透明材质；换档只改本实例的引用，不改同类角色的颜色。
  const flashes = Array.from({ length: 9 }, (_, i) => {
    const f = i / 8;
    return new T.MeshLambertMaterial({
      vertexColors: true, side: T.DoubleSide,
      color: new T.Color().setScalar(1.15 * (1 - f)),
      emissive: new T.Color().setScalar(1.6 * f)
    });
  });

  const rings = {};
  const tint = new T.Color();
  const band = (colors, i) => Array.isArray(colors) ? colors[i] : colors;

  // 每个活动关节只烘焙一个非索引网格。四边截面保留中脊，其余截面正面留平。
  function ring(n) {
    if (!rings[n]) {
      const half = n === 4 ? 0 : Math.PI / n;
      const sx = n % 4 ? 1 : Math.cos(half);
      rings[n] = Array.from({ length: n }, (_, i) => {
        const a = i * 2 * Math.PI / n + half;
        return [Math.sin(a) / sx, Math.cos(a) / Math.cos(half)];
      });
    }
    return rings[n];
  }

  class Batch {
    constructor() {
      this.xyz = [];
      this.rgb = [];
    }

    tri(c, a, b, d) {
      this.xyz.push(...a, ...b, ...d);
      const { r, g, b: blue } = tint.set(c);
      this.rgb.push(r, g, blue, r, g, blue, r, g, blue);
    }

    quad(c, a, b, d, e) {
      this.tri(c, a, b, d);
      this.tri(c, a, d, e);
    }

    // [中心 x,y,z, 半宽, 半深]，省略宽度收尖。弯管沿切线平移截面坐标系。
    loft(colors, path, n = 8, bend = false) {
      const centers = path.map(p => new T.Vector3(p[0], p[1], p[2]));
      const side = new T.Vector3(1, 0, 0), front = new T.Vector3(0, 0, 1);
      const dir = new T.Vector3();
      const rows = centers.map((p, i) => {
        const [, , , w, d = w] = path[i];
        if (!w) return [p.toArray()];
        if (bend) {
          dir.subVectors(centers[i + 1] || p, centers[i - 1] || p).normalize();
          if (Math.abs(dir.dot(front)) > 0.99) front.set(0, 1, 0);
          side.crossVectors(dir, front).normalize();
          front.crossVectors(side, dir);
        }
        return ring(n).map(([u, v]) => p.clone().addScaledVector(side, u * w)
          .addScaledVector(front, v * d).toArray());
      });
      for (let j = 1; j < rows.length; j++) {
        const a = rows[j - 1], b = rows[j], c = band(colors, j - 1);
        for (let i = 0; i < n; i++) {
          const k = (i + 1) % n;
          if (a.length > 1) this.tri(c, a[i], a[k], b[k] || b[0]);
          if (b.length > 1) this.tri(c, a[i] || a[0], b[k], b[i]);
        }
      }
      const a = rows[0], b = rows[rows.length - 1];
      for (let i = 2; i < a.length; i++) this.tri(band(colors, 0), a[0], a[i], a[i - 1]);
      for (let i = 2; i < b.length; i++) this.tri(band(colors, rows.length - 2), b[0], b[i - 1], b[i]);
    }

    tube(colors, path, n = 6) {
      this.loft(colors, path, n, true);
    }

    // 绸带每一行用中心及指向一侧边缘的向量表示，可沿路径翻面。
    strip(colors, path) {
      let l, r;
      path.forEach(([x, y, z, a = 0, b = 0, c = 0], i) => {
        const u = [x - a, y - b, z - c], v = [x + a, y + b, z + c];
        if (i) {
          const color = band(colors, i - 1);
          if (l !== r) this.tri(color, l, r, u);
          if (a || b || c) this.tri(color, r, v, u);
        }
        l = u;
        r = a || b || c ? v : u;
      });
    }

    orb(c, x, y, z, w, h, d, n = 6) {
      this.loft(c, [[x, y - h, z], [x, y - h * .42, z, w, d],
        [x, y + h * .42, z, w, d], [x, y + h, z]], n);
    }

    gem(c, x, y, z, w, h, d) {
      this.loft(c, [[x, y - h, z], [x, y, z, w, d], [x, y + h, z]], 4);
    }

    bake(pivot) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
      g.translate(-pivot.x, -pivot.y, -pivot.z);
      g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    }
  }

  function inlay(b, c, x, y, z, w, h, face = 1) {
    b.gem(gold, x, y, z, w, h, w * .47);
    b.gem(c, x, y, z + face * w * .29, w * .62, h * .66, w * .39);
  }

  function hero(part, kind) {
    const c = robes[kind];
    const b = part('body', 0, .78, 0);
    b.loft([c.dark, gold, c.silk, c.dark], [
      [0, .215, -.083, .36, .277], [0, .25, -.08, .354, .274],
      [0, .27, -.076, .35, .273], [0, .52, -.042, .286, .226], [0, .8, 0, .21, .16]
    ], 10);
    b.loft([c.silk, gold, white, pearl], [
      [0, .312, -.071, .412, .323], [0, .353, -.066, .396, .314],
      [0, .375, -.06, .392, .309], [0, .686, -.014, .249, .211], [0, .8, 0, .21, .167]
    ], 10);
    b.strip([gold, c.silk, c.dark], [[0, .263, .258, .185], [0, .291, .263, .181],
      [0, .616, .228, .121], [0, .784, .191, .092]]);
    b.loft([c.dark, white, pearl], [[0, .765, 0, .199, .161], [0, .864, 0, .219, .174],
      [0, 1.115, 0, .283, .185], [0, 1.235, -.012, .156, .124]]);
    b.loft(skin, [[0, 1.12, 0, .098, .11], [0, 1.35, 0, .101, .107]]);
    for (const s of sides) {
      b.strip(c.silk, [[s * .159, 1.218, .124, .052], [s * .105, 1.128, .193, .061],
        [-s * .112, .86, .192 + s * .006, .052]]);
      b.strip(gold, [[s * .102, 1.214, .139, .013], [s * .049, 1.128, .196, .012],
        [-s * .154, .858, .195 + s * .006, .012]]);
      b.strip(gilt, [[s * .181, .294, .266, .014], [s * .119, .615, .232, .011],
        [s * .09, .772, .194, .009]]);
      const leg = part(s < 0 ? 'legL' : 'legR', 0, 0, 0);
      const x = .135 * s;
      leg.loft([ink, hair, c.dark, gold, pearl], [[x, 0, .047, .1, .145], [x, .047, .047, .103, .151],
        [x, .122, .032, .094, .131], [x, .173, 0, .084, .094],
        [x, .199, 0, .092, .097], [x, .46, 0, .121, .126]], 6);
      const arm = part(s < 0 ? 'armL' : 'armR', s * .258, 1.13, 0, 'body');
      arm.loft([c.dark, gold, c.silk, white, pearl], [
        [s * .438, .662, .005, .123, .144], [s * .44, .695, 0, .135, .152],
        [s * .44, .723, 0, .136, .157], [s * .429, .794, .013, .14, .174],
        [s * .343, 1.112, 0, .132, .144], [s * .272, 1.18, 0, .106, .112]
      ]);
      arm.loft([gold, c.silk, s > 0 ? white : c.light], [[s * .341, 1.038, 0, .166, .182],
        [s * .332, 1.064, 0, .163, .181], [s * .299, 1.143, 0, .148, .164],
        [s * .235, 1.212, -.014, .08, .109]], 6);
      const y = s > 0 ? .964 : .829;
      arm.tube([c.dark, gold, c.dark], [[s * .394, .933, .043, .107], [s * .44, y, .206, .09],
        [s * .444, y, .244, .086], [s * .446, y, .277, .066]]);
      arm.orb(skin, s * .448, y, .309, .071, .078, .08);
      if (s > 0) arm.tube(skin, [[.467, y + .02, .345, .033], [.481, y + .157, .329, .026]]);
    }
    b.loft([gold, c.dark, red, gold], [[0, .724, 0, .241, .208], [0, .748, 0, .235, .21],
      [0, .784, 0, .234, .209], [0, .862, 0, .232, .207], [0, .881, 0, .224, .203]]);
    inlay(b, c.stone, 0, .806, .216, .088, .108);
    b.strip([red, scarlet, red], [[-.1, .828, -.202, 0, .046], [-.345, .694, -.243, .041, -.048],
      [-.482, .464, -.327, .051, -.02], [-.608, .374, -.433]]);
    heroHead(part, kind, c);
    const focus = part('focus', .707, 1.026, .246, 'body');
    if (kind === 'sword') spiritSword(focus, c);
    if (kind === 'fire') fireSeal(focus);
    if (kind === 'thunder') thunderSeal(focus, c);
  }

  function heroHead(part, kind, c) {
    const b = part('head', 0, 1.237, 0, 'body');
    b.loft([0xe7926e, skin, skin, skin], [[0, 1.205, .066, .054, .083], [0, 1.281, .052, .216, .204],
      [0, 1.382, .034, .289, .258], [0, 1.573, .027, .296, .267], [0, 1.72, 0, .24, .222]]);
    b.loft([ink, hair, hair, sheen, hair], [[0, 1.228, -.127, .158, .121], [0, 1.325, -.097, .309, .208],
      [0, 1.569, -.023, .329, .324], [0, 1.671, -.005, .345, .328],
      [0, 1.817, -.036, .251, .231], [0, 1.89, -.081, .092, .105]], 10);
    for (const s of sides) {
      const x = s * .113;
      b.orb(ink, x, 1.421, .293, .043, .071, .025);
      b.gem(c.light, x, 1.396, .317, .024, .019, .006);
      b.gem(white, x - .012, 1.449, .319, .014, .016, .007);
      b.tube(ink, [[s * .044, 1.48, .301], [s * .117, 1.51, .306, .018, .012],
        [s * .205, 1.516, .235]], 4);
      b.orb(skin, s * .3, 1.421, .038, .052, .079, .05);
      b.gem(gold, s * .322, 1.326, .066, .03, .064, .03);
      b.tube([hair, ink, hair], [[.018, 1.746, .228, .058, .042],
        [s * .172, 1.639, .282, .102, .063], [s * .267, 1.519, .193, .067, .062],
        [s * .233, 1.319, .196]], 4);
      b.tube(hair, [[s * .28, 1.617, .052, .076], [s * .299, 1.345, .105, .046],
        [s * .261, 1.077, .174]], 4);
      b.tube(sheen, [[s * .072, 1.817, -.14], [s * .22, 1.629, -.26, .061, .052],
        [s * .194, 1.233, -.223]], 4);
    }
    b.tube(hair, [[.095, 1.698, .291, .059, .048], [-.017, 1.598, .317, .05, .044],
      [-.066, 1.517, .315]], 4);
    b.tri(0xaa524e, [-.041, 1.318, .279], [.04, 1.323, .279], [.008, 1.304, .276]);
    b.loft([red, gold, hair, sheen], [[0, 1.778, -.064, .133, .129], [0, 1.856, -.088, .142, .144],
      [0, 1.911, -.103, .126, .132], [0, 2.019, -.135, .135, .122], [0, 2.075, -.145, .052, .069]]);
    b.tube(gold, [[-.244, 1.893, -.06, .019], [.255, 1.893, -.06, .019]]);
    for (const s of sides) {
      if (kind === 'sword') {
        b.tube(gilt, [[0, 1.795, .114, .032], [s * .13, 1.865, .06, .036], [s * .186, 1.984, 0]], 4);
      } else if (kind === 'fire') {
        b.tube([gold, red, c.light], [[0, 1.81, .128, .036], [s * .132, 1.873, .082, .079],
          [s * .21, 1.984, .069, .047], [s * .204, 2.105, .036]], 4);
      } else {
        b.tube([gold, c.light, c.silk], [[0, 1.804, .139, .028], [s * .18, 1.85, .044, .06],
          [s * .162, 1.939, .044, .053], [s * .318, 2.039, -.02]], 4);
      }
    }
    inlay(b, c.stone, 0, 1.843, .14, .075, kind === 'fire' ? .191 : .131);

    const tail = part('tail', 0, 1.851, -.206, 'head');
    tail.tube([sheen, hair, hair, ink, hair], [[0, 1.92, -.187, .076, .096], [.021, 1.723, -.322, .16, .119],
      [.059, 1.407, -.394, .193, .127], [.034, 1.074, -.437, .173, .103],
      [-.095, .768, -.518, .091, .064], [-.217, .639, -.582]], 8);
    for (const s of sides) {
      tail.tube(hair, [[s * .064, 1.713, -.34, .071], [s * .162, 1.313, -.392, .081],
        [s * .143, .987, -.437, .056], [s * .274, .762, -.486]], 4);
      tail.strip([red, scarlet, red, scarlet], [[0, 1.858, -.214, 0, .049],
        [s * .241, 1.81, -.315, s * .029, .054, .026], [s * .391, 1.583, -.421, s * .054, .014, .036],
        [s * .455, 1.396 + s * .063, -.597, s * .043, -.035, .051],
        [s * .595, 1.221 + s * .127, -.734, s * .021, -.04, .021]]);
    }
  }

  function spiritSword(b, c) {
    const x = .707, z = .246;
    b.loft([gold, c.dark, gold, c.dark, gold], [[x, .675, z, .052], [x, .737, z, .048],
      [x, .873, z, .034], [x, .899, z, .04], [x, 1.013, z, .042], [x, 1.084, z, .072]], 6);
    b.loft([c.silk, c.light, ice], [[x, 1.045, z, .064, .046], [x, 1.18, z, .108, .047],
      [x, 1.842, z, .069, .039], [x, 2.058, z]], 4);
    for (const s of sides) {
      b.strip(ice, [[x, 1.138, z + s * .052, .021], [x, 1.819, z + s * .042, .018],
        [x, 1.987, z + s * .017]]);
      b.tube([gold, gilt], [[x, 1.061, z, .055], [x + s * .126, 1.082, z, .049],
        [x + s * .211, 1.179, z]], 4);
      inlay(b, c.stone, x, 1.073, z + s * .057, .071, .106, s);
    }
    b.tube([gold, red, scarlet], [[x, .704, z, .029], [.723, .644, .268, .034],
      [.799, .521, .287, .046], [.811, .407, .31]], 4);
  }

  function fireSeal(b) {
    // 符纸两面均用折线画朱砂篆印。
    function paper(x, y, z, w, h, lean) {
      const p = (u, v, d) => [x + w * u + lean * v, y + h * v - lean * u * w / h, z - .053 * v + d];
      b.quad(gold, p(-1, -1, 0), p(1, -1, 0), p(1, 1, 0), p(-1, 1, 0));
      for (const s of sides) {
        const rect = (color, l, r, a, h, off) => b.quad(color, p(l, a, off * s), p(r, a, off * s),
          p(r, h, off * s), p(l, h, off * s));
        rect(gilt, -.85, .85, -.94, .94, .003);
        rect(red, -.68, .68, .41, .78, .006);
        rect(sun, -.23, .23, .52, .69, .009);
        rect(red, -.13, .14, -.78, .41, .006);
        rect(red, -.61, .57, .106, .233, .006);
        b.quad(red, p(-.63, -.26, .006 * s), p(-.48, -.403, .006 * s),
          p(.64, -.142, .006 * s), p(.48, -.024, .006 * s));
        rect(red, -.43, .43, -.801, -.664, .006);
      }
    }
    paper(.663, 1.564, .229, .121, .312, .039);
    paper(.911, 1.33, .164, .094, .258, .113);
    b.tube([red, ember, gold], [[.69, .967, .271], [.702, 1.107, .264, .143, .112],
      [.65, 1.243, .252, .086], [.732, 1.417, .294]]);
    b.gem(sun, .695, 1.104, .355, .068, .129, .053);
    b.tube(ember, [[.737, 1.037, .275], [.83, 1.167, .288, .054], [.856, 1.312, .242]], 4);
  }

  function thunderSeal(b, c) {
    const bolt = [[.97, 2.024], [.509, 1.519], [.714, 1.519], [.599, 1.154], [1.036, 1.693], [.815, 1.693]];
    for (const s of sides) {
      const bevel = ([x, y]) => [.766 + (x - .766) * .73, 1.607 + (y - 1.607) * .73, .232 + .051 * s];
      for (let i = 0; i < bolt.length; i++) {
        const a = bolt[i], d = bolt[(i + 1) % bolt.length];
        b.quad(i % 2 ? c.silk : c.light, [...a, .232], [...d, .232], bevel(d), bevel(a));
        b.tri(ice, bevel(a), bevel(d), [.766, 1.607, .232 + .09 * s]);
      }
    }
    b.gem(c.silk, .688, 1.106, .248, .148, .201, .122);
    inlay(b, ice, .688, 1.106, .353, .074, .113);
    b.gem(c.light, .928, 1.191, .25, .049, .112, .041);
  }
  const heights = { imp: 1.1, wisp: 1.45, brute: 1.65, boss: 3.7 };

  // 妖怪按单位身高建模，比例只施加到内部骨架。
  function enemy(part, kind) {
    const fly = kind === 'wisp', bull = kind === 'brute', king = kind === 'boss';
    const b = part('body', 0, fly ? .68 : .34, 0);
    const h = part('head', 0, .54, 0, 'body');
    const w = king ? .155 : fly ? .19 : bull ? .25 : .289;
    const y = king ? .71 : fly ? .689 : .581, z = bull ? .272 : .02;
    const r = king ? .245 : fly ? .13 : bull ? .324 : .204;
    const d = bull ? .416 : r * .83, back = bull ? -.094 : 0;
    b.loft([wine, gold, night, iron, red], [[0, fly ? .39 : .142, back, r * .62, d * .6],
      [0, .268 + (fly ? .18 : 0), back, r * .82, d * .79], [0, fly ? .468 : .299, back, r * .85, d * .8],
      [0, .497, back, r, d], [0, .579, back, r, d], [0, .635, back, r * .67, d * .71]]);
    const f = z + .83 * w;
    h.loft([night, ink, night, iron], [[0, y - w * .74, z, w * .39, w * .5],
      [0, y - w * .38, z, w * .86, w * .77], [0, y, z, w, w * .83],
      [0, y + w * .45, z, w * .94, w * .72], [0, y + w * .79, z, w * .43, w * .38]]);
    inlay(h, ember, 0, y + w * .41, f - .055 * w, w * .192, w * .288);
    inlay(b, ember, 0, fly ? .48 : .396, back + d, r * .313, r * .411);
    if (king) {
      b.loft([gold, wine, night], [[0, .065, -.056, .238, .16], [0, .085, -.055, .234, .16],
        [0, .234, -.024, .188, .14], [0, .345, 0, .16, .136]]);
      b.strip(red, [[0, .034, .143], [0, .124, .154, .085], [0, .308, .178, .059]]);
      inlay(b, red, 0, .363, -.217, .109, .164, -1);
    }
    if (bull) {
      h.orb(plum, 0, .419, .47, .179, .123, .13, 8);
      h.tube(gold, [[-.048, .411, .593, .018], [-.061, .344, .614, .019], [0, .308, .619, .018],
        [.061, .344, .614, .019], [.048, .411, .593, .018]]);
      b.tube([wine, red, scarlet], [[0, .531, -.119, .204], [0, .726, -.115, .183],
        [0, .826, -.171, .097], [0, .89, -.333]]);
    } else {
      h.tube([wine, red, king ? gold : ember], [[0, y + .067, -.025, .107],
        [0, .824, -.036, .088], [.032, .916, -.061, .054], [0, king ? .945 : 1, -.123]], 4);
    }
    for (const s of sides) {
      const x = s * w;
      h.tube(ember, [[x * .064, y, f + .01], [x * .45, y, f + .024, w * .219, .022],
        [x * .947, y + w * .317, f - w * .192]], 4);
      h.tube(sun, [[x * .086, y, f + .019], [x * .43, y, f + .046, w * .113, .013],
        [x * .848, y + w * .226, f - w * .083]], 4);
      if (bull) h.orb(ink, s * .072, .443, .593, .035, .028, .013);
      else h.tube(gilt, [[x * .41, y - .325 * w, f, w * .115], [x * .295, y - w * .684, f + .018]], 4);
      if (king || bull) {
        h.tube([bronze, gold, wine, gold, gilt], [[x * .67, y + .072, z, .079], [x * 1.13, y + .066, z, .086],
          [x * 1.36, y + .091, z, .073], [x * 1.76, y + .163, z, .062],
          [x * 1.89, .91, z + .023, .036], [x * 1.57, 1, z + .114]], 8);
      } else h.tube([night, red], [[x * .679, y, 0, .071], [x, y + .061, 0, .087], [x * 1.56, y + .211, -.061]], 4);
      if (fly) {
        const wing = part(s < 0 ? 'wingL' : 'wingR', x, .664, -.029, 'body');
        wing.tube([night, plum, scarlet], [[s * .102, .651, 0, .071], [s * .29, .732, -.089, .122, .059],
          [s * .412, .828, -.144, .064], [s * .505, .97, -.201]], 4);
        wing.tube([iron, red], [[s * .146, .674, 0, .04], [s * .29, .643, -.097, .083], [s * .455, .573, -.194]], 4);
        b.tube([plum, scarlet], [[s * .044, .482, 0, .059], [s * .066, .343, -.062, .048], [s * .019, .226, -.14]], 4);
        continue;
      }
      const leg = part(s < 0 ? 'legL' : 'legR', 0, 0, 0);
      const lx = s * (bull ? .195 : .113), lw = king ? .068 : .096;
      for (const k of bull ? sides : [1]) leg.loft([ink, iron, gold, night], [
        [lx * k, 0, back + (bull ? k * .216 : .041), lw, lw * 1.31],
        [lx * k, .056, back + (bull ? k * .216 : .041), lw, lw * 1.33],
        [lx * k, .115, back + (bull ? k * .216 : 0), lw * .85, lw],
        [lx * k, .143, back + (bull ? k * .216 : 0), lw, lw],
        [lx * k, .316, back + (bull ? k * .216 : 0), lw, lw]], 6);
      if (bull) continue;
      const arm = king ? part(s < 0 ? 'armL' : 'armR', s * .225, .552, 0, 'body') : b;
      arm.tube([iron, wine, gold, night], [[s * .174, king ? .55 : .36, 0, .088], [s * .276, .367, .03, .094],
        [s * .312, .322, .095, .103], [s * .316, .296, .119, .102], [s * .324, .246, .176, .083]]);
      for (const a of [-.047, .047]) arm.tube(king ? gilt : scarlet, [[s * .324 + a, .268, .173, .035],
        [s * .331 + a, .199, .232, .027], [s * .315 + a, .167, .284]], 4);
      if (king) arm.tube([bronze, red, iron, gold], [[s * .165, .531, 0, .092], [s * .258, .541, 0, .14],
        [s * .31, .581, 0, .121], [s * .379, .654, -.024, .055], [s * .432, .768, -.07]]);
    }
  }

  const cache = new Map();
  function build(kind) {
    const model = new T.Group(), parts = {};
    function part(name, x, y, z, parent) {
      const batch = new Batch();
      parts[name] = { batch, pivot: new T.Vector3(x, y, z), parent: parts[parent] };
      return batch;
    }
    if (robes[kind]) hero(part, kind);
    else enemy(part, kind);
    for (const [name, p] of Object.entries(parts)) {
      const mesh = p.mesh = new T.Mesh(p.batch.bake(p.pivot), flashes[0]);
      mesh.name = name;
      mesh.position.copy(p.pivot);
      if (p.parent) mesh.position.sub(p.parent.pivot);
      (p.parent ? p.parent.mesh : model).add(mesh);
    }
    model.scale.setScalar(heights[kind] || 1);
    return model;
  }

  function create(kind) {
    if (!cache.has(kind)) cache.set(kind, build(kind));
    const root = new T.Group(), model = cache.get(kind).clone(), p = {}, meshes = [];
    root.add(model);
    model.traverse(m => { if (m.isMesh) { p[m.name] = m; meshes.push(m); } });
    const base = p.body.position.y;
    function animate(t, moving = 0, attack = 0, hit = 0) {
      const idle = Math.sin(t * 3.2), wave = t * (kind === 'boss' ? 6 : 12);
      const step = Math.sin(wave) * moving, lift = Math.cos(wave) * moving;
      const flash = flashes[Math.round(hit * 8)];
      if (p.body.material !== flash) for (const m of meshes) m.material = flash;
      p.body.rotation.set(.083 * moving + .156 * attack - .19 * hit, .051 * step, .024 * step);
      p.body.position.set(0, base + idle * .009 + Math.abs(lift) * .035, attack * .081 - hit * .046);
      p.head.rotation.x = -.048 * moving + .08 * attack - .02 * idle;
      if (p.wingL) {
        p.body.position.y += .049 * idle;
        p.wingL.rotation.z = -(p.wingR.rotation.z = .24 * Math.sin(t * 9) + .34 * attack);
        return;
      }
      const stride = robes[kind] ? .158 : .082;
      p.legL.position.set(0, Math.max(0, lift) * stride * .7, step * stride);
      p.legR.position.set(0, Math.max(0, -lift) * stride * .7, -step * stride);
      if (p.armL) {
        p.armL.rotation.x = -.36 * step - .53 * attack;
        p.armR.rotation.x = .36 * step - 1.09 * attack;
      }
      if (p.focus) {
        p.tail.rotation.set(.22 * moving + .1 * attack, .13 * idle, .076 * step);
        p.focus.rotation.set((kind === 'sword' ? 1.19 : .35) * attack, .09 * idle, -.228 + .13 * attack);
        p.focus.position.set(.707, .246 + .047 * idle + .105 * attack, .246 + .419 * attack);
      }
    }
    return { root, animate };
  }

  globalThis.YunActors = { create };
})();
