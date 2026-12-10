// Entrada interna de js-beautify, sin el envoltorio UMD de `js/index.js`.
// Exporta lo mismo que el paquete: reutiliza sus tipos de @types/js-beautify.
declare module 'js-beautify/js/src/index' {
  export { js, css, html } from 'js-beautify';
}
