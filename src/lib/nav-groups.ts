import type { Route } from "next";
import {
  Home, Package, Scan, Receipt, Users, TrendingUp, ClipboardCheck,
  FileSpreadsheet, Database, Activity, Building2, Euro, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: Route;
  icon: LucideIcon;
  label: string;
  /** Sous-texte court, utilisé par les vues riches (mobile menu) */
  hint?: string;
  /** Couleur d'accent hex pour les vues riches */
  accent?: string;
  /** Couleur de fond rgba assortie pour le rond d'icône */
  bg?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Caisse",
    items: [
      { href: "/", icon: Home, label: "Accueil", hint: "Vue d'ensemble du jour", accent: "#1C1612", bg: "rgba(28,22,18,0.06)" },
      { href: "/scan", icon: Scan, label: "Scanner", hint: "Démarrer une vente", accent: "#962B30", bg: "rgba(150,43,48,0.10)" },
      { href: "/orders", icon: Receipt, label: "Tickets", hint: "Historique des ventes", accent: "#B87333", bg: "rgba(184,115,51,0.10)" },
      { href: "/catalog", icon: Package, label: "Catalogue", hint: "Produits & prix", accent: "#2F7D5C", bg: "rgba(47,125,92,0.10)" },
    ],
  },
  {
    label: "Pilotage",
    items: [
      { href: "/admin/revenue", icon: Euro, label: "Chiffre d'affaires", hint: "Recettes par période", accent: "#962B30", bg: "rgba(150,43,48,0.10)" },
      { href: "/admin/reports", icon: TrendingUp, label: "Rapports", hint: "Caissiers & ventes", accent: "#B87333", bg: "rgba(184,115,51,0.10)" },
      { href: "/admin/closures", icon: ClipboardCheck, label: "Clôtures Z", hint: "NF525 — états signés", accent: "#785186", bg: "rgba(120,81,134,0.10)" },
      { href: "/admin/journal", icon: Activity, label: "Journal", hint: "Événements signés", accent: "#2F7D5C", bg: "rgba(47,125,92,0.10)" },
    ],
  },
  {
    label: "Administration",
    items: [
      { href: "/admin/users", icon: Users, label: "Employés", hint: "Comptes & droits", accent: "#785186", bg: "rgba(120,81,134,0.10)" },
      { href: "/admin/tenant", icon: Building2, label: "Mon entreprise", hint: "Mentions légales", accent: "#1C1612", bg: "rgba(28,22,18,0.06)" },
      { href: "/admin/fec", icon: FileSpreadsheet, label: "Export FEC", hint: "Comptabilité", accent: "#3B6AA0", bg: "rgba(59,106,160,0.10)" },
      { href: "/admin/backup", icon: Database, label: "Sauvegarde", hint: "Dump chiffré", accent: "#6B5F52", bg: "rgba(107,95,82,0.10)" },
    ],
  },
];
