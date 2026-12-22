"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  UserPlus, Power, Trash2, Loader2, Crown, ScanLine, Package,
  ShieldCheck, ShieldAlert, Pencil, KeyRound, Mail, Eye, EyeOff,
  RefreshCw, Copy, Check, Users, UserCheck, UserX, type LucideIcon,
} from "lucide-react";
import {
  inviteEmployee, toggleEmployeeActive, deleteEmployee, setCanManageProducts,
  updateEmployeeInfo, resetEmployeePassword,
} from "./actions";
import type { Profile } from "@/lib/types";
import { useDialog } from "@/components/dialog-provider";

type ProfileWithEmail = Profile & { email: string | null };

export function UsersAdminView({ profiles, currentUserId }: { profiles: ProfileWithEmail[]; currentUserId: string }) {
  const [showInvite, setShowInvite] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ProfileWithEmail | null>(null);
  const [resetting, setResetting] = useState<ProfileWithEmail | null>(null);

  const activeOwnerCount = profiles.filter((p) => p.role === "owner" && p.is_active).length;
  const activeCashierCount = profiles.filter((p) => p.role === "cashier" && p.is_active).length;
  const disabledCount = profiles.filter((p) => !p.is_active).length;

  async function handleInvite(formData: FormData) {
    setInviting(true);
    setError(null);
    const res = await inviteEmployee(formData);
    if ("error" in res && res.error) {
      setError(typeof res.error === "string" ? res.error : "Erreur, vérifie les champs");
      setInviting(false);
      return;
    }
    setInviting(false);
    setShowInvite(false);
  }

  return (
    <div className="animate-fade-up">
      <header className="mb-6 md:mb-9 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow mb-2">Équipe</div>
          <h1 className="text-4xl md:text-6xl font-display leading-[0.95]" style={{ letterSpacing: "-0.025em" }}>
            L&apos;équipe,<br className="md:hidden" />
            <em className="display-italic md:ml-3" style={{ color: "var(--color-oxblood)" }}>
              au complet.
            </em>
          </h1>
          <p className="mt-3 text-sm md:text-base max-w-md" style={{ color: "var(--color-stone)" }}>
            Gérez les accès, les permissions et la sécurité des comptes de votre boucherie.
          </p>
        </div>
        <button
          onClick={() => setShowInvite(true)}
          className="btn-primary shrink-0"
        >
          <UserPlus className="w-4 h-4" strokeWidth={2.4} /> Ajouter
        </button>
      </header>

      {/* Stats overview */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 md:gap-3 mb-6 md:mb-8">
        <StatTile
          icon={Users}
          label="Total"
          value={profiles.length}
          accent="#1C1612"
          bg="rgba(28,22,18,0.06)"
        />
        <StatTile
          icon={Crown}
          label="Gérants actifs"
          value={activeOwnerCount}
          accent="#962B30"
          bg="rgba(150,43,48,0.10)"
        />
        <StatTile
          icon={UserCheck}
          label="Caissiers actifs"
          value={activeCashierCount}
          accent="#2F7D5C"
          bg="rgba(47,125,92,0.10)"
        />
        <StatTile
          icon={UserX}
          label="Désactivés"
          value={disabledCount}
          accent="#6B5F52"
          bg="rgba(107,95,82,0.10)"
          muted={disabledCount === 0}
        />
      </div>

      <div className="mb-6 md:mb-8">
        <ChainCheckButton />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">
        {profiles.map((p, i) => (
          <EmployeeCard
            key={p.id}
            profile={p}
            index={i}
            isSelf={p.id === currentUserId}
            activeOwnerCount={activeOwnerCount}
            onEdit={() => setEditing(p)}
            onReset={() => setResetting(p)}
          />
        ))}
      </div>

      {showInvite && (
        <InviteModal
          onClose={() => setShowInvite(false)}
          onSubmit={handleInvite}
          inviting={inviting}
          error={error}
        />
      )}

      {editing && (
        <EditModal
          profile={editing}
          activeOwnerCount={activeOwnerCount}
          onClose={() => setEditing(null)}
        />
      )}

      {resetting && (
        <ResetPasswordModal
          profile={resetting}
          onClose={() => setResetting(null)}
        />
      )}
    </div>
  );
}

function InviteModal({
  onClose,
  onSubmit,
  inviting,
  error,
}: {
  onClose: () => void;
  onSubmit: (formData: FormData) => void;
  inviting: boolean;
  error: string | null;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end md:items-start md:justify-center md:overflow-y-auto md:py-10 animate-fade-in"
      style={{ background: "rgba(28,22,18,0.42)", backdropFilter: "blur(10px) saturate(140%)", WebkitBackdropFilter: "blur(10px) saturate(140%)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative w-full max-w-md mx-auto rounded-t-3xl md:rounded-3xl animate-slide-up md:animate-scale-in flex flex-col max-h-[92dvh] md:max-h-none md:my-auto"
        style={{
          background: "rgba(252,250,246,0.92)",
          backdropFilter: "saturate(220%) blur(40px)",
          WebkitBackdropFilter: "saturate(220%) blur(40px)",
          border: "0.5px solid rgba(255,255,255,0.6)",
          boxShadow: "inset 0 1px 0 0 rgba(255,255,255,0.55), 0 24px 60px -12px rgba(28,22,18,0.32)",
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="pt-3 pb-1 flex justify-center md:hidden shrink-0">
          <div className="w-10 h-1 rounded-full" style={{ background: "rgba(28,22,18,0.15)" }} />
        </div>
        <div className="px-6 pt-3 md:pt-6 pb-2 md:text-center shrink-0">
          <h2 className="text-xl md:text-lg font-medium font-display" style={{ letterSpacing: "-0.012em" }}>
            Nouvel employé
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--color-stone-warm)" }}>
            Crée un compte pour un caissier ou un autre gérant
          </p>
        </div>
        <form action={onSubmit} className="px-6 py-3 space-y-3 overflow-y-auto md:overflow-visible flex-1 min-h-0">
          <Field name="full_name" label="Nom complet" required placeholder="Karim Belhadri" />
          <Field name="email" type="email" label="Email" required placeholder="personnel@example.org" />
          <Field name="password" type="password" label="Mot de passe initial" required placeholder="8 caractères minimum" />
          <div>
            <Label>Rôle</Label>
            <div className="grid grid-cols-2 gap-2">
              <label className="rounded-xl p-3 border cursor-pointer flex items-center gap-2" style={{ background: "white", borderColor: "rgba(28,22,18,0.08)" }}>
                <input type="radio" name="role" value="cashier" defaultChecked />
                <span className="text-sm">Caissier</span>
              </label>
              <label className="rounded-xl p-3 border cursor-pointer flex items-center gap-2" style={{ background: "white", borderColor: "rgba(28,22,18,0.08)" }}>
                <input type="radio" name="role" value="owner" />
                <span className="text-sm">Gérant</span>
              </label>
            </div>
          </div>

          {error && (
            <div className="rounded-xl px-4 py-3 text-sm" style={{ background: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)" }}>
              {error}
            </div>
          )}

          <div className="pt-2 space-y-2">
            <button
              type="submit"
              disabled={inviting}
              className="w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.97] disabled:opacity-60"
              style={{
                background: "var(--color-ink)",
                color: "var(--color-bone-2)",
                boxShadow: "0 10px 24px -8px rgba(28,22,18,0.45), inset 0 0.5px 0 rgba(255,255,255,0.18)",
              }}
            >
              {inviting && <Loader2 className="w-4 h-4 animate-spin" />}
              Créer le compte
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-11 rounded-2xl text-sm font-medium transition-all active:scale-[0.97]"
              style={{ background: "rgba(28,22,18,0.05)", color: "var(--color-ink)" }}
            >
              Annuler
            </button>
          </div>
        </form>
        <div className="h-4 md:h-2" />
      </div>
    </div>,
    document.body
  );
}

function PermToggle({ profileId, value, disabled }: { profileId: string; value: boolean; disabled?: boolean }) {
  const [pending, startTransition] = useTransition();
  const dialog = useDialog();

  return (
    <button
      type="button"
      disabled={disabled || pending}
      onClick={() => {
        startTransition(async () => {
          const res = await setCanManageProducts(profileId, !value);
          if (res && "error" in res && res.error) {
            await dialog.alert({ title: "Mise à jour impossible", message: res.error, tone: "error" });
          }
        });
      }}
      title={value ? "Retirer l'accès gestion produits" : "Autoriser la gestion des produits"}
      className="text-[11.5px] font-semibold pl-2 pr-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.97]"
      style={{
        background: value ? "rgba(85,107,47,0.12)" : "rgba(28,22,18,0.05)",
        color: value ? "var(--color-olive)" : "var(--color-stone-warm)",
        boxShadow: value ? "inset 0 0 0 0.5px rgba(85,107,47,0.18)" : "inset 0 0 0 0.5px rgba(28,22,18,0.06)",
        letterSpacing: "-0.005em",
      }}
    >
      {pending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Package className="w-3 h-3" strokeWidth={2.2} />}
      {value ? "Gère les produits" : "Pas d'accès produits"}
    </button>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[10px] font-semibold uppercase mb-1.5" style={{ color: "var(--color-stone-warm)", letterSpacing: "0.15em" }}>
      {children}
    </div>
  );
}

function ChainCheckButton() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<null | { ok: boolean; total_signed: number; total_broken: number; first_broken_order_code: string | null }>(null);
  const dialog = useDialog();

  const ok = result?.ok === true;
  const broken = result?.ok === false;

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const r = await fetch("/api/admin/verify-chain", { method: "POST" });
          if (!r.ok) {
            const j = await r.json().catch(() => ({}));
            await dialog.alert({
              title: "Vérification impossible",
              message: j.error || "Erreur serveur",
              tone: "error",
            });
            return;
          }
          const j = await r.json();
          setResult(j);
          if (!j.ok) {
            await dialog.alert({
              title: "Cassure de chaîne détectée",
              message: `Premier ticket cassé : ${j.first_broken_order_code} (#${j.first_broken_sequence_no}). Sur ${j.total_signed} ticket(s) signé(s), ${j.total_broken} cassé(s). Un événement chain.broken a été ajouté au Journal.`,
              tone: "error",
            });
          }
        });
      }}
      className="rounded-2xl p-3 flex items-center gap-3 text-left disabled:opacity-60"
      style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
    >
      <div
        className="w-9 h-9 rounded-xl flex items-center justify-center"
        style={{
          background: broken ? "rgba(150,43,48,0.1)" : ok ? "rgba(85,107,47,0.12)" : "rgba(28,22,18,0.06)",
          color: broken ? "var(--color-oxblood)" : ok ? "var(--color-olive)" : undefined,
        }}
      >
        {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : broken ? <ShieldAlert className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium font-display truncate">
          {broken ? "Chaîne cassée" : ok ? "Chaîne intègre" : "Vérifier la chaîne"}
        </div>
        <div className="text-[11px] truncate" style={{ color: "var(--color-stone-warm)" }}>
          {result
            ? `${result.total_signed} ticket(s) signé(s) · ${result.total_broken} cassé(s)`
            : "NF525 — chaînage SHA-256"}
        </div>
      </div>
    </button>
  );
}

