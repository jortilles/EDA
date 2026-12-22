# Debian base + Debian's nodejs package instead of the official node image: official Node builds
# embed a static OpenSSL whose symbols clash with the system libssl used by msodbcsql18  
# causing a SIGSEGV during TLS certificate verification. Debian's nodejs links the
# system OpenSSL, so Node and the ODBC driver share a single OpenSSL.
FROM debian:trixie-slim


# instalar
ENV DEBIAN_FRONTEND noninteractive

# Install mongodb
RUN apt-get update
RUN DEBIAN_FRONTEND=noninteractive  apt-get install -y wget git curl apt-transport-https ca-certificates apt-utils gnupg build-essential apache2  libaio1t64 nodejs npm
RUN curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc |  gpg -o /usr/share/keyrings/mongodb-server-8.0.gpg  --dearmor
RUN echo "deb [ signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] http://repo.mongodb.org/apt/debian bookworm/mongodb-org/8.0 main" | tee /etc/apt/sources.list.d/mongodb-org-8.0.list
RUN apt-get update
RUN apt-get install -y mongodb-org 

#Dependencias de chronium para el envio por correo
RUN apt-get install -y ca-certificates fonts-liberation libappindicator3-1 libasound2 libatk-bridge2.0-0 libatk1.0-0 libc6 libcairo2 libcups2 libdbus-1-3 libexpat1 libfontconfig1 libgbm1 libgcc1 libglib2.0-0 libgtk-3-0 libnspr4 libnss3 libpango-1.0-0 libpangocairo-1.0-0 libstdc++6 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxcursor1 libxdamage1 libxext6 libxfixes3 libxi6 libxrandr2 libxrender1 libxss1 libxtst6 lsb-release wget xdg-utils 

 

# libreria de oracle
RUN echo "  "
RUN echo " la ubicacion de oracle sera /eda/oracle/instantclient "
RUN echo "  "
RUN echo "export LD_LIBRARY_PATH=/eda/oracle/instantclient" >/root/.bashrc
# Debian trixie renamed libaio1 to libaio1t64 (ships libaio.so.1t64), but Oracle Instant Client
# still looks for libaio.so.1 -> without this link oracledb fails with DPI-1047
RUN ln -sf /usr/lib/$(uname -m)-linux-gnu/libaio.so.1t64 /usr/lib/$(uname -m)-linux-gnu/libaio.so.1

# Driver ODBC de Microsoft para SQL Server (lo usa el conector AOC: el driver mssql/tedious
# de Node no es compatible con Microsoft Fabric, https://github.com/tediousjs/tedious/issues/1563)
RUN curl -sSL -O https://packages.microsoft.com/config/debian/13/packages-microsoft-prod.deb \
    && dpkg -i packages-microsoft-prod.deb \
    && rm packages-microsoft-prod.deb \
    && apt-get update \
    && ACCEPT_EULA=Y apt-get install -y msodbcsql18 unixodbc-dev libgssapi-krb5-2

RUN echo n | npm install -g --silent @angular/cli
RUN npm install -g pm2 nodemon http-server



COPY /eda /eda

# Headless Chromium used by the API to render dashboards as PDF for scheduled emails
RUN cd /eda/eda_api && npx playwright install chromium --with-deps --only-shell

RUN chmod u+x /eda/docker_run.sh

# entrypoint
ENTRYPOINT /eda/docker_run.sh
