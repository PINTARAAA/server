INSERT INTO "tutor_profiles" ("user_id")
SELECT "id" FROM "users" WHERE "role" = 'TUTOR'
ON CONFLICT ("user_id") DO NOTHING;
