FROM php:8.2-apache

# Instalar extensiones PHP requeridas por la aplicación (PDO MySQL/MariaDB y OPcache)
RUN docker-php-ext-install -j$(nproc) pdo_mysql opcache \
    && a2enmod rewrite headers

# Copiar configuración de Apache y PHP
COPY docker/apache/000-default.conf /etc/apache2/sites-available/000-default.conf
COPY docker/php/custom.ini /usr/local/etc/php/conf.d/99-custom.ini

WORKDIR /var/www/html

# Copiar únicamente los archivos necesarios de la aplicación
COPY .htaccess index.html style.css app.js ./
COPY api/ ./api/
COPY modulos/ ./modulos/
COPY uploads/ ./uploads/

# Asegurar estructura y permisos de escritura en uploads
RUN mkdir -p /var/www/html/uploads/logos /var/www/html/uploads/qr \
    && chown -R www-data:www-data /var/www/html/uploads \
    && chmod -R 775 /var/www/html/uploads

EXPOSE 80

CMD ["sh", "-c", "mkdir -p /var/www/html/uploads/logos /var/www/html/uploads/qr && chown -R www-data:www-data /var/www/html/uploads && exec apache2-foreground"]
