FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/core/package.json ./packages/core/
COPY apps/api/package.json ./apps/api/
RUN npm ci --workspace=@everlain/core --workspace=@everlain/api || npm install --workspace=@everlain/core --workspace=@everlain/api
COPY tsconfig.base.json ./
COPY packages/core ./packages/core
COPY apps/api ./apps/api
EXPOSE 3001
CMD ["npm", "run", "start", "--workspace=@everlain/api"]
