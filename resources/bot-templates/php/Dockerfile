FROM php:8.3-cli-alpine
WORKDIR /app
COPY public ./public
COPY src ./src
EXPOSE 3000
USER nobody
# Для навантаження поставте nginx + php-fpm; вбудований сервер — для старту й невеликих ботів.
CMD ["php", "-S", "0.0.0.0:3000", "-t", "public"]
