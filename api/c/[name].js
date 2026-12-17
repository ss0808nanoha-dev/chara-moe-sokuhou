// 検索エンジンのクローラーにだけ、キャラクターごとのページを実際のHTMLとして返すサーバー関数。
// index.html側はキャラ名で検索すると画面内の状態(JS)だけが変わり、
// URLはトップページのままだったため、Googleで「キャラ名」検索しても
// このサイトの該当ページが出てこない問題があった。
//
// api/t/[id].js と同じ Dynamic Rendering 手法:
// - クローラー: このページで直接、キャラの登場回・活躍回ランキングとスレ一覧を返す→検索に出る
// - 人間のブラウザ: 即座にサーバー側で #c=キャラ名 のハッシュ付きURLへリダイレクト
//   →見た目は今まで通りの本物のサイトそのまま(検索結果フィルタ)

const { episodeThreads, threadForLabel, hubPath } = require("../_lib/episode-threads");
const { withLayout } = require("../_lib/layout");

const SUPABASE_URL = "https://xflcbgsonmvvzbefbreq.supabase.co";
const SUPABASE_KEY = "sb_publishable_in8cVtZwe3SbE0l6Y3Jf2Q_awVX6mJY";
const SITE_URL = "https://chara-moe-sokuhou.com";

// 「・」が無いキャラ名は自動で短い呼び名を作れないので、ここで手で指定する。
// 配列の先頭がタイトル等で使う呼び名、2つ目以降は表記ゆれ(説明文に添える)。
// ここに無く「・」も無いキャラは、フルネームだけで扱う。
const CHARA_NICKNAMES = {
  "潔世一": ["潔"],
  "蜂楽廻": ["蜂楽"],
  "千切豹馬": ["千切"],
  "國神練介": ["國神", "国神"],
  "凪誠士郎": ["凪"],
  "御影玲王": ["玲王"],
  "馬狼照英": ["馬狼"],
  "糸師凛": ["凛"],
  "糸師冴": ["冴"],
  "雷市陣吾": ["雷市"],
  "五十嵐栗夢": ["イガグリ", "五十嵐"],
  "久遠渉": ["久遠"],
  "成早朝日": ["成早"],
  "今村遊太": ["今村"],
  "伊右衛門送人": ["伊右衛門"],
  "我牙丸吟": ["我牙丸"],
  "絵心甚八": ["絵心"],
  "鰐間計助": ["計助"],
  "鰐間淳壱": ["淳壱"],
  "二子一揮": ["二子"],
  "大川響鬼": ["大川"],
  "帝襟アンリ": ["アンリ"],
  "剣城斬鉄": ["斬鉄"],
  "不乱蔦宏俊": ["不乱蔦"],
  "吉良涼介": ["吉良"],
  "雪宮剣優": ["雪宮"],
  "黒名蘭世": ["黒名"],
  "士道龍聖": ["士道"],
  "時光青志": ["時光"],
  "乙夜影汰": ["乙夜"],
  "烏旅人": ["烏"],
  "氷織羊": ["氷織"],
  "オリヴァ・愛空": ["愛空"],
};

const BOT_UA_RE = /bot|crawl|spider|slurp|inspectiontool|googlebot|google-inspectiontool|adsbot-google|mediapartners-google|google-read-aloud|storebot-google|bingbot|yandex|baiduspider|duckduckbot|facebookexternalhit|twitterbot|threadsbot|discordbot|slackbot|telegrambot|whatsapp|linkedinbot|pinterest|redditbot|semrushbot|ahrefsbot|mj12bot|dotbot|gptbot|chatgpt-user|oai-searchbot|perplexitybot|ccbot|bytespider|applebot|petalbot|lighthouse|headlesschrome/i;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

async function sbGet(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });
  return res.json();
}

// 作品名 → よく検索される略称
const WORK_ABBR = { "ブルーロック": "ブルロ" };

