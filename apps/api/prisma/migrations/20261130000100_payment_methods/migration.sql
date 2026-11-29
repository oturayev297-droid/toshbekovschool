-- To'lov usullari yagona qiymatlarga: naqd | karta | otkazma
UPDATE "payments" SET "method" = 'naqd' WHERE lower("method") IN ('naqd', 'cash');
UPDATE "payments" SET "method" = 'karta' WHERE lower("method") IN ('click', 'payme', 'karta', 'card', 'uzcard', 'humo');
UPDATE "payments" SET "method" = 'otkazma' WHERE "method" NOT IN ('naqd', 'karta');
