// 類似分析のレーダー（11-5 §2.3.6。K-23 の自作の SVG）。左の枠の大きいレーダー SimilarityRadarSvg と、一覧の小さいレーダー
// SimilarityMiniRadarSvg。軸は 16 本で、渡された値の順（項目順）に真上から時計回り。値は 0〜30（最大 30 で固定）で、丸めずに位置を求め、座標は
// 小数第 1 位で書く（位置の計算と寸法は similarity-view.ts、座標の文字は radar-geometry.ts の formatCoordinate）。
// 大きいレーダーの描く順: 目盛の輪（値 30 → 20 → 10）→ 軸の線 → 目盛の数字 → ほかの人（「一覧の人を全員うすく重ねる」のときだけ）→ 本人と相手
// → 頂点（軸ごとに本人・相手）→ 軸の名前と、その下の本人と相手の値。本人と相手の多角形は乗算で混ざるので、まとまり g.blend（CSS の
// isolation: isolate）に入れ、下の輪の色と混ざらないようにする（小さいレーダーも同じ）。
// 線・塗り・点・文字の色と太さは CSS のクラスで付け（別表A。.sim-root の中で使う）、属性に書かない。2 人の値を同じ図の文字で読めるので、
// 線・塗り・点の色は K-50 の対象外（§2.3.5）。小さいレーダーは読み上げない。フックを使わないので Server でも Client でも描ける
import { formatCoordinate } from "@/lib/presentation/radar-geometry";
import { formatOneDecimal } from "@/lib/presentation/rounding";
import { SIMILARITY_TEXTS } from "@/lib/presentation/similarity-texts";
import {
  SIMILARITY_MINI_RADAR,
  SIMILARITY_RADAR,
  similarityAxisLabel,
  similarityPolygon,
  similarityRadarPoint,
  similarityScaleLabels,
} from "@/lib/presentation/similarity-view";

/** 目盛の輪（値と、地の色のクラス。この順に重ねる） */
const RINGS = [
  { value: 30, className: "bandA" },
  { value: 20, className: "bandB" },
  { value: 10, className: "bandA" },
] as const;

/** 頂点の丸の半径 */
const VERTEX_RADIUS = 4;
/** 軸の名前から値の行までの下がりと、本人の値から相手の値までの間 */
const VALUE_DY = 15;
const VALUE_GAP = 6;

/** 大きいレーダーの多角形の points */
const polygonOf = (values: readonly number[]): string =>
  similarityPolygon(values, SIMILARITY_RADAR.cx, SIMILARITY_RADAR.cy, SIMILARITY_RADAR.radius);

/** 小さいレーダーの多角形の points */
const miniPolygonOf = (values: readonly number[]): string =>
  similarityPolygon(
    values,
    SIMILARITY_MINI_RADAR.cx,
    SIMILARITY_MINI_RADAR.cy,
    SIMILARITY_MINI_RADAR.radius,
  );

/** 大きいレーダーの、軸の値の点の頂点の丸 */
function Vertex(props: {
  readonly className: "vx-a" | "vx-b";
  readonly index: number;
  readonly value: number;
}) {
  const { cx, cy, radius } = SIMILARITY_RADAR;
  const point = similarityRadarPoint(props.index, props.value, cx, cy, radius);
  return (
    <circle
      className={props.className}
      cx={formatCoordinate(point.x)}
      cy={formatCoordinate(point.y)}
      r={VERTEX_RADIUS}
    />
  );
}

/** 本人と相手を重ねた大きいレーダー（viewBox 0 0 680 610） */
export function SimilarityRadarSvg(props: {
  /** 特性の名前（項目順の 16 個。軸の名前） */
  readonly labels: readonly string[];
  /** 本人の値（項目順の 16 個） */
  readonly subject: readonly number[];
  /** 相手の値（項目順の 16 個） */
  readonly other: readonly number[];
  /** ほかの人の値（1 人が項目順の 16 個。重ねないときは空） */
  readonly others: readonly (readonly number[])[];
}) {
  const { labels, subject, other, others } = props;
  const { width, height, cx, cy, radius, max } = SIMILARITY_RADAR;
  return (
    <svg
      className="radar"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={SIMILARITY_TEXTS.labels.radar}
    >
      {RINGS.map((ring) => (
        <polygon
          key={ring.value}
          className={ring.className}
          points={polygonOf(labels.map(() => ring.value))}
        />
      ))}
      {labels.map((label, i) => {
        const end = similarityRadarPoint(i, max, cx, cy, radius);
        return (
          <line
            key={label}
            className="axis"
            x1={formatCoordinate(cx)}
            y1={formatCoordinate(cy)}
            x2={formatCoordinate(end.x)}
            y2={formatCoordinate(end.y)}
          />
        );
      })}
      {similarityScaleLabels().map((scale) => (
        <text
          key={scale.value}
          className="scale"
          x={formatCoordinate(scale.x)}
          y={formatCoordinate(scale.y)}
        >
          {scale.value}
        </text>
      ))}
      {/* 一覧の人の並びの順（読むだけの図なので、key は並びの番号でよい） */}
      {others.map((values, i) => (
        <polygon key={i} className="shape-bg" points={polygonOf(values)} />
      ))}
      <g className="blend">
        <polygon className="shape-a" points={polygonOf(subject)} />
        <polygon className="shape-b" points={polygonOf(other)} />
      </g>
      {labels.map((label, i) => (
        <g key={label}>
          <Vertex className="vx-a" index={i} value={subject[i] ?? 0} />
          <Vertex className="vx-b" index={i} value={other[i] ?? 0} />
        </g>
      ))}
      {labels.map((label, i) => {
        const at = similarityAxisLabel(i);
        const x = formatCoordinate(at.x);
        return (
          <text
            key={label}
            className="alab"
            x={x}
            y={formatCoordinate(at.y)}
            textAnchor={at.anchor}
          >
            {label}
            <tspan className="aval a" x={x} dy={VALUE_DY}>
              {formatOneDecimal(subject[i] ?? 0)}
            </tspan>
            <tspan className="aval b" dx={VALUE_GAP}>
              {formatOneDecimal(other[i] ?? 0)}
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}

/** 一覧の人のボタンの小さいレーダー（viewBox 0 0 52 52。読み上げない） */
export function SimilarityMiniRadarSvg(props: {
  /** 本人の値（項目順の 16 個） */
  readonly subject: readonly number[];
  /** 一覧の人の値（項目順の 16 個） */
  readonly other: readonly number[];
}) {
  const { subject, other } = props;
  const { size, max } = SIMILARITY_MINI_RADAR;
  return (
    <svg className="mini" viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
      <polygon className="miniweb" points={miniPolygonOf(subject.map(() => max))} />
      <g className="blend">
        <polygon className="shape-a" points={miniPolygonOf(subject)} />
        <polygon className="shape-b" points={miniPolygonOf(other)} />
      </g>
    </svg>
  );
}
