FROM golang:1.26-bookworm AS voice
WORKDIR /voice
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
RUN CGO_ENABLED=0 go build -mod=readonly -o /bin/voice .

FROM node:22-slim
COPY --from=voice /bin/voice /usr/local/bin/voice