/* ============================================================================
   StatTile — petite tuile d'overview en haut de la page
   ========================================================================== */
function StatTile({
  icon: Icon,
  label,
  value,
  accent,
  bg,
  muted = false,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  accent: string;
  bg: string;
  muted?: boolean;
}) {
  return (
    <div
      className="surface relative overflow-hidden p-3.5 md:p-4 flex items-center gap-3"
      style={{ opacity: muted ? 0.65 : 1 }}
    >
      <div
        className="absolute -top-6 -right-6 w-20 h-20 rounded-full pointer-events-none opacity-70"
        style={{ background: `radial-gradient(circle, ${bg} 0%, transparent 70%)` }}
      />
      <div
        className="w-10 h-10 md:w-11 md:h-11 rounded-xl flex items-center justify-center shrink-0 relative"
        style={{ background: bg, color: accent, boxShadow: `inset 0 0 0 0.5px ${accent}1F` }}
      >
        <Icon className="w-[18px] h-[18px]" strokeWidth={2} />
      </div>
      <div className="relative min-w-0">
        <div
          className="text-[10px] font-bold uppercase truncate"
          style={{ color: "var(--color-stone-warm)", letterSpacing: "0.16em" }}
        >
          {label}
        </div>
        <div
          className="font-display tabular leading-none mt-1"
          style={{ fontSize: 24, letterSpacing: "-0.02em" }}
        >
          {value}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   EmployeeCard — fiche d'un employé
   ========================================================================== */
function EmployeeCard({
  profile,
  index,
  isSelf,
  activeOwnerCount,
  onEdit,
  onReset,
}: {
  profile: ProfileWithEmail;
  index: number;
  isSelf: boolean;
  activeOwnerCount: number;
  onEdit: () => void;
  onReset: () => void;
}) {
  const dialog = useDialog();
  const isOwner = profile.role === "owner";
  const isLastActiveOwner = isOwner && profile.is_active && activeOwnerCount <= 1;
  const lockToggle = isSelf || isLastActiveOwner;
  const lockDelete = isSelf || isLastActiveOwner;
  const toggleTitle = isSelf
    ? "Tu ne peux pas modifier ton propre compte"
    : isLastActiveOwner
      ? "Dernier gérant actif — impossible à désactiver"
      : profile.is_active ? "Désactiver" : "Réactiver";
  const deleteTitle = isSelf
    ? "Tu ne peux pas supprimer ton propre compte"
    : isLastActiveOwner
      ? "Dernier gérant actif — impossible à supprimer"
      : "Supprimer";
  const initials = profile.full_name
    .split(" ")
    .map((s) => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  async function handleToggle() {
    if (lockToggle) return;
    const verb = profile.is_active ? "Désactiver" : "Réactiver";
    const ok = await dialog.confirm({
      title: `${verb} ${profile.full_name} ?`,
      message: profile.is_active
        ? "Il/elle ne pourra plus se connecter tant que tu ne l'auras pas réactivé(e)."
        : "Le compte pourra de nouveau se connecter à l'application.",
      confirmLabel: verb,
      destructive: profile.is_active,
    });
    if (!ok) return;
    const res = await toggleEmployeeActive(profile.id, !profile.is_active);
    if (res && "error" in res && res.error) {
      await dialog.alert({ title: "Action impossible", message: res.error, tone: "error" });
    }
  }

  async function handleDelete() {
    if (lockDelete) return;
    const ok = await dialog.confirm({
      title: `Supprimer ${profile.full_name} ?`,
      message: "Cette action est définitive. Le compte et l'accès seront supprimés ; les ventes passées resteront intactes.",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    if (!ok) return;
    const res = await deleteEmployee(profile.id);
    if (res && "error" in res && res.error) {
      await dialog.alert({ title: "Suppression impossible", message: res.error, tone: "error" });
    }
  }

  return (
    <div
      className="surface relative overflow-hidden animate-fade-up"
      style={{
        animationDelay: `${Math.min(index, 6) * 25}ms`,
        opacity: profile.is_active ? 1 : 0.78,
      }}
    >
      {/* Bandeau couleur en haut (rôle) */}
      <div
        className="absolute top-0 left-0 right-0 h-1"
        style={{
          background: isOwner
            ? "linear-gradient(90deg, #962B30 0%, #B87333 100%)"
            : "linear-gradient(90deg, #2F7D5C 0%, #7A9444 100%)",
          opacity: profile.is_active ? 1 : 0.35,
        }}
      />

      {/* Halo accent décoratif */}
      <div
        className="absolute -top-12 -right-12 w-40 h-40 rounded-full pointer-events-none"
        style={{
          background: isOwner
            ? "radial-gradient(circle, rgba(150,43,48,0.07) 0%, transparent 70%)"
            : "radial-gradient(circle, rgba(47,125,92,0.06) 0%, transparent 70%)",
        }}
      />

      <div className="relative p-4 md:p-5">
        <div className="flex items-start gap-4">
          {/* Avatar */}
          <div
            className="w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center font-display text-[15px] md:text-[17px] font-semibold shrink-0 relative"
            style={{
              background: isOwner
                ? "linear-gradient(135deg, #962B30 0%, #6E1F23 100%)"
                : "linear-gradient(135deg, #2F7D5C 0%, #1F5A3F 100%)",
              color: "var(--color-bone-2)",
              boxShadow: isOwner
                ? "0 8px 18px -4px rgba(150,43,48,0.45), inset 0 0.5px 0 rgba(255,255,255,0.18)"
                : "0 8px 18px -4px rgba(47,125,92,0.4), inset 0 0.5px 0 rgba(255,255,255,0.18)",
              filter: profile.is_active ? undefined : "grayscale(0.55)",
            }}
          >
            {initials || "?"}
            {isOwner && (
              <div
                className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full flex items-center justify-center"
                style={{
                  background: "linear-gradient(135deg, #B87333 0%, #962B30 100%)",
                  color: "white",
                  boxShadow: "0 4px 10px -2px rgba(150,43,48,0.5)",
                }}
              >
                <Crown className="w-3 h-3" strokeWidth={2.5} />
              </div>
            )}
            {/* Pastille état actif */}
            {profile.is_active && (
              <div
                className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full"
                style={{
                  background: "var(--color-emerald)",
                  boxShadow: "0 0 0 2px var(--color-bone), inset 0 0 0 1px rgba(255,255,255,0.25)",
                }}
              />
            )}
          </div>

          {/* Identité */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span
                className="font-display text-[17px] md:text-[19px] leading-tight"
                style={{ letterSpacing: "-0.015em" }}
              >
                {profile.full_name}
              </span>
              {isSelf && (
                <span
                  className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded-md"
                  style={{
                    background: "var(--color-ink)",
                    color: "var(--color-bone-2)",
                    letterSpacing: "0.1em",
                  }}
                >
                  Toi
                </span>
              )}
              {!profile.is_active && (
                <span
                  className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded-md inline-flex items-center gap-1"
                  style={{
                    background: "rgba(150,43,48,0.12)",
                    color: "var(--color-oxblood)",
                    letterSpacing: "0.1em",
                  }}
                >
                  <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: "var(--color-oxblood)" }} />
                  Désactivé
                </span>
              )}
            </div>

            {/* Rôle */}
            <div className="flex items-center gap-1.5 text-[12.5px]" style={{ color: "var(--color-stone)" }}>
              {isOwner ? (
                <>
                  <Crown className="w-3.5 h-3.5" style={{ color: "var(--color-amber)" }} />
                  <span className="font-semibold" style={{ color: "var(--color-ink)" }}>Gérant</span>
                </>
              ) : (
                <>
                  <ScanLine className="w-3.5 h-3.5" style={{ color: "var(--color-olive)" }} />
                  <span className="font-semibold" style={{ color: "var(--color-ink)" }}>Caissier</span>
                </>
              )}
            </div>

            {/* Email */}
            {profile.email && (
              <div
                className="text-[12px] flex items-center gap-1.5 mt-2 truncate"
                style={{ color: "var(--color-stone-warm)" }}
              >
                <Mail className="w-3 h-3 shrink-0" />
                <span className="truncate">{profile.email}</span>
              </div>
            )}

            {/* Permission produits (cashier) */}
            {profile.role === "cashier" && (
              <div className="mt-3">
                <PermToggle
                  profileId={profile.id}
                  value={profile.can_manage_products}
                  disabled={!profile.is_active}
                />
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div
          className="mt-4 pt-3.5 flex items-center justify-end gap-1.5"
          style={{ borderTop: "1px dashed rgba(28,22,18,0.10)" }}
        >
          <ActionBtn
            onClick={onEdit}
            icon={Pencil}
            label="Modifier"
            title="Modifier nom, email ou rôle"
            tone="neutral"
          />
          <ActionBtn
            onClick={onReset}
            icon={KeyRound}
            label="Mot de passe"
            title="Réinitialiser le mot de passe"
            tone="copper"
          />
          <ActionBtn
            onClick={handleToggle}
            disabled={lockToggle}
            icon={Power}
            title={toggleTitle}
            tone={profile.is_active ? "emerald" : "neutral"}
            aria-label={profile.is_active ? "Désactiver" : "Réactiver"}
          />
          <ActionBtn
            onClick={handleDelete}
            disabled={lockDelete}
            icon={Trash2}
            title={deleteTitle}
            tone="danger"
            aria-label="Supprimer"
          />
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   ActionBtn — bouton d'action sur une card employé
   ========================================================================== */
function ActionBtn({
  onClick,
  disabled,
  icon: Icon,
  label,
  title,
  tone,
  "aria-label": ariaLabel,
}: {
  onClick: () => void;
  disabled?: boolean;
  icon: LucideIcon;
  label?: string;
  title?: string;
  tone: "neutral" | "copper" | "emerald" | "danger";
  "aria-label"?: string;
}) {
  const toneStyle = {
    neutral: { bg: "rgba(28,22,18,0.06)", color: "var(--color-ink)" },
    copper: { bg: "rgba(184,115,51,0.10)", color: "var(--color-copper)" },
    emerald: { bg: "rgba(85,107,47,0.12)", color: "var(--color-emerald)" },
    danger: { bg: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)" },
  }[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel ?? label ?? title}
      className="h-10 rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-[0.94] disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
      style={{
        background: toneStyle.bg,
        color: toneStyle.color,
        paddingLeft: label ? 12 : 0,
        paddingRight: label ? 12 : 0,
        width: label ? undefined : 40,
      }}
    >
      <Icon className="w-4 h-4" strokeWidth={2} />
      {label && (
        <span className="text-[12.5px] font-semibold hidden md:inline" style={{ letterSpacing: "-0.01em" }}>
          {label}
        </span>
      )}
    </button>
  );
}

function Field({ name, type = "text", label, required, placeholder, defaultValue }: { name: string; type?: string; label: string; required?: boolean; placeholder?: string; defaultValue?: string }) {
  return (
    <div>
      <Label>{label}</Label>
      <input
        type={type}
        name={name}
        required={required}
        placeholder={placeholder}
        defaultValue={defaultValue}
        className="w-full rounded-xl border"
        style={{ background: "white", borderColor: "rgba(28,22,18,0.08)", padding: "12px 14px", fontSize: "15px", outline: "none" }}
      />
    </div>
  );
}

/* ============================================================================
   Sheet — chrome partagé (backdrop + container + escape/click outside)
   ========================================================================== */
function Sheet({
  onClose,
  title,
  subtitle,
  children,
}: {
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end md:items-start md:justify-center md:overflow-y-auto md:py-10 animate-fade-in"
      style={{ background: "rgba(28,22,18,0.42)", backdropFilter: "blur(10px) saturate(140%)", WebkitBackdropFilter: "blur(10px) saturate(140%)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative w-full max-w-md mx-auto rounded-t-3xl md:rounded-3xl animate-slide-up md:animate-scale-in flex flex-col max-h-[92dvh] md:max-h-none md:my-auto"
        style={{
          background: "rgba(252,250,246,0.92)",
          backdropFilter: "saturate(220%) blur(40px)",
          WebkitBackdropFilter: "saturate(220%) blur(40px)",
          border: "0.5px solid rgba(255,255,255,0.6)",
          boxShadow: "inset 0 1px 0 0 rgba(255,255,255,0.55), 0 24px 60px -12px rgba(28,22,18,0.32)",
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="pt-3 pb-1 flex justify-center md:hidden shrink-0">
          <div className="w-10 h-1 rounded-full" style={{ background: "rgba(28,22,18,0.15)" }} />
        </div>
        <div className="px-6 pt-3 md:pt-6 pb-2 md:text-center shrink-0">
          <h2 className="text-xl md:text-lg font-medium font-display" style={{ letterSpacing: "-0.012em" }}>
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs mt-0.5" style={{ color: "var(--color-stone-warm)" }}>
              {subtitle}
            </p>
          )}
        </div>
        <div className="px-6 py-3 overflow-y-auto md:overflow-visible flex-1 min-h-0">
          {children}
        </div>
        <div className="h-4 md:h-2" />
      </div>
    </div>,
    document.body
  );
}

/* ============================================================================
   EditModal — édite nom, email, rôle
   ========================================================================== */
function EditModal({
  profile,
  activeOwnerCount,
  onClose,
}: {
  profile: ProfileWithEmail;
  activeOwnerCount: number;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<"owner" | "cashier">(profile.role);
  const dialog = useDialog();

  const isLastActiveOwner =
    profile.role === "owner" && profile.is_active && activeOwnerCount <= 1;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const res = await updateEmployeeInfo(profile.id, fd);
    setPending(false);
    if (res && "error" in res && res.error) {
      setError(typeof res.error === "string" ? res.error : "Erreur");
      return;
    }
    await dialog.alert({
      title: "Informations mises à jour",
      message: "Les modifications sont enregistrées.",
    });
    onClose();
  }

  return (
    <Sheet
      onClose={onClose}
      title={`Modifier ${profile.full_name}`}
      subtitle="Nom, email ou rôle"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <Field name="full_name" label="Nom complet" required defaultValue={profile.full_name} />
        <Field name="email" type="email" label="Email" required defaultValue={profile.email ?? ""} />
        <div>
          <Label>Rôle</Label>
          <div className="grid grid-cols-2 gap-2">
            <label
              className="rounded-xl p-3 border cursor-pointer flex items-center gap-2"
              style={{
                background: role === "cashier" ? "var(--color-ink)" : "white",
                color: role === "cashier" ? "var(--color-bone-2)" : "var(--color-ink)",
                borderColor: "rgba(28,22,18,0.08)",
              }}
            >
              <input
                type="radio"
                name="role"
                value="cashier"
                checked={role === "cashier"}
                onChange={() => setRole("cashier")}
                disabled={isLastActiveOwner}
                className="sr-only"
              />
              <ScanLine className="w-4 h-4" />
              <span className="text-sm">Caissier</span>
            </label>
            <label
              className="rounded-xl p-3 border cursor-pointer flex items-center gap-2"
              style={{
                background: role === "owner" ? "var(--color-ink)" : "white",
                color: role === "owner" ? "var(--color-bone-2)" : "var(--color-ink)",
                borderColor: "rgba(28,22,18,0.08)",
              }}
            >
              <input
                type="radio"
                name="role"
                value="owner"
                checked={role === "owner"}
                onChange={() => setRole("owner")}
                className="sr-only"
              />
              <Crown className="w-4 h-4" />
              <span className="text-sm">Gérant</span>
            </label>
          </div>
          {isLastActiveOwner && (
            <p className="text-[11px] mt-1.5" style={{ color: "var(--color-stone-warm)" }}>
              Dernier gérant actif — promotion d&apos;un autre compte requise avant rétrogradation.
            </p>
          )}
        </div>

        {error && (
          <div className="rounded-xl px-4 py-3 text-sm" style={{ background: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)" }}>
            {error}
          </div>
        )}

        <div className="pt-2 space-y-2">
          <button
            type="submit"
            disabled={pending}
            className="w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.97] disabled:opacity-60"
            style={{
              background: "var(--color-ink)",
              color: "var(--color-bone-2)",
              boxShadow: "0 10px 24px -8px rgba(28,22,18,0.45), inset 0 0.5px 0 rgba(255,255,255,0.18)",
            }}
          >
            {pending && <Loader2 className="w-4 h-4 animate-spin" />}
            Enregistrer
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-2xl text-sm font-medium transition-all active:scale-[0.97]"
            style={{ background: "rgba(28,22,18,0.05)", color: "var(--color-ink)" }}
          >
            Annuler
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/* ============================================================================
   ResetPasswordModal — réinitialise le mot de passe + affiche pour copie
   ========================================================================== */
function generatePassword(length = 12): string {
  // Alphabet sans caractères ambigus (0/O, 1/l/I)
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[arr[i] % alphabet.length];
  return out;
}

function ResetPasswordModal({
  profile,
  onClose,
}: {
  profile: ProfileWithEmail;
  onClose: () => void;
}) {
  const [password, setPassword] = useState(() => generatePassword(12));
  const [show, setShow] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const fd = new FormData();
    fd.set("password", password);
    const res = await resetEmployeePassword(profile.id, fd);
    setPending(false);
    if (res && "error" in res && res.error) {
      setError(typeof res.error === "string" ? res.error : "Erreur");
      return;
    }
    setDone(true);
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      inputRef.current?.select();
    }
  }

  if (done) {
    return (
      <Sheet
        onClose={onClose}
        title="Nouveau mot de passe enregistré"
        subtitle={`Pour ${profile.full_name}`}
      >
        <div className="space-y-4">
          <div
            className="rounded-2xl p-4 flex items-start gap-3"
            style={{ background: "rgba(85,107,47,0.10)" }}
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: "rgba(85,107,47,0.20)", color: "var(--color-olive)" }}
            >
              <Check className="w-4 h-4" strokeWidth={2.4} />
            </div>
            <div className="text-[13px]" style={{ color: "var(--color-ink)" }}>
              Note le mot de passe maintenant — il ne sera plus consultable après fermeture.
            </div>
          </div>

          <div>
            <Label>Mot de passe à transmettre</Label>
            <div
              className="rounded-xl border flex items-center gap-2"
              style={{ background: "white", borderColor: "rgba(28,22,18,0.08)" }}
            >
              <input
                ref={inputRef}
                type={show ? "text" : "password"}
                value={password}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 bg-transparent font-mono"
                style={{ padding: "12px 14px", fontSize: "15px", outline: "none", letterSpacing: "0.02em" }}
              />
              <button
                type="button"
                onClick={() => setShow(v => !v)}
                className="w-10 h-10 flex items-center justify-center"
                title={show ? "Masquer" : "Afficher"}
              >
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={copyPassword}
                className="px-3 h-10 rounded-lg flex items-center gap-1.5 mr-1.5 text-[12.5px] font-semibold transition-colors"
                style={{
                  background: copied ? "rgba(85,107,47,0.18)" : "rgba(28,22,18,0.06)",
                  color: copied ? "var(--color-olive)" : "var(--color-ink)",
                }}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copié" : "Copier"}
              </button>
            </div>
            {profile.email && (
              <p className="text-[11px] mt-2 flex items-center gap-1.5" style={{ color: "var(--color-stone-warm)" }}>
                <Mail className="w-3 h-3" />
                Connexion avec <span className="font-medium">{profile.email}</span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-2xl text-sm font-semibold transition-all active:scale-[0.97]"
            style={{ background: "var(--color-ink)", color: "var(--color-bone-2)" }}
          >
            J&apos;ai noté, fermer
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      onClose={onClose}
      title="Réinitialiser le mot de passe"
      subtitle={`Pour ${profile.full_name}${profile.email ? ` · ${profile.email}` : ""}`}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <Label>Nouveau mot de passe</Label>
          <div
            className="rounded-xl border flex items-center gap-2"
            style={{ background: "white", borderColor: "rgba(28,22,18,0.08)" }}
          >
            <input
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              className="flex-1 bg-transparent font-mono"
              style={{ padding: "12px 14px", fontSize: "15px", outline: "none", letterSpacing: "0.02em" }}
            />
            <button
              type="button"
              onClick={() => setShow(v => !v)}
              className="w-10 h-10 flex items-center justify-center"
              title={show ? "Masquer" : "Afficher"}
            >
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPassword(generatePassword(12))}
              className="px-3 h-10 rounded-lg flex items-center gap-1.5 mr-1.5 text-[12.5px] font-semibold"
              style={{ background: "rgba(184,115,51,0.10)", color: "var(--color-copper)" }}
              title="Générer un mot de passe"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Générer
            </button>
          </div>
          <p className="text-[11px] mt-1.5" style={{ color: "var(--color-stone-warm)" }}>
            8 caractères minimum. Tu pourras le copier après validation.
          </p>
        </div>

        <div
          className="rounded-xl p-3 flex items-start gap-2 text-[12px]"
          style={{ background: "rgba(184,115,51,0.10)", color: "var(--color-ink)" }}
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--color-copper)" }} />
          <span>
            La session actuelle de {profile.full_name} restera valide jusqu&apos;à expiration du jeton. Pour forcer la déconnexion immédiate, désactive puis réactive le compte.
          </span>
        </div>

        {error && (
          <div className="rounded-xl px-4 py-3 text-sm" style={{ background: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)" }}>
            {error}
          </div>
        )}

        <div className="pt-2 space-y-2">
          <button
            type="submit"
            disabled={pending}
            className="w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.97] disabled:opacity-60"
            style={{
              background: "var(--color-ink)",
              color: "var(--color-bone-2)",
              boxShadow: "0 10px 24px -8px rgba(28,22,18,0.45), inset 0 0.5px 0 rgba(255,255,255,0.18)",
            }}
          >
            {pending && <Loader2 className="w-4 h-4 animate-spin" />}
            <KeyRound className="w-4 h-4" />
            Enregistrer le mot de passe
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-2xl text-sm font-medium transition-all active:scale-[0.97]"
            style={{ background: "rgba(28,22,18,0.05)", color: "var(--color-ink)" }}
          >
            Annuler
          </button>
        </div>
      </form>
    </Sheet>
  );
}