module.exports = async function handler(req, res) {
  try {
    const raw = req.query.name;
    if (!raw) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }
    let name;
    try {
      name = decodeURIComponent(raw);
    } catch {
      name = raw;
    }

    const threads = await sbGet(
      `threads?chara_tag=eq.${encodeURIComponent(name)}&caution_reason=is.null&select=id,title,work_tag&order=id.desc&limit=100`
    );

    // スレがまだ無くても、登場回が登録されていればキャラページとして扱う
    let threadList = Array.isArray(threads) ? threads : [];
    if (threadList.length === 0) {
      const anyAppearance = await sbGet(
        `chara_appearances?chara_tag=eq.${encodeURIComponent(name)}&select=id&limit=1`
      );
      if (!Array.isArray(anyAppearance) || anyAppearance.length === 0) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end("<!doctype html><html><body>キャラクターが見つかりません</body></html>");
        return;
      }
    }

    const ua = req.headers["user-agent"] || "";
    const isBot = BOT_UA_RE.test(ua);

    // 人間のブラウザには、見慣れた本物のサイト画面(検索結果フィルタ)をそのまま見せる
    if (!isBot) {
      res.statusCode = 302;
      res.setHeader("Location", `/#c=${encodeURIComponent(name)}`);
      res.end();
      return;
    }

    // ここから先はクローラー向け：登場回・活躍回ランキングとスレ一覧を直接返す
    // media_type/volume列は後から追加したので、未作成の環境でもページ自体は出せるようフォールバックする
    // level(活躍レベル)列も後から追加したので、未作成なら level 無しで取り直す
    let appearances = await sbGet(
      `chara_appearances?chara_tag=eq.${encodeURIComponent(name)}&select=id,label,note,media_type,volume,level&order=id.asc&limit=200`
    );
    if (!Array.isArray(appearances)) {
      appearances = await sbGet(
        `chara_appearances?chara_tag=eq.${encodeURIComponent(name)}&select=id,label,note,media_type,volume&order=id.asc&limit=200`
      );
    }
    if (!Array.isArray(appearances)) {
      appearances = await sbGet(
        `chara_appearances?chara_tag=eq.${encodeURIComponent(name)}&select=id,label,note&order=id.asc&limit=200`
      );
    }
    if (!Array.isArray(appearances)) appearances = [];
    const appearanceIds = appearances.map((a) => a.id);
    let voteCount = {};
    if (appearanceIds.length) {
      const votes = await sbGet(
        `chara_appearance_votes?appearance_id=in.(${appearanceIds.join(",")})&select=appearance_id`
      );
      (votes || []).forEach((v) => {
        voteCount[v.appearance_id] = (voteCount[v.appearance_id] || 0) + 1;
      });
    }
    const rankedAppearances = appearances
      .map((a) => ({ ...a, votes: voteCount[a.id] || 0 }))
      .sort((a, b) => b.votes - a.votes || a.id - b.id);

    // 登場回を探すのは「ネス」くらいしか覚えていないライト層が多いので、
    // 「ネス ブルーロック 登場回」のような 短い呼び名+作品名+登場回 の検索に出るよう、
    // タイトル・見出し・本文に 呼び名・作品名・登場回 を自然な形で並べる。
    // 呼び名: 対応表 → 無ければ「・」区切りの最後の部分 → それも無ければフルネームのみ。
    const nicks = CHARA_NICKNAMES[name] || (name.includes("・") ? [name.split("・").pop()] : []);
    const shortName = nicks[0] && nicks[0] !== name ? nicks[0] : null;
    const displayName = shortName ? `${shortName}(${name})` : name;

    // 作品名: このキャラのスレに付いた作品タグで一番多いもの → 無ければサイト全体で一番多い作品タグ
    const countTop = (rows) => {
      const c = {};
      (Array.isArray(rows) ? rows : []).forEach((r) => { if (r.work_tag) c[r.work_tag] = (c[r.work_tag] || 0) + 1; });
      return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || null;
    };
    let work = countTop(threadList);
    if (!work) {
      work = countTop(await sbGet(`threads?work_tag=not.is.null&select=work_tag&limit=1000`));
    }

    // 作品の略称(例: ブルーロック → ブルロ)。「ネス 登場回 ブルロ」のような検索でも見つかるよう本文・説明・タイトルに入れる
    const abbr = work ? WORK_ABBR[work] : null;
    const workFull = work ? (abbr ? `${work}(${abbr})` : work) : "";
    const makeTitle = (w) => `${displayName}の登場回・活躍回まとめ${w ? `【${w}】` : ""}｜${shortName || ""}語りスレ - キャラ萌え速報`;
    // タイトルは60文字以内に収まるときだけ略称つき
    const pageTitle = makeTitle(workFull).length <= 60 ? makeTitle(workFull) : makeTitle(work);
    const workOf = work ? `${workFull}の` : "";
    const altNames = nicks.slice(1).filter((n) => n !== name);
    // 表記ゆれ・別の呼び名は、カッコの中にフルネームと並べる(例: イガグリ(五十嵐栗夢／五十嵐))
    const fullDisplay = shortName ? `${shortName}(${[name, ...altNames].join("／")})` : name;
    const leadText = `${workOf}${fullDisplay}の登場回・活躍回の一覧です。アニメ・漫画で登場・活躍した回を、ファンの投票でランキングしています。`;
    const description = rankedAppearances.length
      ? `${workOf}${fullDisplay}の登場回・活躍回まとめ。ファン投票ランキング：${rankedAppearances.slice(0, 3).map((a) => a.label).join("、")}など。匿名掲示板「キャラ萌え速報」の語りスレも。`
      : `${workOf}${fullDisplay}の関連スレッド・感想掲示板。${threadList.slice(0, 3).map((t) => t.title).join("、")}など。`;

    // 登場回「157話　カイザー」→ その話の感想スレ(作品タグ付き＋タイトルに「157話」)へのリンク。
    // キャラ名タグの付いたスレが無いキャラ(千切など)でも、ここからスレへたどれるようにする
    const workThreads = work
      ? await sbGet(`threads?work_tag=eq.${encodeURIComponent(work)}&caution_reason=is.null&select=id,title,work_tag&order=id.desc&limit=1000`)
      : [];
    const workEps = episodeThreads(Array.isArray(workThreads) ? workThreads : []);
    const epThreadOf = (a) => ((a.media_type || "manga") === "manga" ? threadForLabel(workEps, a.label) : null);

    const mediaTag = (a) => {
      if (a.media_type === "anime") return "📺アニメ";
      if (a.media_type === "manga") return `📖漫画${a.volume ? ` ${a.volume}巻` : ""}`;
      if (a.media_type === "other") return `📌その他${a.volume ? ` ${a.volume}` : ""}`;
      return "";
    };
    // 活躍レベル(★1〜★3)。null は星なし。メモ(note)は検索に効くので、クローラー向けには今まで通り本文を出す
    const LEVEL_TITLES = { 0: "セリフなし：写っているだけ", 1: "★1：セリフが細々とある程度", 2: "★2：セリフもコマもある", 3: "★3：過去編・ゴール・ゴールの解説・覚醒など" };
    const levelTag = (a) => (a.level >= 1 && a.level <= 3 ? "★".repeat(a.level) : a.level === 0 ? "セリフなし" : "");
    const appearancesHtml = rankedAppearances.length
      ? `<h2>${esc(shortName || name)}の登場回・活躍回ランキング</h2>
<ol class="appear-list">${rankedAppearances
          .map(
            (a) => `
  <li>${mediaTag(a) ? `<span class="media">${esc(mediaTag(a))}</span> ` : ""}<span class="label">${esc(a.label)}</span>${levelTag(a) ? ` <span class="level" title="${esc(LEVEL_TITLES[a.level])}">${levelTag(a)}</span>` : ""}${a.note ? `<span class="note"> - ${esc(a.note)}</span>` : ""}<span class="votes">(${a.votes}票)</span>${epThreadOf(a) ? ` <a class="ep-thread" href="/t/${epThreadOf(a).id}">この話の感想スレ</a>` : ""}</li>`
          )
          .join("")}
</ol>`
      : "";

    const threadsHtml = threadList.length
      ? `<h2>${esc(name)}の関連スレッド</h2>
<ul class="thread-list">${threadList
          .map((th) => `
  <li><a href="/t/${th.id}">${esc(th.title)}</a></li>`)
          .join("")}
</ul>`
      : "";

    // キャラ名タグのスレが少ないキャラ(千切など)は、同じ作品の新しいスレも載せて、スレへたどれるようにする
    const listedIds = new Set(threadList.map((th) => th.id));
    const workRecent = threadList.length < 5 && Array.isArray(workThreads)
      ? workThreads.filter((th) => !listedIds.has(th.id)).slice(0, 10)
      : [];
    const workRecentHtml = workRecent.length
      ? `<h2>${esc(work)}の新着スレッド</h2>
<ul class="thread-list">${workRecent.map((th) => `
  <li><a href="/t/${th.id}">${esc(th.title)}</a></li>`).join("")}
</ul>`
      : "";

    const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE_URL}/c/${encodeURIComponent(name)}">
