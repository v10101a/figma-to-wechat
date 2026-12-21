# Figma → 公众号

Design a WeChat Official Account article (公众号推文) in Figma, then paste it into the 公众号 editor as real, editable text with images. No 秀米, no long images.

There are two ways to use this repo:

- **Figma plugin** (`figma-plugin/`): for everyone. Select the article frame, click Convert, then click 复制到公众号 and paste.
- **Claude Code skill** (`.claude/skills/wechat-article/`): for hand-tuned articles. Claude reads the frame through the Figma MCP and writes the HTML, following the same rules.

## Install the plugin (once per person)

1. Open the **Figma desktop app**. Development plugins only run there.
2. Go to Menu → **Plugins → Development → Import plugin from manifest…**
3. Choose `figma-plugin/manifest.json` from this repo.
4. Run it from **Plugins → Development → Figma → 公众号**.

To update, `git pull`. The plugin reloads the files on its next run.

## Designing the frame

The plugin copies the design as it is in Figma: fonts, sizes, weights, colors and spacing come from your layers. Everything scales so the frame width becomes the phone's article width, which is 360px.

| In Figma | Becomes |
|---|---|
| **Article frame** with *vertical auto layout* | The article. Its fill is the background, and each child is one block. |
| Auto-layout frame | A box: fill becomes background, stroke becomes border, plus padding, spacing and alignment |
| Horizontal auto layout | Side-by-side columns |
| Text layer | Real text. Mixed styles, bullet or numbered lists, alignment and repeated spaces (ASCII art works) are kept. |
| Image fill, vector, group, gradient, or a frame *without* auto layout | Exported as one image and embedded |
| Any layer named `img/…` | Forced to export as one image. Use this for overlapping or layered decoration. |
| Absolutely positioned layer | **Skipped**, with a warning. WeChat removes positioning. |

Sizing: make the article frame **750px wide** and set body text at **30px**. On the phone that's 15px, the 公众号 default. Smaller text in Figma stays small.

Fonts: readers only see fonts installed on their phone, usually PingFang or the system font. The plugin writes your Figma font first, then a fallback of the same kind (sans-serif, serif or monospace). If an exact display font matters, put that text in an `img/…` layer.

## Free-form frames (no auto layout)

Select the frame and click **Make convertible copy**. The plugin builds an auto-layout copy next to the original; it doesn't change your original. It works top to bottom:

- **Text that overlaps nothing** (body paragraphs) stays real text, with its margins kept, on a **flat color sampled from the art behind it**.
- **Everything else** (illustrations, display type, overlapping groups) becomes image bands cropped from a render of the frame. Any space between bands goes to the image side, so gradients and art stay intact.
- Full-width background layers count as background: they appear in the image bands and in the sampled colors.

Check the copy, adjust it if needed (for example change a text band's fill if the seam with the image above shows), then select it and click **Convert selection**.

Why a flat color: WeChat can't layer text over an image. Pasting showed that both a CSS `background-image` and flex overlap tricks are removed. So text that should stay live needs to sit apart from the art. Text placed beside or on top of other layers is flattened into the image, and the plugin says so.

## Known limits

The plugin warns about most of these when it converts.

- **The plugin stays faithful by flattening.** When something can't be built in WeChat HTML, the smallest layer containing it becomes one image instead of being dropped. That covers:
  - overlapping (absolutely positioned) layers, like stickers on photos or highlight bars behind text
  - shadows and blur
  - rotation
  - masks
  - gradient or image fills
  - frames without auto layout

  If the flattened layer contains text, that text becomes part of the image, and the plugin warns you. To keep text live, give its frame auto layout and no overlaps.
- **Image format.** Photos (JPEG sources) and opaque blocks export as small JPGs. Anything that might be transparent (stickers, cut-outs, rounded corners) exports as PNG. Force a format by ending the layer name in `.jpg` or `.png`.
- **Things floating over the whole article** (absolutely positioned in the root frame) are skipped, since flattening the root would turn the whole post into one long image. Move them into the block they decorate.
- **Size.** Each image is capped at 1080px wide. The plugin warns about images over about 1.5MB and articles over 8MB in total.
- **Text highlight.** Figma has no text-highlight style. For a label like "关于茶水间" on white, put that text in its own small auto-layout frame with a white fill.
- **Text wraps differently.** Readers see a fallback font, so lines break in slightly different places than in Figma. Frames with a fixed height grow to fit rather than clipping.
- **Proportions, not pixels.** Fixed widths become percentages of the parent. In the desktop editor, which is wider than a phone, the layout stretches but keeps its proportions, and text stays at phone size.
- **Line breaks.** Enter starts a new paragraph (with paragraph spacing); Shift+Enter is a line break inside the paragraph. Both are kept.
- **Not supported:** horizontal root frames, interaction or animation (SVG 交互), links (WeChat removes them), nested list levels (they flatten), mixed corner radii, and stroke position (strokes are always drawn inside).
- **Dark mode.** The background colors hold, but WeChat may still adjust text colors in dark mode. Check the preview.

## Pasting into 公众号

1. Click **复制到公众号** in the plugin, then paste into the body of a new article in the 公众号 editor.
2. Images are embedded in the copied HTML, and WeChat uploads them when you paste. Exports over about 1.5MB get a warning; name the layer `*.jpg` to shrink it.
3. With "Keep colors in dark mode" on, WeChat shows a **内容结构检测 `darkmode-no-gradient`** notice. It doesn't block anything; click **继续插入**. Turn the option off if you'd rather let dark mode recolor the backgrounds.
4. **Keep light sections light (as images)** is off by default. WeChat dark mode always turns light backgrounds dark and dark text light, whatever the CSS. With this on, each block that has a light background and contains text is exported as one image, background included, so it looks the same in both modes. Darker colors (deep red and the like) stay live text. The trade-off is that those blocks' text is no longer real: readers can't copy it and search can't find it.
5. Always check the phone preview in **both light and dark mode** before publishing.

## WeChat rules (learned by testing, not from official docs)

- Only inline `style` survives. `<style>`, classes, ids, scripts, forms and CSS `position` are removed.
- Line breaks inside `white-space: pre` collapse. Write each line as its own paragraph, with `&nbsp;` for spaces.
- Background colors, `font-family`, flexbox and borders survive. Fill-width blocks and images also get `width:100%`, like 公众号's 自适应.
- Copy the exact HTML to the clipboard (the plugin does). Copying a rendered selection lets the browser bake on-screen widths in. If a paste comes out narrow, paste again into a fresh draft.
- Dark mode always turns light backgrounds dark, and dark text light, even through gradients. Only images keep their colors. Strong, darker colors such as deep red barely change.
- Dark mode recolors `background-color`. The plugin also adds a one-color `background-image` gradient, which keeps saturated colors such as deep red but not white or light colors.
- The outermost wrapper may be removed on paste. Each top-level block therefore repaints the background and uses padding rather than margins, so no white shows between blocks.
- External links lose their `href`. Write URLs as text, or use 阅读原文.
- The page around the article (headline, author line, comments) always uses WeChat's own white or black.

## Repo layout

```
figma-plugin/        manifest.json, code.js (converter), ui.html (preview + copy)
.claude/skills/      Claude Code skill: the same rules, for hand-tuned articles
examples/tea-room-9/ the hand-built 茶水间[9] article (python3 build.py article → article.html)
test/mock-run.js     runs the converter on a mock Figma frame: node test/mock-run.js
```
