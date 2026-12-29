// ブラウザのタブの絵とホーム画面の絵（青緑の地に白い「適」）のファイル。Next.js のファイルの名前の決まり（app/favicon.ico・app/icon.png・
// app/apple-icon.png）で置くと、すべての画面の head に link が入る（link が入り、ログインなしで読めることは E2E の app-icons.spec.ts）。
// 字は、同梱の Noto Sans JP の字形を図形に直したもので、書体のファイルは使わない。
// - favicon.ico: タブの絵。画数の多い字なので、16px と 32px は、線がにじんでつぶれないように、線の縁を画素の境目に合わせた別の絵にしてある
// - icon.png: 192px の絵（タブのほかで、大きい絵が要るとき）
// - apple-icon.png: iPhone のホーム画面の絵。透ける所は黒く塗られるので、四すみまで青緑で塗る（角は iPhone が丸める）
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const APP = fileURLToPath(new URL("../../../app", import.meta.url));

/** 地の色（管理画面の主なボタンの青緑 #397F94）と字の色 */
const GROUND = [57, 127, 148] as const;
const LETTER = [255, 255, 255] as const;

type Pixel = readonly [red: number, green: number, blue: number, alpha: number];

interface Picture {
  readonly width: number;
  readonly height: number;
  /** 画素（左上から右へ、上の行から） */
  readonly pixels: readonly Pixel[];
}

/** PNG を読む（8 ビットの RGB か RGBA で、行のフィルタなしのものだけ） */
function readPng(file: Buffer): Picture {
  const data: Buffer[] = [];
  let header: Buffer = Buffer.alloc(0);
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) {
    const type = file.toString("latin1", at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + file.readUInt32BE(at));
    if (type === "IHDR") header = body;
    if (type === "IDAT") data.push(body);
  }
  const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  const channels = new Map([
    [2, 3],
    [6, 4],
  ]).get(header.readUInt8(9));
  if (header.readUInt8(8) !== 8 || channels === undefined) throw new Error("想定の PNG の形でない");
  const raw = inflateSync(Buffer.concat(data));
  const stride = 1 + width * channels;
  const pixels: Pixel[] = [];
  for (let y = 0; y < height; y += 1) {
    if (raw.readUInt8(y * stride) !== 0) throw new Error("行にフィルタのある PNG は読めない");
    for (let x = 0; x < width; x += 1) {
      const p = y * stride + 1 + x * channels;
      const alpha = channels === 4 ? raw.readUInt8(p + 3) : 255;
      pixels.push([raw.readUInt8(p), raw.readUInt8(p + 1), raw.readUInt8(p + 2), alpha]);
    }
  }
  return { width, height, pixels };
}

/** ICO の中の絵を、入っている順に読む（32 ビットの BMP。下の行から、青・緑・赤・透け具合の順に並ぶ） */
function readIco(file: Buffer): readonly Picture[] {
  return Array.from({ length: file.readUInt16LE(4) }, (_, i) => {
    const at = file.readUInt32LE(6 + i * 16 + 12);
    // 高さは、色と、透ける所の印の 2 つ分
    const [width, height] = [file.readInt32LE(at + 4), file.readInt32LE(at + 8) / 2];
    if (file.readUInt16LE(at + 14) !== 32) throw new Error("想定の ICO の形でない");
    const pixels: Pixel[] = [];
    for (let y = height - 1; y >= 0; y -= 1) {
      for (let x = 0; x < width; x += 1) {
        const p = at + file.readUInt32LE(at) + (y * width + x) * 4;
        const [blue, green, red, alpha] = [0, 1, 2, 3].map((n) => file.readUInt8(p + n));
        pixels.push([red!, green!, blue!, alpha!]);
      }
    }
    return { width, height, pixels };
  });
}

const read = (name: string): Buffer => readFileSync(path.join(APP, name));

/** 全体のうち、色が color で透けない画素の割合 */
const shareOf = (picture: Picture, color: readonly number[]): number =>
  picture.pixels.filter((p) => p[3] === 255 && color.every((v, i) => p[i] === v)).length /
  picture.pixels.length;

/** 見える画素のうち、地の色と字の色の間（字の縁のなめらかさ）でない色のもの */
const otherColors = (picture: Picture): readonly Pixel[] =>
  picture.pixels.filter((p) => {
    if (p[3] === 0) return false;
    const mix = (p[0] - GROUND[0]) / (LETTER[0] - GROUND[0]);
    return GROUND.some((v, i) => Math.abs(p[i]! - (v + mix * (LETTER[i]! - v))) > 2);
  });

/** 四すみの透け具合（左上・右上・左下・右下） */
const corners = ({ width, height, pixels }: Picture): readonly number[] =>
  [0, width - 1, width * (height - 1), width * height - 1].map((i) => pixels[i]![3]);

describe("ブラウザのタブの絵とホーム画面の絵（app/ のアイコン）", () => {
  it("置くのは 3 つだけ（SVG を足すと、SVG を選ぶブラウザで、16px・32px に合わせた絵が使われない。画面ごとのアイコンも置かない）", () => {
    const icons = readdirSync(APP, { recursive: true, encoding: "utf8" })
      .map((file) => file.split(path.sep).join("/"))
      .filter((file) => /(^|\/)(favicon|icon|apple-icon)\d?\.[a-z]+$/.test(file));
    expect(icons.sort()).toEqual(["apple-icon.png", "favicon.ico", "icon.png"]);
  });

  it("favicon.ico は 32px・16px・48px の順（Next.js は、link の sizes に 1 枚目の大きさだけを書く）。icon.png は 192px、apple-icon.png は 180px", () => {
    const size = ({ width, height }: Picture) => [width, height];
    expect(readIco(read("favicon.ico")).map(size)).toEqual([
      [32, 32],
      [16, 16],
      [48, 48],
    ]);
    expect(size(readPng(read("icon.png")))).toEqual([192, 192]);
    expect(size(readPng(read("apple-icon.png")))).toEqual([180, 180]);
  });

  it("どの絵も、青緑 #397F94 の地に白い字で、ほかの色が無い。四すみは、ホーム画面の絵だけ透けない（どこも透けない）", () => {
    const [ico32, ico16, ico48] = readIco(read("favicon.ico"));
    const apple = readPng(read("apple-icon.png"));
    for (const [name, picture, corner] of [
      ["favicon.ico の 16px", ico16!, 0],
      ["favicon.ico の 32px", ico32!, 0],
      ["favicon.ico の 48px", ico48!, 0],
      ["icon.png", readPng(read("icon.png")), 0],
      ["apple-icon.png", apple, 255],
    ] as const) {
      expect(otherColors(picture), `${name}のほかの色`).toEqual([]);
      expect(shareOf(picture, GROUND), `${name}の地の割合`).toBeGreaterThan(0.15);
      expect(shareOf(picture, LETTER), `${name}の字の割合`).toBeGreaterThan(0.15);
      expect(corners(picture), `${name}の四すみ`).toEqual([corner, corner, corner, corner]);
    }
    expect(apple.pixels.every((p) => p[3] === 255)).toBe(true);
  });

  it("favicon.ico の 16px は、にじみ（地の色と字の色の間の色）のない画素が半分より多い（大きい絵を縮めただけでは、4 割ほどで、字がつぶれる）", () => {
    const ico16 = readIco(read("favicon.ico"))[1]!;
    expect(ico16.width).toBe(16);
    expect(shareOf(ico16, GROUND) + shareOf(ico16, LETTER)).toBeGreaterThan(0.5);
  });
});