<link rel="canonical" href="${SITE_URL}/c/${encodeURIComponent(name)}">${appearances.length < 3 && threadList.length === 0 ? `
<meta name="robots" content="noindex,follow">` : ""}
<style>
*{box-sizing:border-box}
body{font-family:'Hiragino Kaku Gothic ProN','Meiryo',sans-serif;background:#fff4f0;color:#222;max-width:680px;margin:0 auto;padding:16px;line-height:1.6}
h1{font-size:19px;color:#c04a00;margin-bottom:4px}
h2{font-size:15px;color:#e05a00;margin-top:24px;border-bottom:2px solid #e05a00;padding-bottom:4px}
.lead{font-size:14px;color:#444;margin:4px 0 0}
.appear-list{padding-left:22px}
.appear-list li{margin-bottom:6px;font-size:14px}
.appear-list .note{color:#888;font-size:13px}
.appear-list .media{font-size:11px;background:#fff0e0;color:#c04a00;border-radius:999px;padding:1px 7px;margin-right:2px}
.appear-list .level{color:#e0a000;font-size:12px;margin-left:2px}
.appear-list .votes{color:#c04a00;font-size:12px;margin-left:4px}
.appear-list .ep-thread{font-size:12px;color:#2a5ca8;margin-left:6px}
.thread-list{list-style:none;padding:0}
.thread-list li{border-bottom:1px solid #ecd2c2;padding:8px 0}
.thread-list a{color:#222;text-decoration:none;font-size:14px}
.back{display:inline-block;margin-top:16px;color:#c04a00}
</style>
</head>
<body>
<h1>${esc(displayName)}</h1>
<p class="lead">${esc(leadText)}</p>
${appearancesHtml}
${threadsHtml}
${workRecentHtml}
${workEps.length ? `<p><a class="back" href="${hubPath(work)}">${esc(work)} 最新話 感想まとめ【ネタバレ注意】→</a></p>` : ""}
<a class="back" href="/">← キャラ萌え速報 トップへ</a>
</body>
</html>`;

    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    res.setHeader("Vary", "User-Agent");
    res.end(withLayout(html));
  } catch (e) {
    console.error(e);
    res.statusCode = 500;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end("<!doctype html><html><body>エラーが発生しました</body></html>");
  }
};
