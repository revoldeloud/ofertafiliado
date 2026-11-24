/** Dependências injetáveis (testes substituem fetch/relógio/aleatoriedade). */
export const defaultDeps = () => ({
  fetch: (url, init) => fetch(url, init),
  now: () => new Date(),
  random: () => Math.random(),
});
/** Base de APIs externas. O override só vale em ENVIRONMENT=development (testes locais com servidores simulados). */
export function providerBase(env, name) {
  const defaults = { TELEGRAM: 'https://api.telegram.org', SHOPEE: 'https://open-api.affiliate.shopee.com.br/graphql', ALIEXPRESS: 'https://api-sg.aliexpress.com/sync' };
  const override = env.ENVIRONMENT === 'development' ? env[`${name}_API_BASE`] : null;
  return override || defaults[name];
}
