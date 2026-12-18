FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
# Compressed copies made once at the best level, served by nginx's gzip_static instead of compressing
# every response. A copy that saves less than a tenth is dropped: the KTX2 textures inside most GLBs are
# compressed already.
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.json' \
      -o -name '*.svg' -o -name '*.glb' \) -size +1k | while read -r file; do \
      gzip -9 -c "$file" > "$file.gz"; \
      if [ $(( $(wc -c < "$file.gz") * 10 )) -gt $(( $(wc -c < "$file") * 9 )) ]; then rm "$file.gz"; fi; \
    done

FROM nginxinc/nginx-unprivileged:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
# A broken config fails the build, not the deploy.
RUN nginx -t
EXPOSE 8080
