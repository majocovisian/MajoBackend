module.exports = {
  apps: [
    {
      name: 'majo-backend',
      script: 'npm',
      args: 'run start:prod',
      cwd: '/var/www/majo/MajoBackend',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
