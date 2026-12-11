/* global module */
/**
 * Jest runs CommonJS, where `import.meta` is a syntax error, so rewrite it to
 * `{ env: process.env }` (only `import.meta.env` is used in src).
 * @param {{ types: typeof import('@babel/core').types }} api
 * @returns {import('@babel/core').PluginObj}
 */
function replaceImportMeta({ types: t }) {
  return {
    visitor: {
      MetaProperty(path) {
        if (path.node.meta.name === 'import' && path.node.property.name === 'meta') {
          path.replaceWith(
            t.objectExpression([
              t.objectProperty(
                t.identifier('env'),
                t.memberExpression(t.identifier('process'), t.identifier('env')),
              ),
            ]),
          );
        }
      },
    },
  };
}

/** @type {import('@babel/core').TransformOptions} */
module.exports = {
  presets: [
    ['@babel/preset-env', { targets: { node: 'current' } }],
    ['@babel/preset-react', { runtime: 'automatic' }],
    '@babel/preset-typescript',
  ],
  plugins: [replaceImportMeta],
};
