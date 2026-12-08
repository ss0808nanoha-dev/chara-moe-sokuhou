// 話数ごとの感想スレ(「ブルーロック 第371話 感想」など)を見分ける共通処理。
// index.html の threadEpisodeNum() と同じルール:
//   作品タグが付いていて、タイトルに「371話」のような話数があるスレ。
//   アニメの話数と混ざらないよう「アニメ」「期」を含むタイトルは対象外。閲覧注意スレは呼び出し側で除く。
// (api/ の中でも _ で始まるフォルダはページにならない＝部品置き場)

const toHalfDigits = (s) => String(s || "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

function episodePart(text) {
  const m = String(text || "").match(/前編|中編|後編/);
  return m ? m[0] : "";
}

function threadEpisodeNum(t) {
  if (!t || !t.work_tag) return null;
  const title = toHalfDigits(t.title);
  if (/アニメ|期/.test(title)) return null;
  const m = title.match(/(\d{1,4})\s*話/);
  return m ? Number(m[1]) : null;
}

const PART_ORDER = { "後編": 3, "中編": 2, "前編": 1, "": 0 };

// スレ一覧 → 話数スレだけを {thread, n, part} にして、新しい話から順に並べる
function episodeThreads(threads) {
  return (threads || [])
    .map((t) => ({ thread: t, n: threadEpisodeNum(t), part: episodePart(t.title) }))
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n || PART_ORDER[b.part] - PART_ORDER[a.part] || b.thread.id - a.thread.id);
}

// 登場回のラベル「371話　…」→ その話のスレ(前編/後編も見分ける。複数あれば新しいスレ)
function threadForLabel(eps, label) {
  const m = toHalfDigits(label).match(/^\s*第?\s*(\d+)\s*話/);
  if (!m) return null;
  const n = Number(m[1]);
  const part = episodePart(label);
  let best = null;
  for (const x of eps) {
    if (x.n !== n) continue;
    if (part && x.part && x.part !== part) continue;
    if (!best || x.thread.id > best.thread.id) best = x;
  }
  return best ? best.thread : null;
}

// 話数まとめページのURL(/ep/作品名)
const hubPath = (work) => `/ep/${encodeURIComponent(work)}`;

module.exports = { toHalfDigits, episodePart, threadEpisodeNum, episodeThreads, threadForLabel, hubPath };
