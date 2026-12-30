# Sign PDF

Place a signature image and a date on a PDF without disturbing its layout.

**Use it: https://rolniuq.github.io/sign-pdf/**

Everything runs in the browser. Files are never uploaded, and the page blocks its own network access.

## How to use

1. Drop in a PDF and a signature image. A phone photo of a signature on paper works: the background is removed.
2. Pick the signer's name, or click the spot to sign.
3. Drag to move, use the blue corner to resize, or nudge with the arrow keys.
4. Download the signed copy. The original is unchanged.

Signature lines are found from labels such as `Name:` and `Họ tên:`.

To use it offline, download `index.html` and open it.

## Limits

- It adds a picture of a signature, not a certificate-based digital signature.
- The dotted date placeholder is covered, not removed from the file.
- Password-protected PDFs must be unlocked first.

Only add a signature with the signer's permission.

## Development

```sh
npm install
npm run build   # src/ -> index.html
npm test -- <pdf> <signature image> <name> <output dir>   # needs Google Chrome
```

GitHub Pages serves `index.html` from `main`, so commit the build output.

## Bundled software

[PDF.js](https://github.com/mozilla/pdf.js) (Apache-2.0), [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT), [fontkit](https://github.com/Hopding/fontkit) (MIT), and a subset of the [Arimo](https://fonts.google.com/specimen/Arimo) font.
