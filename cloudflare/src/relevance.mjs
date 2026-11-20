/** Relevância determinística sobre o título realmente devolvido pela Shopee.
 * Não gera itens ou links, apenas oculta falsos positivos óbvios. */
const normalize = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (value) => normalize(value).match(/[a-z0-9]+/g) ?? [];
const stop = new Set(['a','as','o','os','de','da','das','do','dos','em','e','com','sem','para','por','um','uma','uns','umas','novo','novos','nova','novas','peca','pecas','parte','partes','produto','produtos','item','itens','kit','oferta','ofertas','promocao','original']);
const aliases = {
  computador: ['computador','pc','desktop','notebook','laptop','ssd','nvme','hdd','hd','ram','ddr','gpu','cpu','processador','gabinete','motherboard','teclado','mouse','placa','memoria','cooler','monitor'],
  computadores: ['computador','pc','desktop','notebook','laptop','ssd','nvme','hdd','hd','ram','ddr','gpu','cpu','processador','gabinete','motherboard','teclado','mouse','placa','memoria','cooler','monitor'],
  informatica: ['computador','pc','desktop','notebook','laptop','ssd','nvme','hdd','hd','ram','ddr','gpu','cpu','processador','gabinete','teclado','mouse','monitor','impressora'],
  eletronico: ['computador','pc','desktop','notebook','laptop','ssd','nvme','hdd','ram','gpu','cpu','teclado','mouse','monitor','celular','smartphone','tablet','televisao','tv','camera','fone','headset','carregador','smartwatch'],
  eletronicos: ['computador','pc','desktop','notebook','laptop','ssd','nvme','hdd','ram','gpu','cpu','teclado','mouse','monitor','celular','smartphone','tablet','televisao','tv','camera','fone','headset','carregador','smartwatch'],
  cozinha: ['cozinha','panela','frigideira','utensilio','talher','cafeteira','liquidificador','fogao','airfryer','batedeira','forma','travessa','copo','prato'],
};
export function relevantTerms(text) {
  return [...new Set(words(text).filter((word) => word.length >= 2 && !stop.has(word)))];
}
export function offerRelevance(title, query) {
  const terms = relevantTerms(query);
  if (!terms.length) return 0;
  const titleWords = new Set(words(title));
  const matches = terms.reduce((count, term) => count + ((aliases[term] ?? [term]).some((candidate) => titleWords.has(candidate)) ? 1 : 0), 0);
  const required = Math.max(1, Math.ceil(terms.length / 2));
  return matches >= required ? matches / terms.length : 0;
}
export const isOfferRelevant = (title, query) => offerRelevance(title, query) > 0;
/** Toda palavra significativa digitada deve aparecer literalmente no título normalizado. */
export function isOfferStrictlyRelevant(title, query) {
  const connectors = new Set(['a','as','o','os','de','da','das','do','dos','em','e','com','sem','para','por','um','uma','uns','umas']);
  const terms = [...new Set(words(query).filter(term => !connectors.has(term)))];
  if (!terms.length) return false;
  const titleWords = new Set(words(title));
  return terms.every(term => titleWords.has(term));
}
