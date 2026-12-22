// Seuils centralisés pour la détection "stock bas".
// Centralisé ici pour éviter que la notif globale, le bandeau catalogue et
// le badge produit divergent.

/**
 * Seuil "stock bas" : un produit est considéré à réapprovisionner dès que
 * son stock atteint cette valeur ou descend en dessous (et tant qu'il
 * reste > 0 — la rupture totale est traitée séparément).
 */
export const LOW_STOCK_THRESHOLD = 5;

export function isLowStock(stock: number): boolean {
  return stock > 0 && stock <= LOW_STOCK_THRESHOLD;
}
