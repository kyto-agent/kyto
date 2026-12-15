# ThreadParrot - Slack socket-mode bot that replies :threadparrot: to every message.
# Outbound only: no public URL, no exposed port required.
FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app

# deps first so the layer caches across code changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY bot.js manifest.json ./

# run unprivileged
USER node

# optional: set PORT if your platform insists on an HTTP health check
CMD ["node", "bot.js"]
