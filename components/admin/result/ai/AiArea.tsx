"use client";
// AI 解説の領域（11-6 §2.1・§2.2・§2.12・§3.9。参照元定義の Group AI。見た目は別表C）。要素 id ai は目次の「AI解説」の行き先。
// 画面の形（variant="screen"。既定。AiAreaScreen）: 結果詳細のページ（Server Component）が作り、11-4 の ResultDetailPage を通して
// ResultDetailBody の aiArea に渡す（目次と新しいレイアウトの間）。section#ai（読み上げの名前「AI解説」）に、上にタブの行（AiTabs）、
// その下に出せるタブ（visibleTabs。採用向け・育成・定着・経年比較。表示上の役職が責任者の受験は経年比較だけ）のパネルをすべて描き、
// 選んでいないパネルは hidden で隠す（タブを切り替えても読み直しを失わない。§2.1）。初めのタブ initialTab は、ページが URL の ai から
// initialAiTab で選んだもの（§3.7.6）。選んだタブは、描いた直後とタブを変えるたびに画面の状態（useResultViewState() の aiTab）に書く
// （URL は変えない。PDF のダウンロードが読んで PDF の要求に付ける）。採用向けと育成・定着のパネルには、押した生成ボタンが消えるときに
// 選んでいるタブへ焦点を移す関数を渡す（§2.3.2）。
// 経年比較のタブのパネルの枠（div.ai-panel.ai-panel--longitudinal。role="tabpanel"）はここで描き、中身は 11-7 の LongitudinalPanel
// （key={resultId}。根の div.kh から描く）。パネルには選んでいるかを渡す（タブを開いたときの読み上げと、1 年経過の帯から開いたときに
// パネルが見えてから焦点を移すため。11-7 §2.14・§2.9）。1 年経過の帯（11-7 の OneYearBand）が useLongitudinalBridge() の依頼の番号
// reexamRequest を増やしたら、経年比較のタブを選ぶ（描いた時の番号より増えたときだけ。専用リンク画面はパネルが開く。§3.9）。
// レポートの名字の置き換え（11-6 §2.6.7）の氏名は、AiArea の props に足さず、応答の current.respondentName をパネルに渡す（値の出どころを
// 1 つにする。11-6 §3.6 の LongitudinalExamDto.respondentName）。スコア比較の変化なしの初めの値は、画面の状態（useResultViewState() の
// aiKeinenFlat。11-6 §3.7.6）をパネルに渡す（レポートが切り替えのたびに書く）。
// 印刷の形（variant="print"。§2.12）: 印刷用ページ（11-5 の PrintResultDocument）が、全画面の PDF だけ、loadPrintAiArea の PrintAiArea
// （表示中のタブの 1 種類だけのデータ。§3.7.8）から作る。section#ai に data-variant="print" と inert（ボタン・タブ・選択欄は画面と同じ
// 見た目で描くが押せない）を付け、タブの行（出せるタブ。表示中のタブが選ばれた見た目）と、表示中のタブのパネルだけを描く（ほかの
// タブのパネルは描かない）。フックを呼ぶ前に返し、フック（画面の状態への書き込み・1 年経過の帯・通知の Toast を使う生成のフック・
// 状態の読み直し）を使わない（通知の Provider の無い印刷用ページでも描ける）。採用向け・育成・定着は RecruitmentPanelPrint・
// TrainingPanelPrint、経年比較は画面と同じパネルの枠の中に LongitudinalPanel の印刷の形（スコア比較の変化なしは initialFlat。
// 画面の状態の aiKeinenFlat を印刷用ページが渡す）。読み上げの要素（生成中の role="status"・失敗の枠の role="alert"・経年比較の通知の
// 領域）は置かない。動きは別表C の C.1 の #ai[data-variant="print"] の指定で止まる。
// CSS: ai-area.css はここで読み込み、経年比較のパネルが読み込む 11-7 の longitudinal.css より先になるよう、部品の import より前に置く
// （longitudinal.css は ai-area.css の C.6 の #ai .kh に足す形。11-6 §3.10・11-7 §4.5）
import "./ai-area.css";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { AiTabs, type AiTabRefs } from "./AiTabs";
import { RecruitmentPanel, RecruitmentPanelPrint } from "./RecruitmentPanel";
import { TrainingPanel, TrainingPanelPrint } from "./TrainingPanel";
import {
  useResultViewActions,
  useResultViewState,
} from "@/components/admin/result/ResultViewStateContext";
import { useLongitudinalBridge } from "@/components/admin/result/longitudinal/longitudinal-bridge";
import { LongitudinalPanel } from "@/components/admin/result/longitudinal/LongitudinalPanel";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import type { AiAreaDto } from "@/lib/services/dto/ai";
import type { PrintAiArea, PrintAiPanel } from "@/lib/services/print-data";

