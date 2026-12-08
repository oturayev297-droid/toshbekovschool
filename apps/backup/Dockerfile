# Kunlik zaxira servisi (Railway cron). Kontekst — repo ildizi.
# 1) Node bilan bitta mustaqil fayl (dist/index.cjs) yig'iladi;
# 2) yakuniy obraz — postgres:18-alpine (pg_dump/pg_restore/initdb production bazaning 18.x
#    versiyasiga mos) + nodejs. Production bazasi major versiyasi o'zgarsa, shu teg ham o'zgaradi.
FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter "@toshbekov/backup..." \
 && pnpm --filter @toshbekov/backup build

FROM postgres:18-alpine
RUN apk add --no-cache nodejs
WORKDIR /app
COPY --from=build /repo/apps/backup/dist/index.cjs /app/index.cjs
# initdb (vaqtinchalik tiklash bazasi) root ostida ishlamaydi; vaqtinchalik fayllar /tmp da
USER postgres
ENV NODE_ENV=production
CMD ["node", "/app/index.cjs"]
