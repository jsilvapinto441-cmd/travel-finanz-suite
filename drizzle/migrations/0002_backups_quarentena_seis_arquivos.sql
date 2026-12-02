DROP POLICY IF EXISTS "backups_storage_quarantine_restrictive" ON storage.objects;
CREATE POLICY "backups_storage_quarantine_restrictive"
ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated, anon
USING (NOT (bucket_id = 'backups' AND name = ANY (ARRAY[
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/3ce0d024-bebc-4084-8a04-8b7c1455dff2.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/304c01cf-ec82-406a-ae77-6f614f3b4a38.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/7727831d-ea56-410d-9e4c-abe8686160de.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/d1c7f27b-3cc5-401d-ae5c-e2e189377165.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/d26abdf4-b67a-4da3-9a31-f62e594a98bb.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/f3a802c1-0c40-43c0-90e1-57940481d252.json'])))
WITH CHECK (NOT (bucket_id = 'backups' AND name = ANY (ARRAY[
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/3ce0d024-bebc-4084-8a04-8b7c1455dff2.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/304c01cf-ec82-406a-ae77-6f614f3b4a38.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/7727831d-ea56-410d-9e4c-abe8686160de.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/d1c7f27b-3cc5-401d-ae5c-e2e189377165.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/d26abdf4-b67a-4da3-9a31-f62e594a98bb.json',
  'ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/f3a802c1-0c40-43c0-90e1-57940481d252.json'])));