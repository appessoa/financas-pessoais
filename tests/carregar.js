const fs = require('node:fs');
const path = require('node:path');
// Concatena os arquivos como o escopo global do Apps Script e devolve os nomes pedidos.
exports.carregar = (arquivos, nomes, globais = {}) => {
  const src = arquivos.map(a => fs.readFileSync(path.join(__dirname, '..', 'appsscript', a), 'utf8')).join('\n');
  return new Function(...Object.keys(globais), `${src}\nreturn {${nomes.join(',')}};`)(...Object.values(globais));
};
