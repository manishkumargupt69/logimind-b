# Jivonex Zero-Code Docker Deployment

GitHub Actions builds `jivonex-backend` (`logimind-b`) and `jivonex-frontend` (`logimind-f`) and pushes images to `ghcr.io`.
PostgreSQL uses `pgvector/pgvector:pg16` for the `vector` extension required by Prisma.

## Server Deployment (No Source Code Needed)
```bash
sudo mkdir -p /opt/jivonex/backups && sudo chown -R $USER:$USER /opt/jivonex
cd /opt/jivonex
curl -fsSL https://raw.githubusercontent.com/manishkumargupt69/logimind-b/main/docker/docker-compose.yml -o docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/manishkumargupt69/logimind-b/main/docker/nginx.conf -o nginx.conf
curl -fsSL https://raw.githubusercontent.com/manishkumargupt69/logimind-b/main/docker/.env.example -o .env
nano .env
docker compose pull && docker compose up -d
```

- Frontend: `http://<SERVER_IP>:<APP_PORT>/`
- Backend Swagger check: `http://<SERVER_IP>:<APP_PORT>/api/swagger.json`
