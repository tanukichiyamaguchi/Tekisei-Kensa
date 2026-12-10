// M7-compare-13・M7-compare-14（11-5 §5.1）: lib/pdf/filename.ts。pdfFilename（§2.6 のファイル名。除く文字・前後の空白・空の氏名）と、
// contentDispositionFor（応答の見出し。ASCII だけで、filename="result.pdf" と RFC 5987 の形の filename*）。見出しを読む側
// （lib/utils/admin-api.ts の filenameFromDisposition）での往復は tests/unit/utils/admin-api.test.ts。氏名は架空の値
import { describe, expect, it } from "vitest";

import { contentDispositionFor, pdfFilename } from "@/lib/pdf/filename";

const NAME = "見本 花子";

describe("M7-compare-13 pdfFilename（11-5 §2.6）", () => {
  it("全画面は「{氏名}様_診断結果.pdf」、非表示は「{氏名}様_診断結果（評価・リスクなし）.pdf」", () => {
    expect(pdfFilename(NAME, "full")).toBe("見本 花子様_診断結果.pdf");
    expect(pdfFilename(NAME, "restricted")).toBe("見本 花子様_診断結果（評価・リスクなし）.pdf");
  });

  it('記号 \\ / : * ? " < > | の 9 つと、制御文字（改行・タブ・U+0000〜U+001F・U+007F）を除く', () => {
    expect(pdfFilename('a\\b/c:d*e?f"g<h>i|j', "full")).toBe("abcdefghij様_診断結果.pdf");
    expect(pdfFilename("見本\n花子\t\r\u0000\u001F\u007F", "restricted")).toBe(
      "見本花子様_診断結果（評価・リスクなし）.pdf",
    );
  });

  it("除くのは 9 つの記号と制御文字だけ（ほかの記号・全角の記号・U+0080 以降の文字は残す）", () => {
    expect(pdfFilename("見本・花子＊？（1）'#&+!~.\u0080", "full")).toBe(
      "見本・花子＊？（1）'#&+!~.\u0080様_診断結果.pdf",
    );
  });

  it("前後の空白（全角の空白を含む）を除く。除く文字を除いた後に前後に残る空白も除く", () => {
    expect(pdfFilename(" \u3000見本 花子\u3000 ", "full")).toBe("見本 花子様_診断結果.pdf");
    expect(pdfFilename("* 見本", "full")).toBe("見本様_診断結果.pdf");
  });

  it("空の氏名（空白だけを含む）は「診断結果様_診断結果.pdf」。除く文字だけの氏名（***）は「様_診断結果.pdf」（参照元どおり）", () => {
    expect(pdfFilename("", "full")).toBe("診断結果様_診断結果.pdf");
    expect(pdfFilename(" \u3000\t", "restricted")).toBe(
      "診断結果様_診断結果（評価・リスクなし）.pdf",
    );
    expect(pdfFilename("***", "full")).toBe("様_診断結果.pdf");
  });
});

describe("M7-compare-14 contentDispositionFor（11-5 §2.6。見出しを作る側）", () => {
  it("attachment; filename=\"result.pdf\"; filename*=UTF-8''… の形で、' ( ) * と空白も %27 %28 %29 %2A %20 にする", () => {
    expect(contentDispositionFor("a b'(c)*!~-_.pdf")).toBe(
      "attachment; filename=\"result.pdf\"; filename*=UTF-8''a%20b%27%28c%29%2A!~-_.pdf",
    );
  });

  it("日本語・空白・' ( ) * を含む名前でも ASCII だけで、符号化の部分に ' ( ) * と空白が無く、戻すと元の名前", () => {
    const filename = "見本 花子 (O'Brien)*様_診断結果（評価・リスクなし）.pdf";
    const header = contentDispositionFor(filename);
    expect(header).toMatch(/^[\x20-\x7E]+$/);
    const prefix = "attachment; filename=\"result.pdf\"; filename*=UTF-8''";
    expect(header.startsWith(prefix)).toBe(true);
    const encoded = header.slice(prefix.length);
    expect(encoded).not.toMatch(/['()* ";]/);
    expect(decodeURIComponent(encoded)).toBe(filename);
  });
});