export function AiArea(
  props:
    | {
        readonly variant?: "screen" | undefined;
        readonly resultId: string;
        readonly initial: AiAreaDto;
        /** 初めに選ぶタブ（ページが initialAiTab(visibleTabs, URL の ai) で選んだもの。visibleTabs のどれか） */
        readonly initialTab: AiAnalysisKind;
      }
    | {
        readonly variant: "print";
        readonly resultId: string;
        /** 印刷の AI 解説の領域（loadPrintAiArea。タブの行と、表示中のタブ activeTab の 1 種類のデータ） */
        readonly print: PrintAiArea;
        /** 経年比較のスコア比較で変化なしも出すか（画面の状態の aiKeinenFlat。11-6 §3.7.6） */
        readonly initialFlat: boolean;
      },
) {
  // 印刷の形はフックを呼ぶ前に返す
  if (props.variant === "print") {
    const { print } = props;
    return (
      <section id="ai" aria-label={AI_TEXTS.area.label} data-variant="print" inert>
        <AiTabs variant="print" tabs={print.visibleTabs} selected={print.activeTab} />
        {printPanelOf(props.resultId, print.panel, props.initialFlat)}
      </section>
    );
  }
  return (
    <AiAreaScreen resultId={props.resultId} initial={props.initial} initialTab={props.initialTab} />
  );
}

/** 印刷の形の表示中のタブのパネル（その種類の印刷の形。フックを使わない） */
function printPanelOf(resultId: string, panel: PrintAiPanel, initialFlat: boolean): ReactNode {
  switch (panel.kind) {
    case "recruitment":
      return <RecruitmentPanelPrint state={panel.state} />;
    case "training":
      return <TrainingPanelPrint state={panel.state} />;
    case "longitudinal":
      return (
        <div
          className="ai-panel ai-panel--longitudinal"
          id="ai-panel-longitudinal"
          role="tabpanel"
          aria-labelledby="ai-tab-longitudinal"
        >
          <LongitudinalPanel
            key={resultId}
            resultId={resultId}
            initial={panel.state}
            respondentName={panel.state.current.respondentName}
            variant="print"
            initialFlat={initialFlat}
          />
        </div>
      );
  }
}

/** 画面の形（タブを選び、すべてのパネルを描いて選んでいないパネルを隠す） */
function AiAreaScreen(props: {
  readonly resultId: string;
  readonly initial: AiAreaDto;
  readonly initialTab: AiAnalysisKind;
}) {
  const { initial } = props;
  const [tab, setTab] = useState<AiAnalysisKind>(props.initialTab);
  const tabRefs: AiTabRefs = useRef<Partial<Record<AiAnalysisKind, HTMLButtonElement | null>>>({});
  const { setAiTab } = useResultViewActions();
  const setAiTabRef = useRef(setAiTab);
  setAiTabRef.current = setAiTab;
  // 経年比較のスコア比較で変化なしも出しているか（レポートの初めの値。11-6 §3.7.6）
  const { aiKeinenFlat } = useResultViewState();

  // 選んだタブを画面の状態に書く（初めの描画を含む）
  useEffect(() => {
    setAiTabRef.current(tab);
  }, [tab]);

  // 1 年経過の帯の「再受験を依頼する」: 依頼の番号が増えたら経年比較のタブを選ぶ（11-7 §2.9 の 1）
  const { reexamRequest } = useLongitudinalBridge();
  const seenReexamRequest = useRef(reexamRequest);
  useEffect(() => {
    if (reexamRequest > seenReexamRequest.current) setTab("longitudinal");
    seenReexamRequest.current = reexamRequest;
  }, [reexamRequest]);

  const recruitment = initial.visibleTabs.includes("recruitment") ? initial.recruitment : null;
  const training = initial.visibleTabs.includes("training") ? initial.training : null;
  const longitudinal = initial.visibleTabs.includes("longitudinal");

  return (
    <section id="ai" aria-label={AI_TEXTS.area.label}>
      <AiTabs tabs={initial.visibleTabs} selected={tab} onSelect={setTab} tabRefs={tabRefs} />
      {recruitment !== null ? (
        <RecruitmentPanel
          resultId={props.resultId}
          initial={recruitment}
          selected={tab === "recruitment"}
          focusTab={(options) => tabRefs.current.recruitment?.focus(options)}
        />
      ) : null}
      {training !== null ? (
        <TrainingPanel
          resultId={props.resultId}
          initial={training}
          selected={tab === "training"}
          focusTab={(options) => tabRefs.current.training?.focus(options)}
        />
      ) : null}
      {longitudinal ? (
        <div
          className="ai-panel ai-panel--longitudinal"
          id="ai-panel-longitudinal"
          role="tabpanel"
          aria-labelledby="ai-tab-longitudinal"
          hidden={tab !== "longitudinal"}
        >
          <LongitudinalPanel
            key={props.resultId}
            resultId={props.resultId}
            initial={initial.longitudinal}
            respondentName={initial.longitudinal.current.respondentName}
            variant="screen"
            selected={tab === "longitudinal"}
            initialFlat={aiKeinenFlat}
          />
        </div>
      ) : null}
    </section>
  );
}
