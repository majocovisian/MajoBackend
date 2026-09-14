#!/bin/bash
# =============================================================
# deploy.sh — Script de deploy para MajoCovisian (VPS Hostinger)
# Ejecutar en el VPS después de hacer git pull
# Uso: bash /var/www/majo/deploy.sh
# =============================================================

set -e  # Salir si cualquier comando falla

echo "🚀 Iniciando deploy de MajoCovisian..."
echo "================================================"

# ── VARIABLES ──
BACKEND_DIR="/var/www/majo/MajoBackend"
FRONTEND_DIR="/var/www/majo/MajoFrontend"

# ── BACKEND ──
echo ""
echo "📦 [1/4] Instalando dependencias del backend..."
cd "$BACKEND_DIR"
npm install --production=false

echo ""
echo "🔨 [2/4] Compilando backend (TypeScript → dist/)..."
npm run build
echo "✅ Build del backend completado"

# ── FRONTEND ──
echo ""
echo "📦 [3/4] Instalando dependencias del frontend..."
cd "$FRONTEND_DIR"
npm install --production=false

echo ""
echo "🔨 [4/4] Compilando frontend (Next.js → .next/)..."
npm run build
echo "✅ Build del frontend completado"

# ── REINICIAR PM2 ──
echo ""
echo "🔄 Reiniciando procesos PM2..."
pm2 restart majo-backend 2>/dev/null || pm2 start "$BACKEND_DIR/ecosystem.config.js"
pm2 restart majo-frontend 2>/dev/null || echo "⚠️  Frontend PM2 no configurado, reiniciar manualmente si aplica"

echo ""
echo "📋 Estado de PM2:"
pm2 list

echo ""
echo "================================================"
echo "✅ Deploy completado exitosamente!"
echo "================================================"
