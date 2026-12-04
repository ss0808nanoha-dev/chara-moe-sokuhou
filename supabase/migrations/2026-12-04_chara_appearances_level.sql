-- 登場回・活躍回に「活躍レベル(★1〜★3)」を記録できるようにする。
-- ★1: セリフが細々とある程度 / ★2: セリフもコマもある / ★3: 過去編・ゴール・ゴールの解説・覚醒など
-- null は「星なし」(セリフがなく写っているだけの回)。既存の登録分はすべて null のまま(自動で★は付けない)。
-- Supabaseダッシュボードの SQL Editor でこのファイルの内容をそのまま実行してください。

alter table chara_appearances add column if not exists level smallint;

alter table chara_appearances drop constraint if exists chara_appearances_level_check;
alter table chara_appearances add constraint chara_appearances_level_check
  check (level is null or level between 1 and 3);
