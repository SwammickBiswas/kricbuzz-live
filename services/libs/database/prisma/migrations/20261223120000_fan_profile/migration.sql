CREATE TABLE "FanProfile" (
  "userId" TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  nickname TEXT, team TEXT
);
CREATE UNIQUE INDEX "fan_nickname_ci" ON "FanProfile" (lower(nickname));
