-- 活躍レベルに「セリフなし」(0)を追加する。
--   0 = セリフなし(写っているだけ) / 1〜3 = ★1〜★3 / null = 未設定(まだ決めていない・活躍度を入れる前の登録分)
-- Supabaseダッシュボードの SQL Editor でこのファイルの内容をそのまま実行してください。

alter table chara_appearances drop constraint if exists chara_appearances_level_check;
alter table chara_appearances add constraint chara_appearances_level_check
  check (level is null or level between 0 and 3);
