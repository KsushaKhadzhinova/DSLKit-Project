# DSLKit fonts

## Built-in fonts

| Font                  | Files                          | Licence                       |
| --------------------- | ------------------------------ | ----------------------------- |
| Kubik Sans (400, 700) | `site/fonts/KubikSans-*.woff2` | MIT, `site/fonts/LICENSE.txt` |
| Kubik Mono (400, 700) | `site/fonts/KubikMono-*.woff2` | MIT, `site/fonts/LICENSE.txt` |

Both typefaces were drawn for the project; the generator is in the branch `design/own-fonts-mascot` (`tools/fontgen`). The "Serif" and "System sans-serif" choices use the fonts of the operating system: their files are not distributed and not embedded in exports. No external CDN is used.

## Own fonts

Settings, section "Own fonts": a `woff2`, `woff`, `ttf` or `otf` file up to 2 MB, no more than 10. The extension, the size, the first bytes and the ability of the browser to read the font are checked. The file is kept only in IndexedDB of this browser and is shared by all accounts of the browser. SVG, PNG, JPEG, draw.io and HTML exports carry the chosen font inside the file, so upload only fonts whose licence allows it. When a font does not load, the default font is used.

Limitation: the engines compute block sizes for their own font, so a wider font can overflow a block.
