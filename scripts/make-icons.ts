/**
 * Genererer app-ikoner (PWA + iOS) ud fra en SVG. Kør: npm run icons
 * De færdige PNG-filer ligger i public/icons og er tjekket ind, så scriptet kun skal køres ved ændringer.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const out = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(out, { recursive: true });

/** scale < 1 giver luft omkring mærket (til maskable-ikoner, hvor kanten kan blive beskåret). */
function svg(scale: number, radius: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="#fbf5ea"/>
  <g transform="translate(256 262) scale(${scale}) translate(-256 -256)">
    <g fill="#f2b632">
      <ellipse cx="256" cy="196" rx="62" ry="124"/>
      <ellipse cx="146" cy="288" rx="57" ry="112" transform="rotate(-32 146 288)"/>
      <ellipse cx="366" cy="288" rx="57" ry="112" transform="rotate(32 366 288)"/>
    </g>
    <ellipse cx="236" cy="150" rx="15" ry="46" fill="#fff" opacity=".45"/>
  </g>
</svg>`;
}

async function main() {
  const regular = Buffer.from(svg(1, 0));
  const maskable = Buffer.from(svg(0.72, 0));
  await sharp(regular).resize(192, 192).png().toFile(path.join(out, "icon-192.png"));
  await sharp(regular).resize(512, 512).png().toFile(path.join(out, "icon-512.png"));
  await sharp(regular).resize(180, 180).png().toFile(path.join(out, "apple-touch-icon.png"));
  await sharp(maskable).resize(512, 512).png().toFile(path.join(out, "icon-maskable-512.png"));
  await sharp(regular).resize(48, 48).png().toFile(path.join(process.cwd(), "src", "app", "icon.png"));
  console.log("Ikoner skrevet til public/icons");
}

main();
