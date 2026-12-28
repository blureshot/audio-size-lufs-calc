FROM node:20-alpine
LABEL org.opencontainers.image.source="https://github.com/blureshot/audio-size-lufs-calc" \
      org.opencontainers.image.description="Audio file size (WAV, AIFF, FLAC, MP3, AAC) and LUFS headroom calculator. Offline CLI." \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY package.json LICENSE ./
COPY calc.js ./
COPY bin ./bin
USER node
ENTRYPOINT ["node", "/app/bin/audio-calc.js"]
CMD ["--help"]
