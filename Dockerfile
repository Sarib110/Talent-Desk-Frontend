# HR Recruitment Agent frontend (Angular), served by nginx
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# production: the standalone app; embedded: the build loaded inside the portal
ARG CONFIGURATION=production
RUN npx ng build --configuration ${CONFIGURATION}

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/cv-recruitment/browser /usr/share/nginx/html
EXPOSE 8080
