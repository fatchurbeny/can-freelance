-- Perbaikan data (sekali, idempoten): brand "Templatejson" dibuat 2026-12-09 di platform "Envato Elements"
-- (platform production SC_Elements), padahal production lokal agent_element memakai platform "envato_element".
-- Brand milik platform, jadi dropdown Brand di task agent_element kosong.
-- Pindahkan brand ke platform production agent_element HANYA bila belum dipakai task mana pun,
-- tidak terhubung Canva Insights, dan platform tujuan belum punya brand bernama sama.
-- Aman dijalankan ulang (setelah dipindah, kondisi platform asal tidak terpenuhi lagi → 0 baris).
-- Alternatif tanpa SQL: Production Hub › Edit agent_element › 5b · Brand › "Pindahkan ke sini".

UPDATE accounts a
SET platform_id = pu.platform_id
FROM production_units pu
WHERE pu.slug = 'agent-element'
  AND pu.source = 'local'
  AND a.id = 'a8a1862b-6015-4ed1-b0dd-c985de33d6fc'
  AND a.display_name = 'Templatejson'
  AND a.platform_id <> pu.platform_id
  AND a.canva_brand_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM task_accounts ta WHERE ta.account_id = a.id)
  AND NOT EXISTS (
    SELECT 1 FROM accounts b
    WHERE b.platform_id = pu.platform_id AND lower(trim(b.display_name)) = lower(trim(a.display_name))
  );

-- Cek: harus 1 baris dengan platform envato_element.
SELECT a.display_name, p.name AS platform
FROM accounts a JOIN platforms p ON p.id = a.platform_id
WHERE a.id = 'a8a1862b-6015-4ed1-b0dd-c985de33d6fc';
