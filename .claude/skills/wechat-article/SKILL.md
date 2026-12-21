---
name: wechat-article
description: Turn a Figma frame into a 公众号 (WeChat Official Account) article that pastes cleanly into the WeChat editor. Use when someone shares a Figma link for a 推文 or asks to convert, preview or fix a WeChat article layout.
---

# Figma → 公众号 article

Goal: HTML that looks like the Figma design and survives being pasted into the 公众号 editor. Stay faithful to Figma: use its fonts, sizes, weights, colors and spacing. Do not add your own font stacks, accent colors, decorations or copy edits. If something in the design can't survive WeChat, say so; don't quietly restyle it.

## First choice: the plugin

`figma-plugin/` already does the conversion deterministically. If the frame follows the design rules in `README.md`, tell the user to run the plugin (Plugins → Development → Figma → 公众号) rather than hand-writing HTML. Hand-convert only when they want something the plugin can't express, or ask you to.

When the plugin's output is wrong, fix `figma-plugin/code.js`, then run `node test/mock-run.js` (extend the mock if needed) and render `test/out.html` headlessly to check.

## Hand conversion through the Figma MCP

1. Create a session, then run `get_design_context` on the frame's node id (and `get_screenshot` to see it). Re-read Figma whenever the user says they changed the design or the copy.
2. Scale every px value by `360 / frameWidth`.
3. Write the article as `examples/<name>/article.src.html`. Copy the structure of `examples/tea-room-9/article.src.html`: preview chrome, a `data-wx="article"` root, the lint, and the 复制到公众号 copy button. Images go in `assets/` and are referenced as `{{img:file.jpg}}`; `python3 build.py article` embeds them as base64.
4. Render headlessly (Chrome `--headless --screenshot`), look at it, then open it for the user.

## Rules for the HTML (all confirmed by real pastes)

- Inline `style` only. No classes, ids, `<style>`, scripts or CSS `position`. Use `<section>` and `<p>`.
- Layout: flex only. Turn Figma spacing into margins inside a block; never use `gap` or negative margins.
- Every top-level block repaints the article background and uses padding (not margin) for vertical spacing. WeChat may unwrap the outer container, and gaps would show the page color.
- Dark mode: give every background color both `background-color:X;background-image:linear-gradient(X,X);`. WeChat then shows a non-blocking `darkmode-no-gradient` notice; the user clicks 继续插入.
- Multi-line text and ASCII art: one `<p>` per line, with leading or repeated spaces as `&nbsp;`. `white-space:pre` collapses.
- Layered decoration (stickers over photos and the like): one exported image, never overlapping live elements.
- Images: embed as base64 JPG (WeChat uploads them on paste); keep each under about 1MB.
- External links lose their `href`: show the URL as text.

## Checking with the user

Ask them to paste into a draft and preview on the phone in **light and dark mode**. Ask specifically about colors, gaps between blocks, ASCII or monospace text, and images. Their screenshots of the 公众号 editor are the real test; the headless render only catches layout mistakes.
