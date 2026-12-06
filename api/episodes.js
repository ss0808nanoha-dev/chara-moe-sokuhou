// ブルーロックの話数・タイトル・マガポケ(公式)のページを返すサーバー関数。
// - 登場回の入力候補(「157」→「157話　カイザー」)と、登場回一覧の「マガポケで読む」リンクに使う。
// - 全話の一覧は data/bluelock-episodes.json に保存済み(マガポケの各話ページから話数・タイトル・日付だけを取得)。
// - 毎週の新しい話は、ここでマガポケの最新話ページを見て自動で追加する(結果は1時間キャッシュ)。
//   取得に失敗しても保存済みの一覧だけで返すので、サイト側は止まらない。

const SAVED = require("../data/bluelock-episodes.json"); // [{n, t, id, d}]
// 単行本の巻数 → ISBN(国立国会図書館サーチで調べた通常版)。登場回の表紙画像を正しい巻で出すのに使う。
// 新刊が出たら data/bluelock-volumes.json に1行足す(無い巻は「ブルーロック N巻」の検索で代用される)。
const VOLUMES = require("../data/bluelock-volumes.json"); // {"18": "9784065272886", ...}

const WORK = "ブルーロック";
const BASE = "https://pocket.shonenmagazine.com/title/00617/episode/";
const UA = "Mozilla/5.0 (compatible; chara-moe-sokuhou episode list)";

async function getPayload(episodeId) {
  const res = await fetch(BASE + episodeId, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`magapoke ${res.status}`);
  const html = await res.text();
  const m = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("no payload");
  return JSON.parse(m[1]);
}

// 「【第371話】「タイトル」」→ {n:371, t:"タイトル"}。番号の無い回(単行本宣伝話など)は null
function parseName(name) {
  const m = String(name || "").match(/^【第(\d+)話】「?(.*?)」?$/);
  return m ? { n: Number(m[1]), t: m[2] } : null;
}

function episodeFromPayload(d, id) {
  for (const x of d) {
    if (x && typeof x === "object" && !Array.isArray(x) && "episode_name" in x && "episode_id" in x && d[x.episode_id] === id) {
      const p = parseName(d[x.episode_name]);
      return p ? { ...p, id, d: String(d[x.start_time] || "").slice(0, 10) } : null;
    }
  }
  return null;
}

module.exports = async function handler(req, res) {
  let episodes = SAVED.slice();
  try {
    // 保存済みの最後の話のページに、全話のID一覧が入っている → 知らないIDが新しい話
    const known = new Set(SAVED.map((e) => e.id));
    const last = SAVED[SAVED.length - 1];
    const d = await getPayload(last.id);
    let ids = [];
    for (const x of d) {
      if (x && typeof x === "object" && !Array.isArray(x) && "episode_id_list" in x) {
        ids = d[x.episode_id_list].map((j) => d[j]);
        break;
      }
    }
    const fresh = ids.filter((id) => !known.has(id)).slice(-5); // 念のため一度に5話まで
    for (const id of fresh) {
      try {
        const ep = episodeFromPayload(await getPayload(id), id);
        if (ep) episodes.push(ep);
      } catch (e) {
        console.error("episode fetch error", id, e.message);
      }
    }
  } catch (e) {
    console.error("episode list update error", e.message);
  }
  episodes.sort((a, b) => a.n - b.n || a.id - b.id);

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
  res.end(JSON.stringify({ work: WORK, base: BASE, episodes, volumes: VOLUMES }));
};
