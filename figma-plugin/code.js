// Figma → 公众号: converts the selected auto-layout frame into HTML that survives
// pasting into the WeChat Official Account editor.
//
// Output is faithful to the Figma design: fonts, sizes, weights and colors come
// from the layers, scaled so the frame width maps to the phone article width.
// See ../README.md for the design rules and the WeChat constraints behind them.

const ARTICLE_WIDTH = 360; // CSS px a 公众号 article body is on a typical phone

// ---------- small helpers ----------

const r1 = (n) => Math.round(n * 10) / 10;
// Figma returns a symbol (figma.mixed) when a property varies within a layer; treat non-numbers as 0.
const num = (n) => (typeof n === 'number' && isFinite(n) ? n : 0);
const px = (n, ctx) => `${r1(num(n) * ctx.scale)}px`;

function colorCss(paint) {
  const { r, g, b } = paint.color;
  const a = paint.opacity === undefined ? 1 : paint.opacity;
  const to255 = (v) => Math.round(v * 255);
  if (a >= 0.999) {
    return '#' + [r, g, b].map((v) => to255(v).toString(16).padStart(2, '0')).join('');
  }
  return `rgba(${to255(r)},${to255(g)},${to255(b)},${r1(a * 100) / 100})`;
}

function visiblePaints(paints) {
  if (!Array.isArray(paints)) return [];
  return paints.filter((p) => p.visible !== false && (p.opacity === undefined || p.opacity > 0));
}

function solidPaint(paints) {
  const solids = visiblePaints(paints).filter((p) => p.type === 'SOLID');
  return solids.length ? solids[solids.length - 1] : null;
}

function hasImageFill(node) {
  return visiblePaints(node.fills).some((p) => p.type === 'IMAGE');
}

