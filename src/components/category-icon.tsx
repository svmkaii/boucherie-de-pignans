import {
  Beef, Sparkles, Coffee, FlaskConical, Package, Apple, Wheat, Wine, Salad,
  Croissant, Drumstick, Egg, Fish, Ham, IceCream, Milk, Pizza, Sandwich,
  ShoppingBasket, Soup, Utensils, Carrot, Cherry, Cookie, CupSoda, Grape,
  Leaf, Pill, Popcorn, type LucideIcon,
} from "lucide-react";

/**
 * Mapping nom (en minuscule, normalisé) → composant Lucide.
 * Le champ `categories.icon` stocke un nom Lucide (ex. "beef", "sparkles").
 */
const ICON_MAP: Record<string, LucideIcon> = {
  beef: Beef,
  sparkles: Sparkles,
  coffee: Coffee,
  flask: FlaskConical,
  flaskconical: FlaskConical,
  package: Package,
  apple: Apple,
  wheat: Wheat,
  wine: Wine,
  salad: Salad,
  croissant: Croissant,
  drumstick: Drumstick,
  egg: Egg,
  fish: Fish,
  ham: Ham,
  icecream: IceCream,
  milk: Milk,
  pizza: Pizza,
  sandwich: Sandwich,
  shoppingbasket: ShoppingBasket,
  basket: ShoppingBasket,
  soup: Soup,
  utensils: Utensils,
  carrot: Carrot,
  cherry: Cherry,
  cookie: Cookie,
  cupsoda: CupSoda,
  grape: Grape,
  leaf: Leaf,
  pill: Pill,
  popcorn: Popcorn,
};

// Détecte si une chaîne commence par un emoji (toutes plages Unicode emoji)
const EMOJI_RE = /^(\p{Extended_Pictographic}|\p{Emoji_Presentation})/u;

export function CategoryIcon({
  icon,
  className = "w-6 h-6",
  emojiClassName = "leading-none",
  strokeWidth = 1.8,
  fallback = Package,
}: {
  icon: string | null | undefined;
  className?: string;
  emojiClassName?: string;
  strokeWidth?: number;
  fallback?: LucideIcon;
}) {
  if (!icon) {
    const Fallback = fallback;
    return <Fallback className={className} strokeWidth={strokeWidth} />;
  }

  // Cas emoji (utilisé pour les produits ; exceptionnellement pour les catégories)
  if (EMOJI_RE.test(icon)) {
    return <span className={emojiClassName}>{icon}</span>;
  }

  const key = icon.toLowerCase().replace(/[\s_-]/g, "");
  const Icon = ICON_MAP[key] || fallback;
  return <Icon className={className} strokeWidth={strokeWidth} />;
}
