'use strict';

// Point d'entrée : la configuration, les routes et le cycle de vie sont isolés dans server.js.
function failStartup(error) {
  console.error('Démarrage impossible :', error.message);
  process.exit(1);
}

try {
  require('./server').start().catch(failStartup);
} catch (error) {
  failStartup(error);
}