function hasGradientFill(node) {
  return visiblePaints(node.fills).some((p) => p.type.startsWith('GRADIENT'));
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// WeChat collapses runs of spaces and leading spaces; keep them with &nbsp;
// (this is what makes ASCII art survive).
function keepSpaces(escaped) {
  return escaped.replace(/^ +| {2,}/g, (m) => '&nbsp;'.repeat(m.length));
}

function bg(color, ctx) {
  if (!color) return '';
  // background-image survives WeChat dark mode; background-color is the fallback.
  return ctx.darkSafe
    ? `background-color:${color};background-image:linear-gradient(${color},${color});`
    : `background-color:${color};`;
}

const WEIGHTS = [
  [/thin|hairline/i, 100], [/extra ?light|ultra ?light/i, 200], [/light/i, 300],
  [/medium/i, 500], [/semi ?bold|demi ?bold/i, 600], [/extra ?bold|ultra ?bold/i, 800],
  [/black|heavy/i, 900], [/bold/i, 700],
];
function fontWeight(style) {
  for (const [re, w] of WEIGHTS) if (re.test(style)) return w;
  return 400;
}

// Use the Figma family first; add a generic fallback of the same kind, since
// WeChat readers mostly won't have the font installed.
function fontFamily(family) {
  const f = family.toLowerCase();
  let generic = 'sans-serif';
  if (/mono|code|courier|menlo|consol/.test(f)) generic = 'monospace';
  else if (/serif|song|ming|times|garamond|georgia|宋|明/.test(f) && !/sans/.test(f)) generic = 'serif';
  return `'${family.replace(/'/g, '')}',${generic}`;
}

// ---------- text ----------

function lineHeightCss(lh, fontSize, ctx) {
  if (!lh || lh === figmaMixed() || lh.unit === 'AUTO') return '';
  if (lh.unit === 'PIXELS') return `line-height:${px(lh.value, ctx)};`;
  if (lh.unit === 'PERCENT') return `line-height:${r1(lh.value / 100 * 100) / 100};`;
  return '';
}

function letterSpacingCss(ls, ctx) {
  if (!ls || ls.value === 0) return '';
  if (ls.unit === 'PIXELS') return `letter-spacing:${px(ls.value, ctx)};`;
  return `letter-spacing:${r1(ls.value) / 100}em;`;
}

function spanStyle(seg, ctx) {
  let s = `font-family:${fontFamily(seg.fontName.family)};font-size:${px(seg.fontSize, ctx)};`;
  const w = fontWeight(seg.fontName.style);
  s += `font-weight:${w};`;
  if (/italic|oblique/i.test(seg.fontName.style)) s += 'font-style:italic;';
  const fill = solidPaint(seg.fills);
  if (fill) s += `color:${colorCss(fill)};`;
  s += letterSpacingCss(seg.letterSpacing, ctx);
  const deco = [];
  if (seg.textDecoration === 'UNDERLINE' || seg.hyperlink) deco.push('underline');
  if (seg.textDecoration === 'STRIKETHROUGH') deco.push('line-through');
  if (deco.length) s += `text-decoration:${deco.join(' ')};`;
  if (seg.textCase === 'UPPER') s += 'text-transform:uppercase;';
  if (seg.textCase === 'LOWER') s += 'text-transform:lowercase;';
  return s;
}

function textToHtml(node, ctx, sizing) {
  const fields = ['fontSize', 'fontName', 'fills', 'textDecoration', 'letterSpacing', 'lineHeight', 'hyperlink', 'listOptions', 'textCase'];
  let segs;
  try { segs = node.getStyledTextSegments(fields.concat(['paragraphSpacing'])); } // newer Figma: per-paragraph spacing
  catch (e) { segs = node.getStyledTextSegments(fields); }

  // Split styled segments into paragraphs on \n.
  const paras = [[]];
  for (const seg of segs) {
    const parts = seg.characters.replace(/\u200b/g, '').split('\n');
    parts.forEach((text, i) => {
      if (i > 0) paras.push([]);
      if (text) paras[paras.length - 1].push(Object.assign({}, seg, { characters: text }));
      else paras[paras.length - 1].firstSeg = paras[paras.length - 1].firstSeg || seg;
    });
  }

  const align = { LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' }[node.textAlignHorizontal] || 'left';
  const nodeGap = num(node.paragraphSpacing);
  let ordered = 0;
  const out = [];

  paras.forEach((para) => {
    const first = para[0] || para.firstSeg || segs[0];
    if (!first) return;
    const gap = typeof first.paragraphSpacing === 'number' ? first.paragraphSpacing : nodeGap;
    const base = `margin:0 0 ${px(gap, ctx)} 0;padding:0;text-align:${align};` + lineHeightCss(first.lineHeight, first.fontSize, ctx);
    const inner = para.length
      // Shift+Enter in Figma is a soft break (U+2028): same paragraph, new line.
      ? para.map((seg) => `<span style="${spanStyle(seg, ctx)}">${seg.characters.split('\u2028').map((t) => keepSpaces(escapeHtml(t))).join('<br>')}</span>`).join('')
      : '<br>';
    const list = first.listOptions && first.listOptions.type;
    if (list === 'ORDERED' || list === 'UNORDERED') {
      ordered = list === 'ORDERED' ? ordered + 1 : 0;
      const marker = list === 'ORDERED' ? `${ordered}.` : '•';
      out.push(
        `<section style="display:flex;${base}">` +
          `<section style="flex-shrink:0;width:1.5em;${spanStyle(first, ctx)}">${marker}</section>` +
          `<section style="flex:1;min-width:0;">${inner}</section>` +
        `</section>`
      );
    } else {
      ordered = 0;
      out.push(`<p style="${base}">${inner}</p>`);
    }
  });

  return `<section style="margin:0;padding:0;box-sizing:border-box;${sizing}">${out.join('')}</section>`;
}

// ---------- layout ----------

// Fixed widths become a percentage of the parent's content box, so the layout
// keeps its proportions at any article width (phone, or the wider desktop editor).
function widthCss(child, parent, ctx) {
  const inner = (parent.width || 0) - (parent.paddingLeft || 0) - (parent.paddingRight || 0);
  if (!(inner > 0) || !(child.width > 0)) return `width:${px(child.width || 0, ctx)};max-width:100%;`;
  return `width:${r1(Math.min(100, (child.width / inner) * 100))}%;`;
}

// How a child sizes itself inside its auto-layout parent.
function childSizing(child, parent, ctx) {
  if (!parent || parent.layoutMode === 'NONE' || !parent.layoutMode) return '';
  const row = parent.layoutMode === 'HORIZONTAL';
  const h = child.layoutSizingHorizontal;
  const v = child.layoutSizingVertical;
  let s = '';
  if (row) {
    if (h === 'FILL' || child.layoutGrow === 1) s += 'flex:1;min-width:0;';
    else if (h === 'FIXED') s += `${widthCss(child, parent, ctx)}flex-shrink:0;`;
    else if (child.type !== 'TEXT') s += 'flex-shrink:0;';
    if (v === 'FILL' || child.layoutAlign === 'STRETCH') s += 'align-self:stretch;';
  } else {
    // Fill-width children get an explicit width:100% (like 公众号's 自适应) as well as stretch.
    if (h === 'FILL' || child.layoutAlign === 'STRETCH') s += 'align-self:stretch;width:100%;';
    else if (h === 'FIXED') s += widthCss(child, parent, ctx);
    if (v === 'FILL' || child.layoutGrow === 1) s += 'flex:1;';
  }
  if (v === 'FIXED' && child.type !== 'TEXT' && 'layoutMode' in child && child.layoutMode !== 'NONE') {
    s += `min-height:${px(child.height, ctx)};`;
  }
  return s;
}

function boxStyle(node, ctx) {
  let s = 'margin:0;box-sizing:border-box;';
  const fill = solidPaint(node.fills);
  if (fill) s += bg(colorCss(fill), ctx);
  const stroke = solidPaint(node.strokes);
  if (stroke && node.strokeWeight && node.strokeWeight !== figmaMixed()) {
    s += `border:${px(node.strokeWeight, ctx)} solid ${colorCss(stroke)};`;
  } else if (stroke && 'strokeTopWeight' in node) {
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      const w = node[`stroke${side}Weight`];
      if (w) s += `border-${side.toLowerCase()}:${px(w, ctx)} solid ${colorCss(stroke)};`;
    }
  }
  if (typeof node.cornerRadius === 'number' && node.cornerRadius > 0) {
    s += `border-radius:${px(node.cornerRadius, ctx)};overflow:hidden;`;
  }
  if (typeof node.opacity === 'number' && node.opacity < 1) s += `opacity:${r1(node.opacity * 100) / 100};`;
  return s;
}

const JUSTIFY = { MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', SPACE_BETWEEN: 'space-between' };
const ALIGN = { MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', BASELINE: 'baseline' };

function flexStyle(node, ctx) {
  const row = node.layoutMode === 'HORIZONTAL';
  return `display:flex;flex-direction:${row ? 'row' : 'column'};` +
    (node.layoutWrap === 'WRAP' ? 'flex-wrap:wrap;' : '') +
    `justify-content:${JUSTIFY[node.primaryAxisAlignItems] || 'flex-start'};` +
    `align-items:${ALIGN[node.counterAxisAlignItems] || 'flex-start'};` +
    `padding:${px(node.paddingTop || 0, ctx)} ${px(node.paddingRight || 0, ctx)} ${px(node.paddingBottom || 0, ctx)} ${px(node.paddingLeft || 0, ctx)};`;
}

// Spacing between children becomes margins (WeChat support for `gap` is unreliable).
function gapStyle(node, index, ctx) {
  if (index === 0 || !node.itemSpacing || node.primaryAxisAlignItems === 'SPACE_BETWEEN') return '';
  return node.layoutMode === 'HORIZONTAL' ? `margin-left:${px(node.itemSpacing, ctx)};` : `margin-top:${px(node.itemSpacing, ctx)};`;
}

function wrapWithMargin(html, margin) {
  if (!margin) return html;
  // Append to the outermost tag's style (after its own margin:0, so it wins).
  return html.replace(/^<(\w+) style="([^"]*)"/, (m, tag, st) => `<${tag} style="${st}${margin}"`);
}

const visibleKids = (node) => ('children' in node ? node.children.filter((c) => c.visible !== false) : []);
const hasEffects = (node) => Array.isArray(node.effects) && node.effects.some((e) => e.visible !== false);
const isContainer = (node) => ['FRAME', 'COMPONENT', 'INSTANCE', 'GROUP', 'SECTION'].includes(node.type);

// Why a node must become one image to look like Figma (null = it can stay live HTML).
// Being faithful wins: overlaps, effects and rotation are exported as images
// instead of dropped. Only the root frame is never flattened (that would be a long image).
function rasterReason(node) {
  if (/^img[\/:]/i.test(node.name)) return 'named img/…';
  if (['VECTOR', 'STAR', 'POLYGON', 'ELLIPSE', 'BOOLEAN_OPERATION', 'GROUP'].includes(node.type)) return node.type === 'GROUP' ? 'it is a group' : 'it is a shape';
  if (hasImageFill(node)) return 'it has an image fill';
  if (hasGradientFill(node)) return 'it has a gradient fill';
  if (node.type === 'TEXT' && node.getStyledTextSegments(['fills']).some((seg) => !solidPaint(seg.fills))) return 'its text has a gradient or image fill';
  if (node.rotation) return 'it is rotated';
  if (hasEffects(node)) return 'it has shadow/blur effects';
  if (isContainer(node)) {
    const kids = visibleKids(node);
    if (!kids.length) return null;
    if (!node.layoutMode || node.layoutMode === 'NONE') return 'it has no auto layout';
    if (kids.some((c) => c.layoutPositioning === 'ABSOLUTE')) return 'it has absolutely positioned (overlapping) layers';
    if (kids.some((c) => c.isMask)) return 'it uses a mask';
  }
  return null;
}
const isRasterized = (node) => rasterReason(node) !== null;

// JPG is much smaller, but only safe when nothing in the export is transparent.
async function pickFormat(node, ctx) {
  if (/\.png$/i.test(node.name)) return 'PNG';
  if (/\.jpe?g$/i.test(node.name)) return 'JPG';
  const square = !node.cornerRadius && !node.rotation && !hasEffects(node);
  if (!square) return 'PNG';
  const opaqueSolid = solidPaint(node.fills) && (solidPaint(node.fills).opacity === undefined || solidPaint(node.fills).opacity >= 1);
  if (opaqueSolid) return 'JPG';
  const imagePaint = visiblePaints(node.fills).find((p) => p.type === 'IMAGE');
  if (imagePaint && imagePaint.scaleMode !== 'FIT' && ctx.isJpeg && (await ctx.isJpeg(imagePaint.imageHash))) return 'JPG';
  return 'PNG'; // stickers, cut-outs, transparent PNG sources
}

async function imageToHtml(node, ctx, sizing, onBackground) {
  const displayW = node.width * ctx.scale;
  const targetW = Math.max(1, Math.min(1080, Math.round(displayW * 3)));
  const constraint = { type: 'WIDTH', value: targetW };
  // onBackground: export over the light color behind it, as an opaque JPG (keep-light mode).
  const format = onBackground ? 'JPG' : await pickFormat(node, ctx);
  const bytes = onBackground && ctx.exportOnBackground
    ? await ctx.exportOnBackground(node, onBackground, constraint)
    : await node.exportAsync({ format, constraint });
  const src = `data:image/${format === 'JPG' ? 'jpeg' : 'png'};base64,${ctx.base64(bytes)}`;
  const kb = Math.round(bytes.length / 1024);
  ctx.totalBytes += bytes.length;
  if (kb > 1500) ctx.warn(`"${node.name}" exports to ${kb} KB; WeChat may refuse large pasted images. Simplify it, or name it "….jpg" if it has no transparency.`);
  ctx.images += 1;
  // Like 公众号's 自适应: the image fills its box. The box itself carries any narrower width.
  const hugInRow = !/width:|flex:1/.test(sizing) && /flex-shrink:0/.test(sizing);
  const width = hugInRow ? `width:${r1(displayW)}px;max-width:100%;` : 'width:100%;';
  if (onBackground) ctx.keptLight += 1;
  else if (isContainer(node) && containsText(node) && !/^img[\/:]/i.test(node.name)) {
    ctx.warn(`"${node.name}" became an image because ${rasterReason(node)}, so its text is not real text. To keep the text live, use auto layout with no overlapping layers.`);
  }
  return `<section style="margin:0;padding:0;box-sizing:border-box;line-height:0;${sizing}">` +
    `<img src="${src}" alt="${escapeHtml(node.name)}" style="display:block;${width}height:auto;margin:0;">` +
    `</section>`;
}

function containsText(node) {
  if (node.type === 'TEXT') return true;
  return 'children' in node && node.children.some((c) => c.visible !== false && containsText(c));
}

// Dark mode flips light backgrounds and dark text whatever the CSS (tested), but never
// images. So in keep-light mode, the topmost block that sits on a light color and
// contains text is exported as one image, background included.
const WHITE = { type: 'SOLID', color: { r: 1, g: 1, b: 1 } };
function isLight(paint) {
  const { r, g, b } = paint.color;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55;
}
function ownBackground(node) {
  if (node.type === 'TEXT') return null; // a text fill is its text color
  const p = solidPaint(node.fills);
  return p && (p.opacity === undefined || p.opacity >= 1) ? p : null;
}

async function nodeToHtml(node, parent, ctx, behind) {
  if (node.visible === false) return '';
  const sizing = childSizing(node, parent, ctx);
  const here = ownBackground(node) || behind;

  if (ctx.keepLight && here && isLight(here) && containsText(node)) return imageToHtml(node, ctx, sizing, here);
  if (isRasterized(node)) return imageToHtml(node, ctx, sizing);
  if (node.type === 'TEXT') return textToHtml(node, ctx, sizing);

  if (node.type === 'LINE') {
    const stroke = solidPaint(node.strokes);
    return `<section style="margin:0;height:0;border-top:${px(node.strokeWeight || 1, ctx)} solid ${stroke ? colorCss(stroke) : '#000'};${sizing}"></section>`;
  }

  if (node.type === 'RECTANGLE' || !('children' in node) || node.children.length === 0) {
    // Plain colored box (dividers, color blocks).
    const h = `height:${px(node.height, ctx)};`;
    const w = sizing.includes('width') || sizing.includes('flex:1') || sizing.includes('stretch') ? '' : `width:${px(node.width, ctx)};max-width:100%;`;
    return `<section style="${boxStyle(node, ctx)}${h}${w}${sizing}"></section>`;
  }

  // Auto-layout frame → flex section.
  const kids = [];
  let i = 0;
  for (const child of node.children) {
    if (child.visible === false) continue;
    const html = await nodeToHtml(child, node, ctx, here);
    kids.push(wrapWithMargin(html, gapStyle(node, i, ctx)));
    i += 1;
  }
  return `<section style="${boxStyle(node, ctx)}${flexStyle(node, ctx)}${sizing}">${kids.join('')}</section>`;
}

// The root frame: WeChat seems to unwrap the outermost container on paste, so each
// top-level block repaints the root background and carries its own spacing as
// padding (never margin), so no page color shows between blocks.
async function articleToHtml(root, ctx) {
  if (!root.layoutMode || root.layoutMode === 'NONE' || root.layoutMode === 'HORIZONTAL') {
    throw new Error('This frame has no vertical auto layout. Click "Make convertible copy" to rebuild it as one, or add auto layout yourself (Shift+A).');
  }
  const fill = solidPaint(root.fills);
  const rootBg = fill ? bg(colorCss(fill), ctx) : '';
  const kids = root.children.filter((c) => c.visible !== false && c.layoutPositioning !== 'ABSOLUTE');
  root.children.filter((c) => c.layoutPositioning === 'ABSOLUTE' && c.visible !== false)
    .forEach((c) => ctx.warn(`"${c.name}" floats over the article (absolutely positioned in the root frame) and was skipped. Move it into the block it decorates; that block will then export as one image.`));
  const alignItems = ALIGN[root.counterAxisAlignItems] || 'flex-start';
  const blocks = [];
  for (let i = 0; i < kids.length; i++) {
    const top = i === 0 ? root.paddingTop || 0 : root.primaryAxisAlignItems === 'SPACE_BETWEEN' ? 0 : root.itemSpacing || 0;
    const bottom = i === kids.length - 1 ? root.paddingBottom || 0 : 0;
    const pad = `padding:${px(top, ctx)} ${px(root.paddingRight || 0, ctx)} ${px(bottom, ctx)} ${px(root.paddingLeft || 0, ctx)};`;
    const inner = await nodeToHtml(kids[i], root, ctx, ownBackground(root) || WHITE);
    blocks.push(`<section style="margin:0;box-sizing:border-box;${rootBg}${pad}display:flex;flex-direction:column;align-items:${alignItems};">${inner}</section>`);
  }
  return `<section style="margin:0;padding:0;${rootBg}">${blocks.join('\n')}</section>`;
}


// ---------- "Make convertible copy" for free-form (non auto layout) frames ----------
//
// WeChat keeps flat colors and images, but nothing layered (tested: text over a
// background image and flex overlaps both fail). So a free-form frame is rebuilt
// top to bottom as bands:
//   - text that overlaps nothing but full-width background art stays live text,
//     on a flat color sampled from the art behind it;
//   - everything else (art, display type, overlapping groups) becomes image bands
//     cropped from a render of the frame.

function relBox(n, F) {
  const a = n.absoluteBoundingBox, f = F.absoluteBoundingBox;
  return { x: a.x - f.x, y: a.y - f.y, w: a.width, h: a.height };
}

const boxesOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function planBands(F) {
  const W = F.width, H = F.height;
  const kids = F.children.filter((k) => k.visible !== false);
  const items = [];
  for (const node of kids) {
    const box = relBox(node, F);
    const top = Math.max(0, box.y), bottom = Math.min(H, box.y + box.h);
    if (bottom <= top || box.x >= W || box.x + box.w <= 0) continue;
    // Full-width non-text layers are background: they go into image bands and the sampled colors.
    if (node.type !== 'TEXT' && box.w >= 0.9 * W) continue;
    items.push({ node, box, top, bottom });
  }
  for (const it of items) {
    it.live = it.node.type === 'TEXT' && !/^img[\/:]/i.test(it.node.name) &&
      !items.some((o) => o !== it && boxesOverlap(it.box, o.box));
  }
  items.sort((a, b) => a.top - b.top);

  // Group items whose vertical ranges overlap.
  const groups = [];
  for (const it of items) {
    const g = groups[groups.length - 1];
    if (g && it.top < g.bottom) { g.items.push(it); g.bottom = Math.max(g.bottom, it.bottom); }
    else groups.push({ items: [it], top: it.top, bottom: it.bottom });
  }
  const notes = [];
  for (const g of groups) {
    g.live = g.items.length === 1 && g.items[0].live;
    if (g.items.length > 1 && g.items.some((i) => i.live)) {
      notes.push(`Text beside other layers (${g.items.filter((i) => i.live).map((i) => `"${i.node.name.slice(0, 30)}"`).join(', ')}) was flattened into an image band. Stack it above or below them to keep it live.`);
    }
  }
  if (!groups.length) return { bands: [{ kind: 'image', top: 0, bottom: H }], notes };

  // Cut between groups: empty space goes to the image side (it usually holds background art).
  const cuts = [0];
  for (let i = 0; i < groups.length - 1; i++) {
    const a = groups[i], b = groups[i + 1];
    if (!a.live && b.live) cuts.push(b.top);
    else if (a.live && !b.live) cuts.push(a.bottom);
    else cuts.push((a.bottom + b.top) / 2);
  }
  cuts.push(H);

  const bands = [];
  groups.forEach((g, i) => {
    const band = { kind: g.live ? 'text' : 'image', top: cuts[i], bottom: cuts[i + 1] };
    if (g.live) {
      const t = g.items[0];
      Object.assign(band, { node: t.node, padTop: t.top - band.top, padBottom: band.bottom - t.bottom, padLeft: Math.max(0, t.box.x), padRight: Math.max(0, W - t.box.x - t.box.w) });
    }
    const prev = bands[bands.length - 1];
    if (prev && prev.kind === 'image' && band.kind === 'image') prev.bottom = band.bottom; // fewer seams
    else bands.push(band);
  });
  return { bands, notes };
}

let _mixed = null;
function figmaMixed() { return _mixed; }

async function convert(root, opts, base64) {
  const warnings = [];
  const ctx = {
    scale: ARTICLE_WIDTH / root.width,
    darkSafe: opts.darkSafe !== false,
    base64,
    isJpeg: opts.isJpeg,
    keepLight: !!opts.keepLight,
    exportOnBackground: opts.exportOnBackground,
    keptLight: 0,
    images: 0,
    totalBytes: 0,
    warn: (m) => { if (!warnings.includes(m)) warnings.push(m); },
  };
  const html = await articleToHtml(root, ctx);
  if (ctx.keptLight) ctx.warn(`Kept ${ctx.keptLight} light section(s) light in dark mode by turning them into images. Their text is not real text (readers can't copy it, search can't find it).`);
  const mb = ctx.totalBytes / 1024 / 1024;
  if (mb > 8) ctx.warn(`Images total ${mb.toFixed(1)} MB. Very large pastes can fail; split the article or simplify images.`);
  return { html, warnings, images: ctx.images, scale: ctx.scale };
}

// ---------- plugin entry ----------

if (typeof figma !== 'undefined') {
  _mixed = figma.mixed;
  const ownBackgroundForPlugin = (n) => ownBackground(n);
  figma.showUI(__html__, { width: 440, height: 760, themeColors: true });

  const run = async (opts) => {
    // Re-runs from the option checkboxes convert the same frame as before, whatever is
    // selected now; the Convert button uses the current selection.
    let target = opts.nodeId ? await figma.getNodeByIdAsync(opts.nodeId) : null;
    if (!target) {
      const sel = figma.currentPage.selection;
      if (sel.length !== 1 || !('children' in sel[0])) {
        figma.ui.postMessage({ type: 'error', message: 'Select one article frame (vertical auto layout), then click Convert.' });
        return;
      }
      target = sel[0];
    }
    const sel = [target];
    figma.ui.postMessage({ type: 'busy' });
    try {
      // JPEG sources have no transparency, so they can be exported as small JPGs.
      opts.isJpeg = async (hash) => {
        const img = hash && figma.getImageByHash(hash);
        if (!img) return false;
        const b = await img.getBytesAsync();
        return b[0] === 0xff && b[1] === 0xd8;
      };
      opts.exportOnBackground = async (node, paint, constraint) => {
        const copy = node.clone();
        let tmp = copy;
        if (node.type === 'TEXT' || !('fills' in node)) {
          tmp = figma.createFrame();
          tmp.resize(node.width, node.height);
          tmp.appendChild(copy);
          copy.x = 0; copy.y = 0;
        } else {
          figma.currentPage.appendChild(copy); // off the user's auto layout
        }
        if (!ownBackgroundForPlugin(tmp)) tmp.fills = [{ type: 'SOLID', color: paint.color }];
        tmp.x = -100000; tmp.y = -100000;
        try { return await tmp.exportAsync({ format: 'JPG', constraint }); }
        finally { tmp.remove(); }
      };
      const result = await convert(sel[0], opts, figma.base64Encode);
      figma.ui.postMessage(Object.assign({ type: 'result', name: target.name, nodeId: target.id }, result));
    } catch (e) {
      figma.ui.postMessage({ type: 'error', message: String(e && e.message ? e.message : e) });
    }
  };


  // Ask the UI iframe (which has a canvas) to average colors in regions of a PNG.
  let sampleResolve = null;
  const sampleColors = (bytes, rects) => new Promise((resolve) => {
    sampleResolve = resolve;
    figma.ui.postMessage({ type: 'sample', bytes, rects });
  });

  const makeConvertible = async () => {
    const sel = figma.currentPage.selection;
    const F = sel[0];
    if (sel.length !== 1 || F.type !== 'FRAME') {
      figma.ui.postMessage({ type: 'error', message: 'Select one free-form frame, then click Make convertible copy.' });
      return;
    }
    if (F.layoutMode && F.layoutMode !== 'NONE') {
      figma.ui.postMessage({ type: 'error', message: 'This frame already uses auto layout; Convert it directly.' });
      return;
    }
    figma.ui.postMessage({ type: 'busy', message: 'Building an auto-layout copy…' });
    try {
      const W = F.width, H = F.height;
      const { bands, notes } = planBands(F);
      const liveNodes = bands.filter((b) => b.kind === 'text').map((b) => b.node);

      // Render the frame without the live text: image bands crop from it, text bands sample it.
      const clone = F.clone();
      F.children.forEach((c, i) => { if (liveNodes.includes(c)) clone.children[i].visible = false; });
      const scale = Math.min(1, 4096 / H, 4096 / W);
      const png = await clone.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } });
      clone.remove();
      const imageHash = figma.createImage(png).hash;

      const textBands = bands.filter((b) => b.kind === 'text');
      const colors = textBands.length
        ? await sampleColors(png, textBands.map((b) => ({ x: 0, y: b.top * scale, w: W * scale, h: (b.bottom - b.top) * scale })))
        : [];

      const out = figma.createFrame();
      out.name = `${F.name} (convertible)`;
      out.resize(W, H);
      out.x = F.x + W + 200;
      out.y = F.y;
      out.fills = JSON.parse(JSON.stringify(F.fills));
      out.layoutMode = 'VERTICAL';
      out.primaryAxisSizingMode = 'AUTO';
      out.counterAxisSizingMode = 'FIXED';
      out.itemSpacing = 0;
      if (F.parent) F.parent.appendChild(out);
      const opaqueRoot = solidPaint(F.fills) && !(solidPaint(F.fills).opacity < 1);

      let n = 0, t = 0;
      for (const band of bands) {
        const h = band.bottom - band.top;
        if (h < 0.5) continue;
        if (band.kind === 'image') {
          const r = figma.createRectangle();
          r.name = `img/band-${++n}${opaqueRoot ? '.jpg' : ''}`;
          r.resize(W, h);
          r.fills = [{ type: 'IMAGE', imageHash, scaleMode: 'CROP', imageTransform: [[1, 0, 0], [0, h / H, band.top / H]] }];
          out.appendChild(r);
          r.layoutSizingHorizontal = 'FILL';
        } else {
          const c = colors[t++];
          const box = figma.createFrame();
          box.name = `text band ${t}`;
          box.layoutMode = 'VERTICAL';
          box.primaryAxisSizingMode = 'AUTO';
          box.fills = [{ type: 'SOLID', color: c }];
          box.paddingTop = band.padTop; box.paddingBottom = band.padBottom;
          box.paddingLeft = band.padLeft; box.paddingRight = band.padRight;
          out.appendChild(box);
          box.layoutSizingHorizontal = 'FILL';
          const text = band.node.clone();
          await Promise.all(text.getRangeAllFontNames(0, text.characters.length).map((f) => figma.loadFontAsync(f)));
          box.appendChild(text);
          text.layoutSizingHorizontal = 'FILL';
          text.textAutoResize = 'HEIGHT';
        }
      }
      figma.currentPage.selection = [out];
      figma.viewport.scrollAndZoomIntoView([F, out]);
      figma.ui.postMessage({
        type: 'made',
        message: `Made "${out.name}": ${t} live text band(s), ${n} image band(s). Check it, adjust if needed, then Convert it.`,
        warnings: notes.concat(t ? ['Text bands use a flat color sampled from the art behind them (WeChat cannot layer text over images). Change the band fill if the seam shows.'] : ['No standalone text found, so the whole frame is images. Move body text away from overlapping layers to keep it live.']),
      });
    } catch (e) {
      figma.ui.postMessage({ type: 'error', message: String(e && e.message ? e.message : e) });
    }
  };

  figma.ui.onmessage = (msg) => {
    if (msg.type === 'convert') run(msg.opts || {});
    if (msg.type === 'make-convertible') makeConvertible();
    if (msg.type === 'sampled' && sampleResolve) { sampleResolve(msg.colors); sampleResolve = null; }
    if (msg.type === 'notify') figma.notify(msg.message);
  };
} else if (typeof module !== 'undefined') {
  module.exports = { convert, planBands, _setMixed: (m) => { _mixed = m; } };
}
