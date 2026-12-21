// Runs the plugin converter outside Figma on a mock of the 茶水间[9] frame
// (structure mirrors Figma node 907:15) and writes test/out.html for a visual check.
// Usage: node test/mock-run.js
const fs = require('fs');
const path = require('path');
const MIXED = Symbol('mixed');
const plugin = require('../figma-plugin/code.js');
plugin._setMixed(MIXED);
const posterBytes = fs.readFileSync(path.join(__dirname, '../examples/tea-room-9/assets/poster2.jpg'));

const hex = (h) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });
const solid = (h) => [{ type: 'SOLID', color: hex(h), visible: true }];
const font = (style = 'Light', family = 'Noto Sans SC') => ({ family, style });
const lh = (v) => ({ unit: 'PIXELS', value: v });
const ls = (v) => ({ unit: 'PIXELS', value: v });

function text(name, runs, extra = {}) {
  // runs: [characters, {color, style, size, list, underline}]
  const segs = runs.map(([characters, o = {}]) => ({
    characters,
    fontSize: o.size || 25,
    fontName: font(o.style, o.family),
    fills: solid(o.color || '#ffffff'),
    textDecoration: o.underline ? 'UNDERLINE' : 'NONE',
    letterSpacing: ls(o.ls === undefined ? 1 : o.ls),
    lineHeight: lh(o.lh || 56),
    hyperlink: null,
    listOptions: { type: o.list || 'NONE' },
    textCase: 'ORIGINAL',
    paragraphSpacing: o.pgap === undefined ? 0 : o.pgap,
  }));
  return Object.assign({
    type: 'TEXT', name, visible: true, textAlignHorizontal: 'LEFT', paragraphSpacing: MIXED, // varies per paragraph, like the essay in Frame 75
    layoutSizingHorizontal: 'FILL', layoutSizingVertical: 'HUG',
    getStyledTextSegments: () => segs,
  }, extra);
}

function frame(name, props, children) {
  return Object.assign({
    type: 'FRAME', name, visible: true, fills: [], strokes: [], layoutMode: 'VERTICAL',
    paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, itemSpacing: 0,
    primaryAxisAlignItems: 'MIN', counterAxisAlignItems: 'MIN',
    layoutSizingHorizontal: 'FILL', layoutSizingVertical: 'HUG', children, cornerRadius: MIXED,
    exportAsync: async () => posterBytes, // stand-in pixels for flattened frames
  }, props);
}

const image = {
  type: 'RECTANGLE', name: '新 1', visible: true, width: 639, height: 798,
  fills: [{ type: 'IMAGE', visible: true }], strokes: [],
  layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'FIXED',
  exportAsync: async () => posterBytes,
};

const tree = text('ascii tree', [
  ['    *\n   /o\\\n  /.~.\\\n /o.~.o\\\n/.~.o.~.\\\n   |_|', { family: 'Courier New', style: 'Regular', size: 24, lh: 28, ls: 0, color: '#ffd84d' }],
], { layoutSizingHorizontal: 'HUG' });

const body = text('过渡段 text', [
  ['本期茶水间分享者包括：\n', {}],
  ['shengli：playhtml 巧合之网\nFernando: 你玩你的游戏，我改你游戏代码\nviola：搞数据赚大钱（合法版）\n越敏：10周内做了100个电子游戏\n天琦：劳动彩票\n同时有4个现场分享名额，如有想分享的请现场早点来在纸上报名~\n', { list: 'UNORDERED' }],
  ['分享规则：1人最多七分钟。\u2028\u2028时间：12月27号周日下午2:00pm- 5:30pm\u2028报名：https://luma.com/g8a1ucqt\n门票：20/30/40 元自选，现场购票\n地点： wigwam (上海市长宁区昭化路 658号 C·PARK LG层)\n\n场地部分区域需脱鞋，请大家注意卫生。\n观众交流时注意音量，尊重分享者。', {}],
]);

const root = frame('茶水间式活动记录 · 公众号长文样板', {
  width: 750, fills: solid('#ad132d'), paddingTop: 20, itemSpacing: 20, counterAxisAlignItems: 'CENTER',
}, [
  frame('tree row', { layoutSizingHorizontal: 'FILL', counterAxisAlignItems: 'CENTER', paddingTop: 30 }, [tree]),
  frame('开篇', {
    width: 718, layoutSizingHorizontal: 'FIXED', strokes: solid('#ffffff'), strokeWeight: 2,
    paddingTop: 38, paddingRight: 38, paddingBottom: 40, paddingLeft: 38,
  }, [
    frame('海报 / 等比替换', { width: 642, fills: solid('#ffffff'), height: 803, layoutSizingVertical: 'FIXED', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER' }, [image]),
    frame('引言段', { paddingTop: 76 }, [text('intro', [['大家好久不见。年底了，再来和修四边形聚一聚吧。', {}]])]),
    frame('过渡段', { paddingTop: 120 }, [body]),
  ]),
  frame('发言 / [姓名一]', { fills: solid('#bdbdbd'), paddingTop: 38, paddingRight: 35, paddingBottom: 132, paddingLeft: 35 }, [
    frame('发言正文', { paddingTop: 80 }, [
      { type: 'RECTANGLE', name: '姓名白底', visible: true, layoutPositioning: 'ABSOLUTE', fills: solid('#ffffff'), width: 131, height: 32 },
      text('about', [
        ['关于茶水间', { color: '#306b50', lh: 45, ls: 1.5 }],
        ['：一个长期举办的关于“playful media（好玩的媒介）”的创作者分享和试玩聚会。这里希望成为一个开放、自由、轻松的场域，让大家可以分享、试玩做完或者没做完的项目和创作，一起探索游戏、艺术、技术作为好玩的媒介的无限可能性 (・_・).｡oO\n\n往期茶水间内容：\n', { lh: 45, ls: 1.5 }],
        ['https://rect.repair/tea-room/tea-room-archive.html', { lh: 45, ls: 1.5, underline: true }],
      ]),
    ]),
  ]),
]);

plugin.convert(root, { darkSafe: true }, (b) => Buffer.from(b).toString('base64')).then((r) => {
  const out = path.join(__dirname, 'out.html');
  fs.writeFileSync(out, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#ededed"><div style="width:360px;margin:20px auto;background:#fff">${r.html}</div>`);
  console.log(`ok: ${r.images} image(s), ${Math.round(r.html.length / 1024)} KB, scale ${r.scale.toFixed(3)}`);
  r.warnings.forEach((w) => console.log('warn:', w));
  // WeChat-hostile constructs must never appear in output.
  const bad = [/(^|;)\s*position\s*:/, /\sid=/, /\sclass=/, /<style/, /<script/, /white-space\s*:\s*pre/].filter((re) => re.test(r.html));
  if (bad.length) { console.error('FAIL: forbidden constructs', bad); process.exit(1); }
  if ((r.html.match(/<img [^>]*>/g) || []).some((m) => !/width:100%/.test(m))) { console.error('FAIL: image not 自适应 (width:100%)'); process.exit(1); }
  console.log('lint: clean');
});

plugin.convert(root, { darkSafe: true, keepLight: true }, (b) => Buffer.from(b).toString('base64')).then((r) => {
  const grey = /ad132d/.test(r.html) && !/关于茶水间/.test(r.html);
  const redLive = /大家好久不见/.test(r.html);
  console.log(grey && redLive ? 'keep-light: PASS (light grey section is an image, red section stays live text)' : 'keep-light: FAIL');
  r.warnings.filter((w) => /light/.test(w)).forEach((w) => console.log('warn:', w));
  if (!(grey && redLive)) process.exit(1);
});
