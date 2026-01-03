# Storevix - Hostinger VPS Setup Guide

## Step 1: Get Your Hostinger VPS Ready

1. Log into Hostinger and go to your VPS
2. Connect via SSH (use the credentials Hostinger provides)

## Step 2: Install Required Software

Run these commands on your VPS:

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Install PM2 (keeps your app running)
sudo npm install -g pm2

# Install Git
sudo apt install -y git

# Install PostgreSQL (optional - you can use Neon instead)
sudo apt install -y postgresql postgresql-contrib
```

## Step 3: Clone Your Code

```bash
# Create app directory
sudo mkdir -p /var/www/storevix
sudo chown $USER:$USER /var/www/storevix

# Clone from GitHub
cd /var/www
git clone https://github.com/admagicpro/Storevix.git storevix
cd storevix
```

## Step 4: Set Up Environment Variables

```bash
# Copy the example file
cp .env.example .env

# Edit with your values
nano .env
```

**Required variables to fill in:**
- `DATABASE_URL` - Your PostgreSQL connection string (use Neon free tier: https://neon.tech)
- `SESSION_SECRET` - A random 32+ character string

## Step 5: Install Dependencies & Build

```bash
# Install dependencies
npm install

# Build the application
npm run build

# Create logs directory
mkdir -p logs
```

## Step 6: Start the Application

```bash
# Start with PM2
pm2 start ecosystem.config.js

# Save PM2 config (auto-restart on reboot)
pm2 save
pm2 startup
```

## Step 7: Set Up Nginx (Web Server)

```bash
# Install Nginx
sudo apt install -y nginx

# Create config file
sudo nano /etc/nginx/sites-available/storevix
```

Paste this config:

```nginx
server {
    listen 80;
    server_name your-domain.com;  # Change to your domain

    location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable the site:

```bash
sudo ln -s /etc/nginx/sites-available/storevix /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

## Step 8: Set Up SSL (HTTPS)

```bash
# Install Certbot
sudo apt install -y certbot python3-certbot-nginx

# Get SSL certificate
sudo certbot --nginx -d your-domain.com
```

## Step 9: Set Up Auto-Deploy (Optional)

To auto-deploy when you push to GitHub:

1. Make deploy.sh executable:
```bash
chmod +x deploy.sh
```

2. Set up a GitHub webhook or run manually:
```bash
./deploy.sh
```

## Useful Commands

```bash
# View logs
pm2 logs storevix

# Restart app
pm2 restart storevix

# Stop app
pm2 stop storevix

# Check status
pm2 status
```

## Database Options

**Option A: Neon (Recommended - Free)**
1. Go to https://neon.tech
2. Create free account
3. Create database
4. Copy connection string to your .env file

**Option B: PostgreSQL on VPS**
```bash
sudo -u postgres psql
CREATE DATABASE storevix;
CREATE USER storevix WITH PASSWORD 'your-password';
GRANT ALL PRIVILEGES ON DATABASE storevix TO storevix;
\q
```

Then set DATABASE_URL in .env:
```
DATABASE_URL=postgresql://storevix:your-password@localhost:5432/storevix
```

## Troubleshooting

**App not starting?**
```bash
pm2 logs storevix --lines 50
```

**Port already in use?**
```bash
sudo lsof -i :5000
kill -9 <PID>
```

**Database connection failed?**
- Check DATABASE_URL is correct
- Ensure PostgreSQL is running: `sudo systemctl status postgresql`

## Support

If you need help, the deployment files included are:
- `ecosystem.config.js` - PM2 configuration
- `deploy.sh` - Auto-deploy script
- `.env.example` - Environment template
