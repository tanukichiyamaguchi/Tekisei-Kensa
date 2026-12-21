// 文字のロゴ（11-8 §2.3.3。K-37）。参照元の製品名の画像の代わりに、サービス名「適性検査」（BRAND.name）を文字で出す。展開の形
// （variant="full"）は 1 行、折りたたみの形（"compact"）は 2 行の「適性」「検査」（BRAND.compactLines）。サイドメニューのロゴの欄は
// 両方を置き、CSS が形に合う方を見せる（別表A の 4・5）。上の帯と重ねて出すメニューは展開の形だけを置く。
// 見出しの要素・リンクにしない（各画面の見出し 1 が画面の名前。押しても移らない）。読み上げの名前は「適性検査」1 つ: 展開の形は
// 文字をじかに置き、折りたたみの形は見えない文字「適性検査」と、読み上げない 2 行を置く（span には aria-label を付けない。名前を
// 付けられない役割のため）。画像のロゴに差し替えるときは BRAND.logo に public/ の下の画像のパスを入れる（代替テキストは「適性検査」。
// 大きさは別表A の 4）。props の logo はテストで画像の形を描くためのもので、画面の部品は渡さない（既定は BRAND.logo）。
// フックを使わないので Server でも Client でも描ける
import { BRAND } from "@/lib/presentation/brand";

export function BrandLogo({
  variant,
  logo = BRAND.logo,
}: {
  readonly variant: "full" | "compact";
  /** 画像のロゴのパス（省くと BRAND.logo。今は両方 null で文字を出す） */
  readonly logo?: (typeof BRAND)["logo"];
}) {
  if (variant === "full") {
    return (
      <span className="adm-logo adm-logo--full">
        {logo.full !== null ? <img src={logo.full} alt={BRAND.name} /> : BRAND.name}
      </span>
    );
  }
  return (
    <span className="adm-logo adm-logo--compact">
      {logo.compact !== null ? (
        <img src={logo.compact} alt={BRAND.name} />
      ) : (
        <>
          <span className="adm-visually-hidden">{BRAND.name}</span>
          {BRAND.compactLines.map((line) => (
            <span key={line} className="adm-logo__line" aria-hidden="true">
              {line}
            </span>
          ))}
        </>
      )}
    </span>
  );
}
