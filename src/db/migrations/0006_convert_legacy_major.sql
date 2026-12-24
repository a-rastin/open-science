-- Forward-only conversion of legacy two-Degree Major codes to Persian text.
-- This updates existing orders rows in place and needs no new CREATE TABLE;
-- it preserves missing answers, saved Degrees, frozen Quote fields and all other details.

UPDATE orders
SET major = CASE major
  WHEN 'medicine' THEN 'پزشکی'
  WHEN 'dentistry' THEN 'دندان پزشکی'
  WHEN 'pharmacy' THEN 'داروسازی'
  WHEN 'internal_medicine' THEN 'بیماری‌های داخلی'
  WHEN 'general_surgery' THEN 'جراحی عمومی'
  ELSE major
END
WHERE major IN (
  'medicine',
  'dentistry',
  'pharmacy',
  'internal_medicine',
  'general_surgery'
);
