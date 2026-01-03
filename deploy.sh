#!/bin/bash

# Storevix Auto-Deploy Script for Hostinger VPS
# This script pulls latest code from GitHub and restarts the app

set -e

echo "🚀 Starting deployment..."

# Navigate to app directory
cd /var/www/storevix

# Pull latest changes from GitHub
echo "📥 Pulling latest code from GitHub..."
git pull origin main

# Install dependencies
echo "📦 Installing dependencies..."
npm ci --production=false

# Build the application
echo "🔨 Building application..."
npm run build

# Restart PM2 process
echo "🔄 Restarting application..."
pm2 restart storevix || pm2 start ecosystem.config.js

echo "✅ Deployment complete!"
