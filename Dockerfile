FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production TRUST_PROXY=1
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist dist
COPY server server
COPY shared shared
USER node
EXPOSE 8787
CMD ["node", "server/index.ts"]
