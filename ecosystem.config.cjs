module.exports = {
  apps: [{
    name: 'wifi-portal',
    script: './app.js',
    cwd: '/opt/wifi-portal',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_memory_restart: '250M',
    time: true,
    env: {
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '3187'
    }
  }]
};
