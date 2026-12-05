"use client";
// AI 解説の領域（11-6 §2.1・§2.2・§3.9。参照元定義の Group AI。見た目は別表C）。結果詳細のページ（Server Component）が作り、11-4 の
// ResultDetailPage を通して ResultDetailBody の aiArea に渡す（目次と新しいレイアウトの間。要素 id ai は目次の「AI解説」の行き先）。
// section#ai（読み上げの名前「AI解説」）に、上にタブの行（AiTabs）、その下に出せるタブ（visibleTabs。採用向け・育成・定着・経年比較。
// 表示上の役職が責任者の受験は経年比較だけ）のパネルをすべて描き、選んでいないパネルは hidden で隠す（タブを切り替えても読み直しを
// 失わない。§2.1）。初めのタブ initialTab は、ページが URL の ai から initialAiTab で選んだもの（§3.7.6）。選んだタブは、描いた直後と
// タブを変えるたびに画面の状態（useResultViewState() の aiTab）に書く（URL は変えない。PDF のダウンロード（PR-7.12）が読む）。採用向けと
// 育成・定着のパネルには、押した生成ボタンが消えるときに選んでいるタブへ焦点を移す関数を渡す（§2.3.2）。
// 経年比較のタブのパネルの枠（div.ai-panel.ai-panel--longitudinal。role="tabpanel"）はここで描き、中身は 11-7 の LongitudinalPanel
// （key={resultId}。根の div.kh から描く）。パネルには選んでいるかを渡す（タブを開いたときの読み上げと、1 年経過の帯から開いたときに
// パネルが見えてから焦点を移すため。11-7 §2.14・§2.9）。1 年経過の帯（11-7 の OneYearBand）が useLongitudinalBridge() の依頼の番号
// reexamRequest を増やしたら、経年比較のタブを選ぶ（描いた時の番号より増えたときだけ。専用リンク画面はパネルが開く。§3.9）。
// レポートの名字の置き換え（11-6 §2.6.7）の氏名は、AiArea の props に足さず、応答の current.respondentName をパネルに渡す（値の出どころを
// 1 つにする。11-6 §3.6 の LongitudinalExamDto.respondentName）。スコア比較の変化なしの初めの値は、画面の状態（useResultViewState() の
// aiKeinenFlat。11-6 §3.7.6）をパネルに渡す（レポートが切り替えのたびに書く）。印刷の形の variant は PR-7.12 が足す。
// CSS: ai-area.css はここで読み込み、経年比較のパネルが読み込む 11-7 の longitudinal.css より先になるよう、部品の import より前に置く
// （longitudinal.css は ai-area.css の C.6 の #ai .kh に足す形。11-6 §3.10・11-7 §4.5。印刷用ページは PR-7.12 まで
// PrintResultDocument が読み込む）
import "./ai-area.css";

import { useEffect, useRef, useState } from "react";

import { AiTabs, type AiTabRefs } from "./AiTabs";
import { RecruitmentPanel } from "./RecruitmentPanel";
import { TrainingPanel } from "./TrainingPanel";
import {
  useResultViewActions,
  useResultViewState,
} from "@/components/admin/result/ResultViewStateContext";
import { useLongitudinalBridge } from "@/components/admin/result/longitudinal/longitudinal-bridge";
import { LongitudinalPanel } from "@/components/admin/result/longitudinal/LongitudinalPanel";
import type { AiAnalysisKind } from "@/lib/ai/kinds";
import { AI_TEXTS } from "@/lib/presentation/ai-texts";
import type { AiAreaDto } from "@/lib/services/dto/ai";

export function AiArea(props: {
  readonly resultId: string;
  readonly initial: AiAreaDto;
  /** 初めに選ぶタブ（ページが initialAiTab(visibleTabs, URL の ai) で選んだもの。visibleTabs のどれか） */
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
