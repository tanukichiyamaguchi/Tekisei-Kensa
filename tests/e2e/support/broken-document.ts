// サーバの失敗を起こす補助（失敗の画面と、印刷用ページの失敗の E2E）。Firestore Emulator の文書から項目を 1 つ消すと、その文書を読むサーバの処理
// （lib/db/mappers。欠けた項目は例外にする。02 §5.5）が例外で止まる。本番の一時的な失敗（Firestore が読めないなど）と、画面に届く形は同じ。
// Emulator を止めたり、ほかの文書を触ったりしないので、壊すのがテストごとに作る組織の文書なら、ほかのテストに影響しない。E2E に限った直接書き込みで、
// Emulator の REST を使う（Authorization: Bearer owner は、Emulator だけで効く管理者の印）
const documentUrl = (collection: string, id: string): string => {
  const host = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
  const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-tekisei";
  return `http://${host}/v1/projects/${project}/databases/(default)/documents/${collection}/${id}`;
};

async function call(url: string, method: "GET" | "PATCH", body?: object): Promise<unknown> {
  const res = await fetch(url, {
    method,
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(`Emulator の文書を読み書きできません: ${res.status}`);
  return res.json();
}

/** 文書 collection/id の項目 field を消す。返す関数で、元の値に戻す（サーバが直ったあと） */
export async function breakDocument(
  collection: "adminUsers" | "results",
  id: string,
  field: string,
): Promise<() => Promise<void>> {
  const url = documentUrl(collection, id);
  const { fields } = (await call(url, "GET")) as { readonly fields: Record<string, unknown> };
  const value = fields[field];
  if (value === undefined) throw new Error(`${collection} の文書に ${field} がありません`);
  const write = (next: Record<string, unknown>) =>
    call(`${url}?updateMask.fieldPaths=${field}`, "PATCH", { fields: next });
  await write({});
  return async () => {
    await write({ [field]: value });
  };
}
