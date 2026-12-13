FROM golang:1-alpine AS build
WORKDIR /proxy
RUN go mod init stagepass/proxy && \
    go get github.com/caddyserver/caddy/v2/cmd/caddy@v2.11.9 github.com/klauspost/compress@v1.20.2 golang.org/x/net@v0.62.0 && \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /caddy github.com/caddyserver/caddy/v2/cmd/caddy

FROM caddy:2-alpine
RUN apk upgrade --no-cache
COPY --from=build /caddy /usr/bin/caddy
